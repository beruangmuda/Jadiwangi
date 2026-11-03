"""Remove only the specific UI-test transaction event supplied by the testing run."""
import sys
from dotenv import dotenv_values
from pymongo import MongoClient


def main():
    event_id = sys.argv[1]
    if not event_id.startswith('TEST_ui_growth_'):
        raise ValueError('Only a specific UI test event may be cleaned')
    env = dotenv_values('/app/backend/.env')
    with MongoClient(env['MONGO_URL']) as client:
        collection = client[env['DB_NAME']].app_transactions
        records = list(collection.find({'event_id': event_id}, {'_id': 1, 'customer_name': 1}))
        assert all(record['customer_name'] == 'TEST_UI_Customer' for record in records)
        ids = [record['_id'] for record in records]
        if ids:
            result = collection.delete_many({'_id': {'$in': ids}})
            print(f'Deleted {result.deleted_count} exact UI-test transaction ids')
        assert collection.count_documents({'event_id': event_id}) == 0
        print('PASS UI transaction cleanup verified')


if __name__ == '__main__':
    main()