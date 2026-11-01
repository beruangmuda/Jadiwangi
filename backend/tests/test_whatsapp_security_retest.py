"""WhatsApp security/recovery retest; isolated PostgreSQL schema and MOCKED Meta HTTP only."""
import asyncio
import hashlib
import json
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from unittest.mock import AsyncMock

import asyncpg
import httpx
import pytest
import requests

from test_whatsapp_cloud import BASE, server, signed


def post_signed(payload):
    raw = json.dumps(payload).encode()
    return requests.post(BASE + '/api/whatsapp/webhook', data=raw,
                         headers={'X-Hub-Signature-256': signed(raw)}, timeout=30)


def test_public_challenge_and_bad_token():
    # Runtime secret is never logged, printed, or included in assertion diagnostics.
    import os
    good = requests.get(BASE + '/api/whatsapp/webhook', params={
        'hub.mode': 'subscribe', 'hub.verify_token': os.environ['META_VERIFY_TOKEN'],
        'hub.challenge': 'TEST_security_challenge'}, timeout=30)
    assert (good.status_code, good.text) == (200, 'TEST_security_challenge')
    bad = requests.get(BASE + '/api/whatsapp/webhook', params={
        'hub.mode': 'subscribe', 'hub.verify_token': 'TEST_security_wrong'}, timeout=30)
    assert bad.status_code == 403
    assert bad.json()['detail'] == 'Verifikasi webhook WhatsApp gagal'


def test_new_fake_token_absent_from_access_log():
    paths = list(Path('/var/log/supervisor').glob('backend*log'))
    offsets = {p: p.stat().st_size for p in paths}
    marker = 'TEST_security_scrub_' + uuid.uuid4().hex
    response = requests.get(BASE + '/api/whatsapp/webhook', params={
        'hub.mode': 'subscribe', 'hub.verify_token': marker,
        'hub.challenge': 'TEST_security_log_challenge'}, timeout=30)
    assert response.status_code == 403
    import time
    time.sleep(0.5)
    new_content = ''
    for path, offset in offsets.items():
        with path.open('rb') as file:
            file.seek(offset)
            new_content += file.read().decode(errors='replace')
    assert '/api/whatsapp/webhook' in new_content, 'No new access-log evidence captured'
    assert marker not in new_content, 'Fake verification token leaked (value suppressed)'


@pytest.mark.parametrize('payload', [
    [],
    {'object': 'whatsapp_business_account', 'entry': {}},
    {'object': 'whatsapp_business_account', 'entry': [{}]},
    {'object': 'whatsapp_business_account', 'entry': [{'changes': [7]}]},
    {'object': 'whatsapp_business_account', 'entry': [{'changes': [{'value': []}]}]},
    {'object': 'whatsapp_business_account', 'entry': [{'changes': [{'value': {'statuses': {}}}]}]},
    {'object': 'whatsapp_business_account', 'entry': [{'changes': [{'value': {'statuses': [7]}}]}]},
    {'object': 'whatsapp_business_account', 'entry': [{'changes': [{'value': {'statuses': [{'id': [], 'status': 'sent'}, {'id': ['TEST_security_id'], 'status': 'sent'}]}}]}]},
], ids=['array', 'entry-map', 'missing-changes', 'change-number', 'value-array', 'statuses-map', 'status-number', 'id-array'])
def test_signed_malformed_shapes_return_400(payload):
    response = post_signed(payload)
    assert response.status_code == 400, f'Malformed signed callback returned {response.status_code}'
    assert isinstance(response.json().get('detail'), str)


def test_public_empty_payload_and_bad_signature():
    good = post_signed({'object': 'whatsapp_business_account', 'entry': []})
    assert good.status_code == 200 and good.json() == {'ok': True}
    bad = requests.post(BASE + '/api/whatsapp/webhook', data=b'{}',
                        headers={'X-Hub-Signature-256': 'sha256=TEST_security_bad'}, timeout=30)
    assert bad.status_code == 403 and bad.json()['detail'] == 'Signature WhatsApp tidak valid'


def test_indonesian_phone_policy():
    for value in ('081234567890', '81234567890', '+62 812-3456-7890', '6281234567890'):
        assert server.normalize_whatsapp_phone(value) == '6281234567890'
    for value in ('+14155552671', '+6581234567', '6281234567890123456', '123', ''):
        assert server.normalize_whatsapp_phone(value) == ''


@asynccontextmanager
async def isolated_db(monkeypatch):
    """Private schema is invisible to the production recovery worker; DROP cleans every TEST row."""
    schema = 'test_security_' + uuid.uuid4().hex
    admin = await asyncpg.connect(**server.DB, statement_cache_size=0)
    test_pool = None
    try:
        await admin.execute(f'create schema {schema}')
        for table in ('orders', 'transactions', 'whatsapp_messages'):
            await admin.execute(f'create table {schema}.{table} (like public.{table} including defaults)')
        test_pool = await asyncpg.create_pool(**server.DB, statement_cache_size=0,
            min_size=2, max_size=3, server_settings={'search_path': schema + ',public'})
        monkeypatch.setattr(server, 'pool', test_pool)
        monkeypatch.setenv('META_ACCESS_TOKEN', 'TEST_NOT_A_REAL_TOKEN')
        monkeypatch.setenv('META_PHONE_NUMBER_ID', 'TEST_PHONE_ID')
        async with test_pool.acquire() as conn:
            oid = await conn.fetchval("insert into orders(code,status,total,payment_status,midtrans_order_id,midtrans_gross_amount) values('TEST_security','quoted',10000,'unpaid','TEST_security_provider',10000) returning id")
        yield test_pool, oid
    finally:
        if test_pool:
            await test_pool.close()
        await admin.execute(f'drop schema if exists {schema} cascade')
        exists = await admin.fetchval('select count(*) from pg_namespace where nspname=$1', schema)
        await admin.close()
        assert exists == 0, 'Private TEST schema cleanup failed'


async def insert_message(pool, oid, status='queued', expired=False):
    async with pool.acquire() as conn:
        mid = await conn.fetchval("""insert into whatsapp_messages(order_id,event_key,recipient,template_name,payload,status,lease_until)
            values($1,$2,'TEST_no_recipient','TEST_template',$3::jsonb,$4,
            case when $5 then now()-interval '5 minutes' else now()+interval '5 minutes' end) returning id""",
            oid, 'TEST_security:' + uuid.uuid4().hex, json.dumps({'to': 'TEST_no_recipient', 'type': 'template'}), status, expired)
        return str(mid)


def mock_meta(monkeypatch, handler):
    original = httpx.AsyncClient
    monkeypatch.setattr(server.httpx, 'AsyncClient',
                        lambda **kw: original(transport=httpx.MockTransport(handler), **kw))


def test_real_atomic_concurrent_claim(monkeypatch):
    async def run():
        async with isolated_db(monkeypatch) as (pool, oid):
            mid = await insert_message(pool, oid)
            sends = []
            async def handler(request):
                sends.append(request)
                await asyncio.sleep(0.1)
                return httpx.Response(200, json={'messages': [{'id': 'TEST_security_meta'}]})
            mock_meta(monkeypatch, handler)
            await asyncio.gather(server.deliver_whatsapp_message(mid), server.deliver_whatsapp_message(mid))
            assert len(sends) == 1, 'Concurrent workers must send at most once'
            async with pool.acquire() as conn:
                row = await conn.fetchrow('select status,attempt_count,meta_message_id from whatsapp_messages where id=$1', mid)
            assert dict(row) == {'status': 'sent', 'attempt_count': 1, 'meta_message_id': 'TEST_security_meta'}
    asyncio.run(run())


def test_recovery_finds_queued_and_expired_lease_only(monkeypatch):
    async def run():
        async with isolated_db(monkeypatch) as (pool, oid):
            queued = await insert_message(pool, oid)
            expired = await insert_message(pool, oid, 'sending', True)
            active = await insert_message(pool, oid, 'sending', False)
            delayed = await insert_message(pool, oid)
            async with pool.acquire() as conn:
                await conn.execute("update whatsapp_messages set next_attempt_at=now()+interval '1 hour' where id=$1", delayed)
            scheduled = []
            async def fake_deliver(mid):
                scheduled.append(mid)
            monkeypatch.setattr(server, 'deliver_whatsapp_message', fake_deliver)
            actual_sleep = asyncio.sleep
            async def stop_after_scan(_):
                await actual_sleep(0.05)
                raise asyncio.CancelledError()
            monkeypatch.setattr(server.asyncio, 'sleep', stop_after_scan)
            with pytest.raises(asyncio.CancelledError):
                await server.recover_whatsapp_queue()
            assert set(scheduled) == {queued, expired}
            assert active not in scheduled and delayed not in scheduled
    asyncio.run(run())


def test_mocked_retry_backoff_and_no_order_changes(monkeypatch):
    async def run():
        async with isolated_db(monkeypatch) as (pool, oid):
            mid = await insert_message(pool, oid)
            sends = []
            def handler(request):
                sends.append(request)
                return httpx.Response(503, json={'error': 'TEST_unavailable'})
            mock_meta(monkeypatch, handler)
            monkeypatch.setattr(server.asyncio, 'sleep', AsyncMock())
            await server.deliver_whatsapp_message(mid)
            await server.deliver_whatsapp_message(mid)
            assert len(sends) == 3
            async with pool.acquire() as conn:
                row = await conn.fetchrow('select status,error_text,lease_until,next_attempt_at>now() as delayed from whatsapp_messages where id=$1', mid)
                order = await conn.fetchrow('select status,payment_status,total from orders where id=$1', oid)
            assert dict(row) == {'status': 'queued', 'error_text': 'Meta HTTP 503', 'lease_until': None, 'delayed': True}
            assert order['status'] == 'quoted' and order['payment_status'] == 'unpaid' and order['total'] == 10000
    asyncio.run(run())


def test_midtrans_queue_sql_failure_after_commit(monkeypatch):
    async def run():
        async with isolated_db(monkeypatch) as (pool, oid):
            calls = []
            async def failing_queue(conn, row, event):
                calls.append((event, conn.is_in_transaction()))
                await conn.execute('insert into TEST_security_nonexistent_table values (1)')
            monkeypatch.setattr(server, 'queue_whatsapp_event', failing_queue)
            monkeypatch.setattr(server, 'schedule_whatsapp', lambda *args: None)
            import os
            body = {'order_id': 'TEST_security_provider', 'status_code': '200', 'gross_amount': '10000.00',
                    'transaction_status': 'settlement', 'fraud_status': 'accept', 'payment_type': 'gopay',
                    'transaction_id': 'TEST_security_transaction'}
            body['signature_key'] = hashlib.sha512(('TEST_security_provider20010000.00' + os.environ['MIDTRANS_SERVER_KEY']).encode()).hexdigest()
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url=BASE) as client:
                for _ in range(2):
                    response = await client.post('/api/midtrans/webhook', json=body)
                    assert response.status_code == 200 and response.json() == {'ok': True}
            async with pool.acquire() as conn:
                row = await conn.fetchrow('select status,payment_status,paid_amount from orders where id=$1', oid)
                count = await conn.fetchval('select count(*) from transactions where order_id=$1', oid)
            assert dict(row) == {'status': 'received', 'payment_status': 'paid', 'paid_amount': 10000}
            assert count == 1 and len(calls) == 4 and all(not in_tx for _, in_tx in calls)
    asyncio.run(run())


def test_callback_delivered_can_progress_to_read(monkeypatch):
    async def run():
        async with isolated_db(monkeypatch) as (pool, oid):
            mid = await insert_message(pool, oid)
            async with pool.acquire() as conn:
                await conn.execute("update whatsapp_messages set status='delivered',meta_message_id='TEST_security_progress' where id=$1", mid)
            payload = {'object': 'whatsapp_business_account', 'entry': [{'changes': [{'value': {'statuses': [{'id': 'TEST_security_progress', 'status': 'read'}]}}]}]}
            raw = json.dumps(payload).encode()
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server.app), base_url=BASE) as client:
                response = await client.post('/api/whatsapp/webhook', content=raw, headers={'X-Hub-Signature-256': signed(raw)})
                assert response.status_code == 200
            async with pool.acquire() as conn:
                state = await conn.fetchval('select status from whatsapp_messages where id=$1', mid)
            assert state == 'read', 'Delivered is wrongly treated as terminal; read callback ignored'
    asyncio.run(run())