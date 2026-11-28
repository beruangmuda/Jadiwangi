"""Create/clean only exact-id temporary churn transactions for browser trend verification."""
import json
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from bson import ObjectId
from dotenv import dotenv_values
from pymongo import MongoClient

STATE = Path('/app/test_reports/artifacts/iteration9_churn_fixture_ids.json')


def main():
    env = dotenv_values('/app/backend/.env')
    with MongoClient(env['MONGO_URL']) as client:
        collection = client[env['DB_NAME']].app_transactions
        if sys.argv[1] == 'cleanup':
            ids = [ObjectId(value) for value in json.loads(STATE.read_text())]
            collection.delete_many({'_id': {'$in': ids}})
            assert collection.count_documents({'_id': {'$in': ids}}) == 0
            STATE.unlink()
            print(f'PASS: Removed {len(ids)} exact-id UI fixture transactions')
            return
        assert not STATE.exists(), 'Previous fixture needs cleanup first'
        suffix = uuid.uuid4().hex
        now = datetime.now(ZoneInfo('Asia/Jakarta'))
        month_index = now.year * 12 + now.month - 1
        ids = []
        STATE.write_text('[]')
        try:
            # Two separated series verify genuine 0/100 rates and an internal null gap.
            for index, (customer, months_back) in enumerate([('early', 8), ('early', 7), ('lost', 3), ('retained', 2), ('retained', 1)]):
                year, month = divmod(month_index - months_back, 12)
                moment = datetime(year, month + 1, 10, 10, tzinfo=ZoneInfo('Asia/Jakarta'))
                identifier = ObjectId()
                ids.append(identifier)
                STATE.write_text(json.dumps([str(value) for value in ids]))
                collection.insert_one({'_id': identifier, 'event_id': f'TEST_ui_churn_{suffix}_{index}',
                                       'transaction_id': f'TEST_ui_churn_tx_{suffix}_{index}',
                                       'customer_name': f'TEST_ui_churn_{customer}',
                                       'customer_key': f'TEST_ui_churn_{customer}_{suffix}',
                                       'transaction_at': moment.astimezone(timezone.utc), 'total': 10000,
                                       'service': 'TEST_churn', 'outlet': 'TEST_churn'})
            print(f'PASS: Created {len(ids)} temporary UI trend transactions; no integration key accessed')
        except Exception:
            collection.delete_many({'_id': {'$in': ids}})
            STATE.unlink()
            raise


if __name__ == '__main__':
    main()