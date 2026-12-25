import test from 'node:test';
import assert from 'node:assert/strict';
import {expensesForClosing,evidenceAvailable,type ClosingExpense} from '../src/closingEvidence.ts';
const row:ClosingExpense={id:'1',outletId:'pulomas',date:'2026-12-25',createdAt:'2026-12-25T10:00:00Z',note:'Uji',amount:15000,evidence:{storagePath:'private/test.jpg',expiresAt:'2027-02-25T10:00:00Z',verified:true}};
test('closing evidence filters exact outlet and date, does not show expired photo',()=>{
 assert.deepEqual(expensesForClosing([row,{...row,id:'2',outletId:'other'},{...row,id:'3',date:'2026-12-24'}],'pulomas','2026-12-25'),[row]);
 assert.equal(evidenceAvailable(row,Date.parse('2027-02-24T00:00:00Z')),true);
 assert.equal(evidenceAvailable(row,Date.parse('2027-02-25T10:00:00Z')),false);
 assert.equal(evidenceAvailable({...row,evidence:{storagePath:''}},Date.now()),false);
});
