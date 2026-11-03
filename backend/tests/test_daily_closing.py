"""Daily closing public API regression; SQL fixtures bypass all outbound messaging hooks."""
import asyncio
import json
import re
import uuid
import hashlib
import secrets
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo

import asyncpg
import pytest
import requests
from dotenv import dotenv_values

ENV = dotenv_values('/app/frontend/.env')
BASE = ENV['EXPO_PUBLIC_BACKEND_URL'].rstrip('/')
DBENV = dotenv_values('/app/backend/.env')
DB = dict(user=DBENV['SUPABASE_DB_USER'], password=DBENV['SUPABASE_DB_PASSWORD'],
          host=DBENV['SUPABASE_DB_HOST'], port=int(DBENV['SUPABASE_DB_PORT']), database=DBENV['SUPABASE_DB_NAME'])

def sql(query, *args):
    async def run():
        conn = await asyncpg.connect(**DB, statement_cache_size=0)
        try:
            return [dict(r) for r in await conn.fetch(query, *args)]
        finally:
            await conn.close()
    return asyncio.run(run())

def get(token=None):
    return requests.get(BASE + '/api/closings/today', headers={'Authorization': f'Bearer {token}'} if token else {}, timeout=30)

def post(token=None):
    return requests.post(BASE + '/api/closings/daily', json={}, headers={'Authorization': f'Bearer {token}'} if token else {}, timeout=30)

def credentials(role):
    text = Path('/app/memory/test_credentials.md').read_text()
    row = next(line for line in text.splitlines() if f'| {role} |' in line)
    return re.findall(r'`([^`]+)`', row)

@pytest.fixture
def employee_token():
    username, password = credentials('Pegawai')
    emp = sql('select id from employees where username=$1', username)[0]['id']
    before = {r['id'] for r in sql('select id from attendance where employee_id=$1', emp)}
    response = requests.post(BASE+'/api/auth/login', json={'username':username,'password':password}, timeout=30)
    if response.status_code != 200:
        pytest.skip('Pegawai authentication failed')
    token = response.json()['session_token']
    created = [r['id'] for r in sql('select id from attendance where employee_id=$1', emp) if r['id'] not in before]
    try:
        yield token
    finally:
        requests.post(BASE+'/api/auth/logout', headers={'Authorization':f'Bearer {token}'}, timeout=30)
        for attendance_id in created:
            sql('delete from attendance where id=$1 returning id', attendance_id)

@pytest.fixture(scope='module')
def fixture():
    ids = {key: uuid.uuid4() for key in ('outlet', 'employee', 'customer', 'order', 'item')}
    username, password = credentials('Pegawai')
    token = None
    baseline = sql('select id from whatsapp_messages')
    try:
        sql("insert into outlets(id,name,city) values($1,'TEST_closing_outlet','TEST_city') returning id", ids['outlet'])
        sql("insert into employees(id,name,outlet_id,username,password_hash) select $1,'TEST_closing_employee',$2,$3,password_hash from employees where username=$4 returning id", ids['employee'], ids['outlet'], 'TEST_'+str(ids['employee']), username)
        sql("insert into customers(id,name,phone,outlet_id) values($1,'TEST_closing_customer','+6281234567890',$2) returning id", ids['customer'], ids['outlet'])
        sql("insert into orders(id,code,customer_id,outlet_id,status,total,weight_kg,payment_status,payment_method) values($1,'TEST_closing_order',$2,$3,'washing',35000,3.5,'unpaid','cash') returning id", ids['order'], ids['customer'], ids['outlet'])
        sql("insert into order_items(id,order_id,service_name,unit,qty,price,subtotal) values($1,$2,'TEST_Cuci','kg',3.5,10000,35000) returning id", ids['item'], ids['order'])
        response = requests.post(BASE+'/api/auth/login', json={'username':'TEST_'+str(ids['employee']),'password':password}, timeout=30)
        assert response.status_code == 200
        token = response.json()['session_token']
        ids['token'] = token
        yield ids
        assert sql('select id from whatsapp_messages') == baseline, 'Closing created WhatsApp message'
    finally:
        if token:
            sql('delete from auth_sessions where token_hash=$1 returning id', hashlib.sha256(token.encode()).hexdigest())
        for row in sql('select id from attendance where employee_id=$1', ids['employee']):
            sql('delete from attendance where id=$1 returning id', row['id'])
        sql('delete from daily_closings where outlet_id=$1 returning id', ids['outlet'])
        sql('delete from order_items where id=$1 returning id', ids['item'])
        sql('delete from orders where id=$1 returning id', ids['order'])
        sql('delete from customers where id=$1 returning id', ids['customer'])
        sql('delete from employees where id=$1 returning id', ids['employee'])
        sql('delete from outlets where id=$1 returning id', ids['outlet'])
        assert not sql('select id from outlets where id=$1', ids['outlet'])

def test_no_outlet_get_and_post(employee_token):
    emp = sql("select id,outlet_id from employees where username='pegawai'")[0]
    assert emp['outlet_id'] is None
    before = sql('select id from daily_closings')
    response = get(employee_token)
    assert response.status_code == 200 and response.json() == {'ready': False, 'reason': 'Pegawai belum ditugaskan ke outlet'}
    response = post(employee_token)
    assert response.status_code == 400 and 'Minta Owner mengatur outlet' in response.json()['detail']
    assert sql('select id from daily_closings') == before

def test_migrations_coexist():
    rows = sql("select table_name,column_name from information_schema.columns where table_schema='public' and table_name in ('daily_closings','whatsapp_messages')")
    columns = {(r['table_name'], r['column_name']) for r in rows}
    assert {('daily_closings','payload'), ('daily_closings','dashboard_status'), ('whatsapp_messages','lease_until'), ('whatsapp_messages','attempt_count')} <= columns

def test_snapshot_data_and_persistence(fixture):
    response = post(fixture['token'])
    assert response.status_code == 200
    data = response.json()
    stored = sql('select * from daily_closings where id=$1', uuid.UUID(data['id']))[0]
    payload = json.loads(stored['payload'])
    assert stored['dashboard_status'] == 'pending_backroom'
    assert payload['business_date'] == datetime.now(ZoneInfo('Asia/Jakarta')).date().isoformat()
    assert payload['totals'] == {'order_count': 1, 'customer_count': 1, 'weight_kg': 3.5, 'gross_amount': 35000.0}
    order = payload['orders'][0]
    assert order['customer'] == {'name': 'TEST_closing_customer', 'whatsapp_phone': '6281234567890'}
    assert order['services'] == [{'name': 'TEST_Cuci', 'unit': 'kg', 'quantity': 3.5, 'amount': 35000}]
    assert order['payment'] == {'method': 'cash', 'amount': 35000.0, 'status': 'unpaid'}
    assert order['status'] == 'washing' and order['code'] == 'TEST_closing_order'

def test_repost_upserts_and_does_not_lock(fixture):
    first = post(fixture['token']).json()
    sql('update orders set total=36000 where id=$1 returning id', fixture['order'])
    second = post(fixture['token']).json()
    assert first['id'] == second['id']
    stored = sql('select total_amount from daily_closings where outlet_id=$1', fixture['outlet'])
    assert len(stored) == 1 and float(stored[0]['total_amount']) == 36000
    assert sql('select status,payment_status from orders where id=$1', fixture['order'])[0] == {'status': 'washing', 'payment_status': 'unpaid'}

def test_today_summary(fixture):
    response = get(fixture['token'])
    data = response.json()
    assert response.status_code == 200 and data['ready'] is True
    assert data['dashboard_status'] == 'pending_backroom' and data['total_amount'] == 36000 and data['order_count'] == 1

def test_post_keeps_payload_server_side(fixture):
    data = post(fixture['token']).json()
    assert not {'payload','orders','customer','services','posted_by_name'} & data.keys()
    assert 'TEST_closing_customer' not in json.dumps(data) and '6281234567890' not in json.dumps(data)

def test_get_keeps_payload_server_side(fixture):
    data = get(fixture['token']).json()
    assert not {'payload','orders','customer','services','posted_by_name'} & data.keys()
    assert 'TEST_closing_customer' not in json.dumps(data) and '6281234567890' not in json.dumps(data)

def test_unauthenticated_and_random_token_rejected():
    for token in (None, secrets.token_urlsafe(32)):
        for call in (get, post):
            response = call(token)
            assert response.status_code == 401 and isinstance(response.json()['detail'], str)

def test_opaque_login_and_revocation(employee_token):
    assert len(employee_token) >= 40 and '.' not in employee_token
    rows = sql('select token_hash from auth_sessions where token_hash=$1', hashlib.sha256(employee_token.encode()).hexdigest())
    assert len(rows) == 1 and rows[0]['token_hash'] != employee_token
    response = requests.post(BASE+'/api/auth/logout', headers={'Authorization':f'Bearer {employee_token}'}, timeout=30)
    assert response.json() == {'ok':True}
    for call in (get, post):
        assert call(employee_token).status_code == 401

def test_expired_token_rejected(employee_token):
    sql("update auth_sessions set expires_at=now()-interval '1 second' where token_hash=$1 returning id", hashlib.sha256(employee_token.encode()).hexdigest())
    for call in (get, post):
        response = call(employee_token)
        assert response.status_code == 401 and 'detail' in response.json()

def test_inactive_employee_rejected(fixture):
    try:
        sql('update employees set active=false where id=$1 returning id',fixture['employee'])
        for call in (get,post):
            assert call(fixture['token']).status_code == 401
    finally:
        sql('update employees set active=true where id=$1 returning id',fixture['employee'])

def test_other_roles_rejected():
    for role in ('Owner','Pelanggan'):
        username,password = credentials(role)
        response = requests.post(BASE+'/api/auth/login',json={'username':username,'password':password},timeout=30)
        assert response.status_code == 200
        token=response.json()['session_token']
        try:
            for call in (get,post):
                assert call(token).status_code == 401
        finally:
            requests.post(BASE+'/api/auth/logout',headers={'Authorization':f'Bearer {token}'},timeout=30)

def test_closing_has_no_outbound_code():
    source = Path('/app/backend/server.py').read_text()
    block = source[source.index('async def build_daily_closing_payload'):source.index('def _to_date')]
    assert not re.search(r'httpx|requests\.|safe_queue_whatsapp|schedule_whatsapp|deliver_whatsapp|client\.post', block)
    assert 'backroom.jadiwangilaundry.com' not in source.lower()