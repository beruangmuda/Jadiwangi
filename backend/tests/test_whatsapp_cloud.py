"""WhatsApp webhook/queue regression; never permit outbound Meta messages."""
import asyncio
import hashlib
import hmac
import importlib.util
import json
import os
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import AsyncMock

import asyncpg
import httpx
import pytest
import requests
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / 'backend/.env')
load_dotenv(ROOT / 'frontend/.env')
BASE = (os.getenv('EXPO_BACKEND_URL') or os.environ['EXPO_PUBLIC_BACKEND_URL']).rstrip('/')
spec = importlib.util.spec_from_file_location('whatsapp_review_server', ROOT / 'backend/server.py')
server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(server)


def safe_response(response):
    for key in ('META_PHONE_NUMBER_ID', 'META_ACCESS_TOKEN', 'META_APP_SECRET', 'META_VERIFY_TOKEN'):
        secret = os.getenv(key, '')
        assert not secret or secret not in response.text, 'Secret exposed in response'


def signed(raw):
    return 'sha256=' + hmac.new(os.environ['META_APP_SECRET'].encode(), raw, hashlib.sha256).hexdigest()


def test_public_api_access_and_schema():
    r = requests.get(BASE + '/api/openapi.json', timeout=30)
    assert r.status_code == 200
    safe_response(r)
    paths = r.json()['paths']
    assert '/api/midtrans/webhook' in paths
    assert '/api/orders/{oid}/payment-status' in paths
    assert '/api/whatsapp/webhook' not in paths  # intentionally hidden


def test_correct_verification_challenge():
    r = requests.get(BASE + '/api/whatsapp/webhook', params={'hub.mode': 'subscribe', 'hub.verify_token': os.environ['META_VERIFY_TOKEN'], 'hub.challenge': 'TEST_cloud_challenge'}, timeout=30)
    assert r.status_code == 200
    assert r.text == 'TEST_cloud_challenge'
    safe_response(r)


@pytest.mark.parametrize('params', [
    {'hub.mode': 'subscribe', 'hub.verify_token': 'TEST_wrong', 'hub.challenge': 'TEST'},
    {'hub.mode': 'subscribe', 'hub.challenge': 'TEST'},
    {'hub.mode': 'invalid', 'hub.verify_token': 'TEST_wrong'},
])
def test_bad_verification_rejected(params):
    r = requests.get(BASE + '/api/whatsapp/webhook', params=params, timeout=30)
    assert r.status_code == 403
    assert r.json()['detail'] == 'Verifikasi webhook WhatsApp gagal'
    safe_response(r)


@pytest.mark.parametrize('signature', ['', 'sha256=TEST_invalid'])
def test_invalid_post_signature(signature):
    r = requests.post(BASE + '/api/whatsapp/webhook', data=b'{"object":"whatsapp_business_account","entry":[]}', headers={'X-Hub-Signature-256': signature}, timeout=30)
    assert r.status_code == 403
    assert r.json()['detail'] == 'Signature WhatsApp tidak valid'
    safe_response(r)


def test_valid_post_signature_and_body_tamper():
    raw = b'{"object":"whatsapp_business_account","entry":[]}'
    headers = {'X-Hub-Signature-256': signed(raw), 'Content-Type': 'application/json'}
    r = requests.post(BASE + '/api/whatsapp/webhook', data=raw, headers=headers, timeout=30)
    assert r.status_code == 200
    assert r.json() == {'ok': True}
    safe_response(r)
    r = requests.post(BASE + '/api/whatsapp/webhook', data=raw + b' ', headers=headers, timeout=30)
    assert r.status_code == 403
    assert r.json()['detail'] == 'Signature WhatsApp tidak valid'


def test_signed_invalid_json_returns_400():
    raw = b'{invalid'
    r = requests.post(BASE + '/api/whatsapp/webhook', data=raw, headers={'X-Hub-Signature-256': signed(raw)}, timeout=30)
    assert r.status_code == 400
    assert r.json()['detail'] == 'Webhook WhatsApp tidak valid'


def test_midtrans_invalid_signature_regression():
    r = requests.post(BASE + '/api/midtrans/webhook', json={'order_id': 'TEST_unknown', 'status_code': '200', 'gross_amount': '10000.00', 'signature_key': 'TEST_bad'}, timeout=30)
    assert r.status_code == 403
    assert r.json()['detail'] == 'Signature Midtrans tidak valid'
    safe_response(r)


def test_phone_normalization():
    for phone in ('081234567890', '81234567890', '+62 812-3456-7890', '6281234567890'):
        assert server.normalize_whatsapp_phone(phone) == '6281234567890'
    assert server.normalize_whatsapp_phone('123') == ''


@asynccontextmanager
async def sandbox(monkeypatch):
    """Real PostgreSQL transaction, rolled back; server delivery scheduling is TEST-MOCKED."""
    conn = await asyncpg.connect(**server.DB, statement_cache_size=0)
    tx = conn.transaction()
    await tx.start()
    class SingleConnectionPool:
        @asynccontextmanager
        async def acquire(self):
            yield conn
    monkeypatch.setattr(server, 'pool', SingleConnectionPool())
    monkeypatch.setattr(server, 'schedule_whatsapp', lambda *args: None)
    try:
        customer = await conn.fetchval("insert into customers(name,phone) values('TEST_cloud','081234567890') returning id")
        outlet = await conn.fetchval("insert into outlets(name,city) values('TEST_cloud','TEST_city') returning id")
        oid = await conn.fetchval("insert into orders(code,customer_id,outlet_id,status,total,payment_status,midtrans_order_id,midtrans_gross_amount) values('TEST_cloud',$1,$2,'quoted',10000,'unpaid','TEST_cloud_provider',10000) returning id", customer, outlet)
        yield conn, oid
    finally:
        await tx.rollback()
        await conn.close()


def test_real_database_queue_unique_and_template_payload(monkeypatch):
    async def run():
        async with sandbox(monkeypatch) as (conn, oid):
            constraints = await conn.fetch("select pg_get_constraintdef(oid) as definition from pg_constraint where conrelid='whatsapp_messages'::regclass and contype='u'")
            assert any('UNIQUE (order_id, event_key)' in row['definition'] for row in constraints)
            row = await conn.fetchrow('select * from orders where id=$1', oid)
            first = await server.queue_whatsapp_event(conn, row, 'receipt')
            assert first is not None
            assert await server.queue_whatsapp_event(conn, row, 'receipt') is None
            assert await server.queue_whatsapp_event(conn, row, 'status:quoted') is not None
            messages = await conn.fetch('select * from whatsapp_messages where order_id=$1', oid)
            assert len(messages) == 2
            for message in messages:
                payload = json.loads(message['payload'])
                assert message['recipient'] == '6281234567890'
                assert payload['type'] == 'template'
                assert payload['template']['language']['code'] == 'id'
                assert message['status'] == 'queued'
                assert os.environ['META_ACCESS_TOKEN'] not in message['payload']
    asyncio.run(run())


def test_weigh_advance_manual_pay_hooks_without_outbound(monkeypatch):
    async def run():
        async with sandbox(monkeypatch) as (conn, oid):
            outlet = await conn.fetchval('select outlet_id from orders where id=$1', oid)
            service = await conn.fetchval("insert into services(name,outlet_id,unit,price) values('TEST_cloud',$1,'pcs',10000) returning id", outlet)
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url=BASE) as client:
                r = await client.post(f'/api/orders/{oid}/weigh', json={'items':[{'service_id': str(service), 'service_name':'TEST_cloud','unit':'pcs','qty':1,'price':10000}]})
                assert r.status_code == 200
                assert r.json()['status'] == 'quoted'
                assert await conn.fetchval("select count(*) from whatsapp_messages where order_id=$1 and event_key='status:quoted'", oid) == 1
                r = await client.post(f'/api/orders/{oid}/pay', json={'method':'cash'})
                assert r.status_code == 200
                assert r.json()['payment_status'] == 'paid'
                r = await client.post(f'/api/orders/{oid}/pay', json={'method':'cash'})
                assert r.status_code == 200
                r = await client.post(f'/api/orders/{oid}/advance', json={'target_status':'washing'})
                assert r.status_code == 200
                assert r.json()['status'] == 'washing'
                r = await client.post(f'/api/orders/{oid}/advance', json={'target_status':'washing'})
                assert r.status_code == 200
                detail = await client.get(f'/api/orders/{oid}')
                assert detail.json()['status'] == 'washing'
                assert detail.json()['payment_status'] == 'paid'
                events = await conn.fetch('select event_key from whatsapp_messages where order_id=$1', oid)
                assert sorted(r['event_key'] for r in events) == ['receipt','status:quoted','status:received','status:washing']
                assert await conn.fetchval('select count(*) from transactions where order_id=$1', oid) == 1
    asyncio.run(run())


def test_midtrans_settlement_and_pending_queue_regression(monkeypatch):
    async def run():
        async with sandbox(monkeypatch) as (conn, oid):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url=BASE) as client:
                body = {'order_id':'TEST_cloud_provider','status_code':'200','gross_amount':'10000.00','fraud_status':'accept','payment_type':'gopay','transaction_id':'TEST_cloud_tx'}
                body['signature_key'] = hashlib.sha512(('TEST_cloud_provider20010000.00' + os.environ['MIDTRANS_SERVER_KEY']).encode()).hexdigest()
                for status in ('pending','settlement','settlement'):
                    body['transaction_status'] = status
                    r = await client.post('/api/midtrans/webhook', json=body)
                    assert r.status_code == 200
                    assert r.json() == {'ok':True}
                    if status == 'pending':
                        assert await conn.fetchval('select count(*) from whatsapp_messages where order_id=$1', oid) == 0
                detail = await client.get(f'/api/orders/{oid}/payment-status')
                assert detail.json()['payment_status'] == 'paid'
                assert detail.json()['is_paid'] is True
                assert await conn.fetchval('select status from orders where id=$1', oid) == 'received'
                assert await conn.fetchval('select count(*) from transactions where order_id=$1', oid) == 1
                assert await conn.fetchval('select count(*) from whatsapp_messages where order_id=$1', oid) == 2
    asyncio.run(run())


def test_meta_http_failure_retries_and_preserves_order(monkeypatch):
    async def run():
        async with sandbox(monkeypatch) as (conn, oid):
            row = await conn.fetchrow('select * from orders where id=$1', oid)
            mid = await server.queue_whatsapp_event(conn, row, 'receipt')
            requests_seen = []
            def handler(request):
                requests_seen.append(request)
                return httpx.Response(503, json={'error':'TEST_unavailable'})
            original_client = httpx.AsyncClient
            monkeypatch.setattr(server.httpx, 'AsyncClient', lambda **kwargs: original_client(transport=httpx.MockTransport(handler), **kwargs))
            monkeypatch.setattr(server.asyncio, 'sleep', AsyncMock())
            # TEST-MOCKED token prevents real secret reaching even the fake transport.
            monkeypatch.setenv('META_ACCESS_TOKEN','TEST_NOT_A_REAL_TOKEN')
            monkeypatch.setenv('META_PHONE_NUMBER_ID','TEST_PHONE_ID')
            await server.deliver_whatsapp_message(mid)
            assert len(requests_seen) == 3
            assert all(r.headers['authorization'] == 'Bearer TEST_NOT_A_REAL_TOKEN' for r in requests_seen)
            message = await conn.fetchrow('select status,error_text from whatsapp_messages where id=$1', mid)
            assert dict(message) == {'status':'failed','error_text':'Meta HTTP 503'}
            after = await conn.fetchrow('select status,payment_status,total from orders where id=$1', oid)
            assert after['status'] == row['status']
            assert after['payment_status'] == row['payment_status']
            assert after['total'] == row['total']
            assert await conn.fetchval('select count(*) from transactions where order_id=$1', oid) == 0
    asyncio.run(run())


def test_signed_status_callback_updates_queued_record(monkeypatch):
    async def run():
        async with sandbox(monkeypatch) as (conn, oid):
            row = await conn.fetchrow('select * from orders where id=$1', oid)
            mid = await server.queue_whatsapp_event(conn, row, 'receipt')
            await conn.execute("update whatsapp_messages set status='sent',meta_message_id='TEST_cloud_meta' where id=$1", mid)
            raw = json.dumps({'object':'whatsapp_business_account','entry':[{'changes':[{'value':{'statuses':[{'id':'TEST_cloud_meta','status':'delivered'}]}}]}]}).encode()
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url=BASE) as client:
                r = await client.post('/api/whatsapp/webhook', content=raw, headers={'X-Hub-Signature-256':signed(raw)})
                assert r.status_code == 200
                assert r.json() == {'ok':True}
                assert await conn.fetchval('select status from whatsapp_messages where id=$1', mid) == 'delivered'
    asyncio.run(run())