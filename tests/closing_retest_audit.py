"""Capture attendance baseline, remove only this run's identified login attendance, and audit counts/logs."""
import sys
import json
from pathlib import Path
sys.path.insert(0, '/app/backend/tests')
from test_daily_closing import sql

path = Path('/app/test_reports/closing_iter36_audit.json')
if sys.argv[1] == 'baseline':
    emp = sql("select id from employees where username='pegawai'")[0]['id']
    data = {'employee_id':str(emp), 'attendance_ids':[str(r['id']) for r in sql('select id from attendance where employee_id=$1',emp)]}
    path.write_text(json.dumps(data,indent=2))
else:
    import uuid
    data=json.loads(path.read_text())
    emp=uuid.UUID(data['employee_id'])
    rows=sql('select id from attendance where employee_id=$1',emp)
    created=[r['id'] for r in rows if str(r['id']) not in data['attendance_ids']]
    # Run only after UI logouts; never delete pre-existing baseline attendance.
    for record_id in created:
        sql('delete from attendance where id=$1 returning id',record_id)
    tables=['outlets','services','orders','order_items','transactions','attendance','daily_closings','whatsapp_messages','auth_sessions','expenses','adjustments','kasbon','work_logs','topups','reviews','vouchers','promos','payroll_manual']
    data['counts']={table:sql(f'select count(*) as n from {table}')[0]['n'] for table in tables}
    data['deleted_attendance_ids']=[str(v) for v in created]
    data['accounts']={table:sql(f'select count(*) as n from {table}')[0]['n'] for table in ['employees','customers']}
    data['pii_fixture_found_in_logs']=any('TEST_closing_customer' in p.read_text(errors='replace') or '6281234567890' in p.read_text(errors='replace') for p in Path('/var/log/supervisor').glob('backend*.log'))
    path.write_text(json.dumps(data,indent=2))
    print(json.dumps(data,indent=2))