"""Targeted WhatsApp security/resilience defects; all outbound delivery is TEST-MOCKED."""
import asyncio
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock

import httpx
import requests

from test_whatsapp_cloud import BASE, ROOT, server, signed


def test_signed_nonobject_payload_rejected_without_500():
    raw = b'[]'
    response = requests.post(BASE + '/api/whatsapp/webhook', data=raw, headers={'X-Hub-Signature-256': signed(raw)}, timeout=30)
    assert response.status_code == 400, 'Signed JSON array must be rejected as bad input, not server error'


def test_verification_token_is_not_present_in_access_logs():
    import os
    token = os.environ['META_VERIFY_TOKEN']
    matched = []
    for path in (ROOT / '../var/log/supervisor').glob('backend*log'):
        if token in path.read_text(errors='replace'):
            matched.append(path.name)
    # Absolute path fallback: /app/../var is /var.
    assert not matched, 'META_VERIFY_TOKEN exposed in backend access log (value suppressed)'


def test_concurrent_delivery_claim_is_idempotent(monkeypatch):
    async def run():
        message = {'payload': {'messaging_product':'whatsapp','type':'template','to':'TEST_no_recipient'}, 'status':'queued'}
        fetched = 0
        barrier = asyncio.Event()
        async def read(*args):
            nonlocal fetched
            fetched += 1
            if fetched == 2:
                barrier.set()
            await barrier.wait()
            return message
        class FakeConnection:
            fetchrow = staticmethod(read)
            execute = AsyncMock()
        class FakePool:
            @asynccontextmanager
            async def acquire(self):
                yield FakeConnection()
        sent = []
        def handler(request):
            sent.append(request)
            return httpx.Response(200, json={'messages':[{'id':'TEST_meta_id'}]})
        original = httpx.AsyncClient
        monkeypatch.setenv('META_ACCESS_TOKEN','TEST_NOT_A_REAL_TOKEN')
        monkeypatch.setenv('META_PHONE_NUMBER_ID','TEST_PHONE_ID')
        monkeypatch.setattr(server, 'pool', FakePool())
        monkeypatch.setattr(server.httpx, 'AsyncClient', lambda **kwargs: original(transport=httpx.MockTransport(handler), **kwargs))
        await asyncio.gather(server.deliver_whatsapp_message('TEST_message_id'), server.deliver_whatsapp_message('TEST_message_id'))
        send_count = len(sent)
        assert send_count == 1, 'Two concurrent workers send same queue record twice: missing atomic claim'
    asyncio.run(run())