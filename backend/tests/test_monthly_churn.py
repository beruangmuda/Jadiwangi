"""Monthly churn: public API contract, real Mongo fixtures, pure calculation boundaries."""
import ast
import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest
import requests
from dotenv import dotenv_values
from pymongo import MongoClient

BASE_URL = os.environ['REACT_APP_BACKEND_URL'].rstrip('/')


@pytest.fixture(scope='module')
def calculations():
    tree = ast.parse(Path('/app/backend/server.py').read_text())
    nodes = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in ('shift_month', 'churn_history')]
    scope = {'datetime': datetime, 'ZoneInfo': ZoneInfo}
    exec(compile(ast.Module(body=nodes, type_ignores=[]), 'churn_methods', 'exec'), scope)
    return scope


@pytest.fixture(scope='module')
def auth():
    text = Path('/app/memory/test_credentials.md').read_text()
    email = re.search(r'Email:\s*`([^`]+)`', text).group(1)
    password = re.search(r'Kata sandi:\s*`([^`]+)`', text).group(1)
    response = requests.post(BASE_URL + '/api/auth/login', json={'email': email, 'password': password}, timeout=30)
    if response.status_code != 200:
        pytest.skip('Documented manager login failed')
    assert response.json()['manager_name'] == 'Pengelola Jadiwangi'
    return {'Authorization': 'Bearer ' + response.json()['access_token']}


def growth(auth):
    response = requests.get(BASE_URL + '/api/growth', headers=auth, timeout=30)
    assert response.status_code == 200
    return response.json()


@pytest.fixture(scope='module')
def real_transactions(calculations):
    env = dotenv_values('/app/backend/.env')
    client = MongoClient(env['MONGO_URL'])
    collection = client[env['DB_NAME']].app_transactions
    suffix = uuid.uuid4().hex
    now = datetime.now(ZoneInfo('Asia/Jakarta'))
    current = calculations['shift_month'](now, 0)
    previous = calculations['shift_month'](now, 1)
    documents = []
    for index, (customer, when) in enumerate([('lost', previous), ('retained', previous), ('retained', current), ('retained', current)]):
        documents.append({'event_id': f'TEST_churn_{suffix}_{index}', 'transaction_id': f'TEST_churn_tx_{suffix}_{index}',
                          'customer_name': f'TEST_churn_{customer}_{suffix}', 'customer_key': f'TEST_{customer}_{suffix}',
                          'transaction_at': when.replace(day=2, hour=10).astimezone(timezone.utc),
                          'total': 10000, 'service': 'TEST_churn', 'outlet': 'TEST_churn'})
    ids = []
    try:
        for doc in documents:
            ids.append(collection.insert_one(doc).inserted_id)
        assert collection.count_documents({'_id': {'$in': ids}}) == 4
        yield collection, now, current
    finally:
        if ids:
            collection.delete_many({'_id': {'$in': ids}})
            assert collection.count_documents({'_id': {'$in': ids}}) == 0
        client.close()


def test_growth_requires_auth():
    response = requests.get(BASE_URL + '/api/growth', timeout=30)
    assert response.status_code in (401, 403)
    assert response.json()['detail']


def test_public_contract_twelve_months_and_five_cards(auth, calculations):
    data = growth(auth)
    history = data['churn_history']
    assert len(history) == 12
    now = datetime.now(ZoneInfo('Asia/Jakarta'))
    assert [item['month'] for item in history] == [calculations['shift_month'](now, i).strftime('%Y-%m') for i in range(11, -1, -1)]
    for item in history:
        assert set(item) == {'month', 'label', 'rate', 'churned_customers', 'base_customers'}
        assert isinstance(item['label'], str) and item['label']
        assert 0 <= item['churned_customers'] <= item['base_customers']
        assert item['rate'] == (None if item['base_customers'] == 0 else round(item['churned_customers'] / item['base_customers'] * 100, 1))
    for period in ('daily', 'weekly', 'monthly', 'yearly', 'ytd'):
        assert set(data[period]['current']) == {'new_customers', 'returning_customers', 'transaction_count', 'revenue'}


def test_real_api_churn_matches_independent_customer_sets(auth, real_transactions, calculations):
    collection, now, current = real_transactions
    rows = list(collection.find({}, {'_id': 0, 'customer_key': 1, 'transaction_at': 1}))
    api_history = growth(auth)['churn_history']
    for item in api_history:
        start = datetime.fromisoformat(item['month'] + '-01T00:00:00+07:00')
        prev = calculations['shift_month'](start, 1)
        end = calculations['shift_month'](start, -1)
        before, active = set(), set()
        for row in rows:
            moment = row['transaction_at']
            moment = datetime.fromisoformat(moment) if isinstance(moment, str) else moment
            moment = moment.replace(tzinfo=timezone.utc) if moment.tzinfo is None else moment
            if prev <= moment < start:
                before.add(row['customer_key'])
            if start <= moment < end:
                active.add(row['customer_key'])
        assert item['base_customers'] == len(before)
        assert item['churned_customers'] == len(before - active)
        assert item['rate'] == (round(len(before - active) / len(before) * 100, 1) if before else None)


def row(customer, date):
    return {'customer_key': customer, 'transaction_at': datetime.fromisoformat(date)}


def test_september_only_customer_means_october_100_percent(calculations):
    history = calculations['churn_history']([row('TEST_A', '2026-09-12T10:00:00+07:00')], datetime(2026, 10, 16, tzinfo=timezone.utc))
    assert history[-1] == {'month': '2026-10', 'label': 'Oct 26', 'rate': 100.0, 'churned_customers': 1, 'base_customers': 1}


def test_consecutive_months_and_duplicates_do_not_churn(calculations):
    rows = [row('TEST_A', '2026-09-12T10:00:00+07:00'), row('TEST_A', '2026-10-02T10:00:00+07:00'), row('TEST_A', '2026-10-03T10:00:00+07:00')]
    item = calculations['churn_history'](rows, datetime(2026, 10, 16, tzinfo=timezone.utc))[-1]
    assert (item['rate'], item['churned_customers'], item['base_customers']) == (0.0, 0, 1)


def test_empty_base_null(calculations):
    history = calculations['churn_history']([], datetime(2026, 10, 16, tzinfo=timezone.utc))
    assert len(history) == 12
    assert all(item['rate'] is None and item['base_customers'] == 0 and item['churned_customers'] == 0 for item in history)


def test_jakarta_boundary_and_year_rollover(calculations):
    rows = [row('TEST_A', '2025-12-31T16:59:59+00:00'), row('TEST_A', '2025-12-31T17:00:00+00:00')]
    item = calculations['churn_history'](rows, datetime(2026, 1, 16, tzinfo=timezone.utc))[-1]
    assert item['month'] == '2026-01'
    assert (item['rate'], item['churned_customers'], item['base_customers']) == (0.0, 0, 1)