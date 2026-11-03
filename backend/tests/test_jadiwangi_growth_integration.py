"""Real public API regression: integration keys, transaction idempotency, growth and cleanup."""
import ast
import asyncio
import hashlib
import os
import re
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from threading import Barrier
from zoneinfo import ZoneInfo

import pytest
import requests
from dotenv import dotenv_values
from pymongo import MongoClient

BASE_URL = os.environ['REACT_APP_BACKEND_URL'].rstrip('/')
ENDPOINT = '/api/integrations/jadiwangi-app/transactions'


@pytest.fixture(scope='module')
def auth():
    text = Path('/app/memory/test_credentials.md').read_text()
    email = re.search(r'Email:\s*`([^`]+)`', text).group(1)
    password = re.search(r'Kata sandi:\s*`([^`]+)`', text).group(1)
    response = requests.post(BASE_URL + '/api/auth/login', json={'email': email, 'password': password}, timeout=30)
    if response.status_code != 200:
        pytest.skip('Manager authentication failed')
    data = response.json()
    assert data['manager_name'] == 'Pengelola Jadiwangi'
    return {'Authorization': 'Bearer ' + data['access_token']}


@pytest.fixture(scope='module')
def database():
    env = dotenv_values('/app/backend/.env')
    client = MongoClient(env['MONGO_URL'])
    yield client[env['DB_NAME']]
    client.close()


@pytest.fixture(scope='module')
def key(auth, database):
    # Creating this key intentionally rotates the previously configured integration key.
    response = requests.post(BASE_URL + '/api/integrations/jadiwangi-app/key', headers=auth, json={}, timeout=30)
    assert response.status_code == 200
    result = response.json()
    secret = result['webhook_key']
    assert bool(secret.startswith('jw_') and len(secret) > 30)
    assert result['endpoint_path'] == ENDPOINT
    stored = database.integration_settings.find_one({'integration': 'jadiwangi_app'})
    assert bool(stored['key_hash'] == hashlib.sha256(secret.encode()).hexdigest())
    assert 'webhook_key' not in stored
    assert secret not in stored.values()
    return secret


@pytest.fixture()
def payloads(database):
    events = []
    def make(**overrides):
        suffix = uuid.uuid4().hex
        payload = dict(event_id='TEST_event_' + suffix, transaction_id='TEST_transaction_' + suffix,
                       customer_name='TEST_Customer_' + suffix, phone='081' + str(int(suffix[:9], 16)),
                       transaction_at=(datetime.now(timezone.utc) - timedelta(seconds=2)).isoformat(),
                       total=125000, service='TEST_Cuci Reguler', outlet='TEST_Outlet')
        payload.update(overrides)
        events.append(payload['event_id'])
        return payload
    yield make
    # Capture exact Mongo ids even for posts whose response failed, then delete only those ids.
    ids = [row['_id'] for row in database.app_transactions.find({'event_id': {'$in': events}}, {'_id': 1})]
    if ids:
        database.app_transactions.delete_many({'_id': {'$in': ids}})
    assert database.app_transactions.count_documents({'event_id': {'$in': events}}) == 0


def post(payload, key):
    return requests.post(BASE_URL + ENDPOINT, json=payload, headers={'X-Jadiwangi-Key': key}, timeout=30)


# Authentication and one-time secret exposure.
@pytest.mark.parametrize('endpoint', ['/api/growth', '/api/integrations/jadiwangi-app/key'])
def test_manager_endpoints_require_jwt(endpoint):
    method = requests.get if endpoint.endswith('growth') else requests.post
    response = method(BASE_URL + endpoint, timeout=30)
    assert response.status_code in (401, 403)
    assert response.json().get('detail')


def test_key_created_once_and_not_readable(key, auth):
    response = requests.get(BASE_URL + '/api/integrations/jadiwangi-app/key', headers=auth, timeout=30)
    assert response.status_code == 405
    assert response.json()['detail'] == 'Method Not Allowed'
    response = requests.get(BASE_URL + '/api/growth', headers=auth, timeout=30)
    assert response.status_code == 200
    assert bool(key not in response.text)


@pytest.mark.parametrize('header', [None, 'TEST_wrong_key'])
def test_missing_wrong_key_rejected(header, payloads, database):
    payload = payloads()
    response = requests.post(BASE_URL + ENDPOINT, json=payload,
                             headers={} if header is None else {'X-Jadiwangi-Key': header}, timeout=30)
    assert response.status_code in (401, 422)
    assert response.json().get('detail')
    assert database.app_transactions.count_documents({'event_id': payload['event_id']}) == 0


def test_valid_transaction_persisted_and_growth_updated(key, auth, payloads, database):
    before = requests.get(BASE_URL + '/api/growth', headers=auth, timeout=30).json()
    payload = payloads()
    response = post(payload, key)
    assert response.status_code == 202
    assert response.json() == {'status': 'accepted', 'transaction_id': payload['transaction_id']}
    row = database.app_transactions.find_one({'event_id': payload['event_id']})
    assert row['customer_name'] == payload['customer_name']
    assert row['total'] == 125000
    after = requests.get(BASE_URL + '/api/growth', headers=auth, timeout=30).json()
    for period in ('daily', 'weekly', 'monthly', 'yearly', 'ytd'):
        current, previous = after[period]['current'], before[period]['current']
        assert current['new_customers'] == previous['new_customers'] + 1
        assert current['returning_customers'] == previous['returning_customers']
        assert current['transaction_count'] == previous['transaction_count'] + 1
        assert current['revenue'] == previous['revenue'] + 125000
        assert set(after[period]['growth_pct']) == set(current)


@pytest.mark.parametrize('duplicate_field', ['event_id', 'transaction_id'])
def test_sequential_duplicate_not_double_counted(duplicate_field, key, auth, payloads, database):
    first = payloads()
    assert post(first, key).json()['status'] == 'accepted'
    before = requests.get(BASE_URL + '/api/growth', headers=auth, timeout=30).json()
    second = payloads(**{duplicate_field: first[duplicate_field]})
    response = post(second, key)
    assert response.status_code == 202
    assert response.json()['status'] == 'duplicate'
    after = requests.get(BASE_URL + '/api/growth', headers=auth, timeout=30).json()
    assert after == before
    assert database.app_transactions.count_documents({duplicate_field: first[duplicate_field]}) == 1


def test_timezone_required(key, payloads, database):
    payload = payloads(transaction_at='2026-02-01T10:00:00')
    response = post(payload, key)
    assert response.status_code == 422
    assert any('zona waktu' in error['msg'] for error in response.json()['detail'])
    assert database.app_transactions.count_documents({'event_id': payload['event_id']}) == 0


@pytest.mark.parametrize('duplicate_field', ['event_id', 'transaction_id'])
def test_duplicate_still_requires_timezone(duplicate_field, key, payloads):
    first = payloads()
    assert post(first, key).json()['status'] == 'accepted'
    payload = payloads(**{duplicate_field: first[duplicate_field]})
    payload['transaction_at'] = '2026-02-01T10:00:00'
    response = post(payload, key)
    assert response.status_code == 422, 'Duplicate requests must also reject timezone-naive transaction_at'
    assert any('zona waktu' in error['msg'] for error in response.json()['detail'])


def test_returning_customer_daily_metrics(key, auth, payloads):
    before = requests.get(BASE_URL + '/api/growth', headers=auth, timeout=30).json()['daily']['current']
    old = payloads(transaction_at=(datetime.now(ZoneInfo('Asia/Jakarta')).replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(hours=1)).isoformat())
    assert post(old, key).json()['status'] == 'accepted'
    new = payloads(phone=old['phone'])
    assert post(new, key).json()['status'] == 'accepted'
    after = requests.get(BASE_URL + '/api/growth', headers=auth, timeout=30).json()['daily']['current']
    assert after['new_customers'] == before['new_customers']
    assert after['returning_customers'] == before['returning_customers'] + 1
    assert after['transaction_count'] == before['transaction_count'] + 1
    assert after['revenue'] == before['revenue'] + 125000


def test_concurrent_duplicate_retries_are_successful(key, payloads, database):
    payload = payloads()
    barrier = Barrier(16)
    def send(_):
        barrier.wait(timeout=15)
        return post(payload, key)
    with ThreadPoolExecutor(max_workers=16) as executor:
        responses = list(executor.map(send, range(16)))
    codes = [response.status_code for response in responses]
    assert all(code == 202 for code in codes), f'Concurrent duplicate status codes: {codes}'
    statuses = [response.json()['status'] for response in responses]
    assert statuses.count('accepted') == 1
    assert statuses.count('duplicate') == 15
    assert database.app_transactions.count_documents({'event_id': payload['event_id']}) == 1


def test_invalid_phone_rejected(key, payloads):
    response = post(payloads(phone='abcde'), key)
    assert response.status_code == 422, 'Non-numeric phone must not be accepted as empty customer identity'
    assert any(error['loc'][-1] == 'phone' for error in response.json()['detail'])


# Deterministic method test for YTD leap-day boundaries without importing the service.
def test_growth_periods_handles_leap_day():
    tree = ast.parse(Path('/app/backend/server.py').read_text())
    node = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'growth_periods')
    namespace = {'datetime': datetime, 'timedelta': timedelta, 'ZoneInfo': ZoneInfo}
    exec(compile(ast.Module(body=[node], type_ignores=[]), 'growth_periods', 'exec'), namespace)
    result = namespace['growth_periods'](datetime(2028, 2, 29, 12, tzinfo=timezone.utc))
    assert result['ytd'][3].year == 2027
    assert result['ytd'][3].month == 2
    assert result['ytd'][3].day == 28
    assert result['ytd'][0] < result['ytd'][1]
    assert result['ytd'][2] < result['ytd'][3]


# Synthetic method-level database harness; no product API or integration is mocked.
def test_growth_method_counts_more_than_50000_rows_and_leap_ytd():
    tree = ast.parse(Path('/app/backend/server.py').read_text())
    nodes = [node for node in tree.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
             and node.name in ('growth_periods', 'period_metrics', 'get_growth')]
    for node in nodes:
        node.decorator_list = []
    fixed = datetime(2028, 2, 29, 12, tzinfo=timezone.utc)
    class FixedDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return fixed
    rows = [{'transaction_at': fixed - timedelta(seconds=2), 'customer_key': 'TEST_SYNTHETIC', 'total': 1.0}
            for _ in range(50001)]
    class Cursor:
        async def to_list(self, length):
            return rows if length is None else rows[:length]
    class Collection:
        def find(self, *args):
            return Cursor()
    class Database:
        app_transactions = Collection()
    namespace = {'datetime': FixedDatetime, 'timedelta': timedelta, 'timezone': timezone,
                 'ZoneInfo': ZoneInfo, 'db': Database(), 'Depends': lambda value: None, 'manager_required': None}
    exec(compile(ast.Module(body=nodes, type_ignores=[]), 'growth_methods', 'exec'), namespace)
    result = asyncio.run(namespace['get_growth']('TEST_MANAGER'))
    for period in ('daily', 'weekly', 'monthly', 'yearly', 'ytd'):
        assert result[period]['current'] == {'new_customers': 1, 'returning_customers': 0,
                                              'transaction_count': 50001, 'revenue': 50001.0}
        assert result[period]['growth_pct']['transaction_count'] is None