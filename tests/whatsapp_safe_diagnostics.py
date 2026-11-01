"""Read-only diagnostics: print only counts, lint findings, and sanitized error frames."""
import asyncio
import os
from pathlib import Path
import subprocess

import asyncpg
from dotenv import load_dotenv

ROOT = Path('/app')
load_dotenv(ROOT / 'backend/.env')
secrets = [os.getenv(key, '') for key in ('META_PHONE_NUMBER_ID','META_ACCESS_TOKEN','META_APP_SECRET','META_VERIFY_TOKEN','MIDTRANS_SERVER_KEY','SUPABASE_DB_PASSWORD')]

def sanitize(text):
    for value in secrets:
        if value:
            text = text.replace(value, '[REDACTED]')
    return text

for path in (ROOT / 'test_reports/pytest').glob('whatsapp*.xml'):
    path.write_text(sanitize(path.read_text()))

for path in Path('/var/log/supervisor').glob('backend*log'):
    lines = path.read_text(errors='replace').splitlines()
    errors = [line for line in lines[-150:] if 'AttributeError' in line or 'body.get' in line or 'receive_whatsapp_webhook' in line]
    if errors:
        print(path.name + ': ' + sanitize('\n'.join(errors)))

lint = subprocess.run(['ruff','check','/app/backend/server.py','--output-format','concise'], capture_output=True, text=True)
print('LINT_EXIT:', lint.returncode)
print(sanitize(lint.stdout))

async def check_cleanup():
    conn = await asyncpg.connect(user=os.environ['SUPABASE_DB_USER'], password=os.environ['SUPABASE_DB_PASSWORD'], host=os.environ['SUPABASE_DB_HOST'], port=int(os.environ['SUPABASE_DB_PORT']), database=os.environ['SUPABASE_DB_NAME'], statement_cache_size=0)
    try:
        for table in ('orders','whatsapp_messages','transactions','outlets','services'):
            print(table + '_count:', await conn.fetchval('select count(*) from ' + table))
        print('TEST_cloud_customers_remaining:', await conn.fetchval("select count(*) from customers where name='TEST_cloud'"))
    finally:
        await conn.close()

asyncio.run(check_cleanup())