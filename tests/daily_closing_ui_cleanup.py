"""Track attendance created by this employee UI login; delete only its newly observed ID."""
import json
import sys
from pathlib import Path

sys.path.insert(0, '/app/backend/tests')
from test_daily_closing import sql

TRACK = Path('/app/test_reports/daily_closing_attendance_baseline.json')
employee = sql("select id from employees where username='pegawai'")[0]['id']
if sys.argv[1] == 'before':
    rows = sql('select id from attendance where employee_id=$1', employee)
    TRACK.write_text(json.dumps([str(r['id']) for r in rows]))
    print('Baseline attendance:', len(rows))
else:
    baseline = set(json.loads(TRACK.read_text()))
    rows = sql('select id from attendance where employee_id=$1', employee)
    new = [r['id'] for r in rows if str(r['id']) not in baseline]
    for attendance_id in new:
        sql('delete from attendance where id=$1 and employee_id=$2 returning id', attendance_id, employee)
    print('Removed UI-login attendance rows:', len(new))
    tables = ('outlets', 'services', 'orders', 'order_items', 'transactions', 'attendance', 'daily_closings', 'whatsapp_messages')
    counts = {table: sql(f'select count(*) as n from {table}')[0]['n'] for table in tables}
    print('Final operational counts:', counts)
    Path('/app/test_reports/daily_closing_cleanup.json').write_text(json.dumps(counts))