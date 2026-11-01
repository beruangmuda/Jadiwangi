"""Sanitized lint/error summaries and read-only TEST cleanup verification."""
import asyncio
import json
import os
import py_compile
import subprocess
from collections import Counter
from pathlib import Path

import asyncpg
from dotenv import load_dotenv

ROOT = Path('/app')
load_dotenv(ROOT / 'backend/.env')


async def run():
    py_compile.compile(str(ROOT / 'backend/server.py'), doraise=True)
    lint = subprocess.run(['ruff', 'check', str(ROOT / 'backend/server.py'), '--output-format', 'json'], capture_output=True, text=True)
    findings = json.loads(lint.stdout)
    result = {'syntax': 'PASS', 'ruff_exit': lint.returncode, 'ruff_findings': len(findings),
              'ruff_codes': dict(Counter(f['code'] for f in findings))}
    # Never print access logs or secrets. Only whitelisted exception/source lines are retained.
    errors = []
    for path in Path('/var/log/supervisor').glob('backend*err*log'):
        for line in path.read_text(errors='replace').splitlines()[-400:]:
            if ('KeyError:' in line or 'asyncpg.exceptions.DataError:' in line or
                ('server.py' in line and 'receive_whatsapp_webhook' in line)):
                errors.append(line.strip())
    secrets = [os.getenv(k, '') for k in ('META_ACCESS_TOKEN', 'META_APP_SECRET', 'META_VERIFY_TOKEN', 'META_PHONE_NUMBER_ID', 'SUPABASE_DB_PASSWORD', 'MIDTRANS_SERVER_KEY')]
    for secret in secrets:
        if secret:
            errors = [line.replace(secret, '[REDACTED]') for line in errors]
    result['callback_errors'] = errors[-12:]
    conn = await asyncpg.connect(user=os.environ['SUPABASE_DB_USER'], password=os.environ['SUPABASE_DB_PASSWORD'],
        host=os.environ['SUPABASE_DB_HOST'], port=int(os.environ['SUPABASE_DB_PORT']), database=os.environ['SUPABASE_DB_NAME'], statement_cache_size=0)
    try:
        result['test_schemas_remaining'] = await conn.fetchval("select count(*) from pg_namespace where nspname like 'test_security_%'")
        result['public_test_orders_remaining'] = await conn.fetchval("select count(*) from orders where code like 'TEST_security%'")
        result['public_test_messages_remaining'] = await conn.fetchval("select count(*) from whatsapp_messages where event_key like 'TEST_security%'")
        result['public_operational_counts'] = {table: await conn.fetchval('select count(*) from public.' + table)
            for table in ('orders', 'whatsapp_messages', 'transactions', 'outlets', 'services')}
    finally:
        await conn.close()
    (ROOT / 'test_reports/whatsapp_security_diagnostics.json').write_text(json.dumps(result, indent=2))
    print(json.dumps(result, indent=2))


asyncio.run(run())