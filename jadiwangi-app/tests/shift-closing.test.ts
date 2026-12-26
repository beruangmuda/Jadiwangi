import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateShiftClosings} from '../src/shiftClosing.ts';
const day='2026-12-26',outlet='outlet-a',startedAt='2026-12-26T01:00:00Z',closedAt='2026-12-26T08:00:00Z';
const note={id:'order-a',number:'NOTA/001',customer:'Pelanggan uji',createdAt:startedAt,paidAt:null,handedAt:null,status:'RECEIVED',payment:'UNPAID',total:63000,method:null,paymentSource:null,items:[{label:'Cuci',actual:6,billable:6,unit:'kg',amount:63000,price:10500}],phone:'forged',storagePath:'forged'};
const paid={...note,id:'order-b',status:'HANDED_OVER',payment:'PAID',paidAt:startedAt,handedAt:closedAt,method:'qris',paymentSource:'qris_static'};
const shift={shiftId:'shift-a',outletId:outlet,day,staffLabel:'Pegawai A',startedAt,closedAt,report:{orderCount:1,totalPayment:100000,cash:37000,qris:63000,other:0,pettyBalance:150000,deferred:[note],handovers:[paid]}};
test('shift receipt snapshots preserve actual fields and strip contact/evidence paths',()=>{
 const [s]=validateShiftClosings([shift],outlet,day);assert.equal(s.report?.handovers[0].paymentSource,'qris_static');assert.equal(s.report?.deferred[0].payment,'UNPAID');assert.equal(s.report?.handovers[0].items[0].actual,6);assert.ok(!JSON.stringify(s).includes('forged'));assert.equal(s.report?.totalPayment,100000);
});
test('multiple same-day shifts and unresolved sessions, legacy empty',()=>{
 assert.equal(validateShiftClosings([shift,{...shift,shiftId:'shift-b',closedAt:null,report:null}],outlet,day).length,2);
 assert.deepEqual(validateShiftClosings([],outlet,day),[]);assert.throws(()=>validateShiftClosings([shift,shift],outlet,day));
});
test('reject wrong scope, inconsistent money, unpaid handovers and duplicated notes',()=>{
 assert.throws(()=>validateShiftClosings([shift],'other',day));assert.throws(()=>validateShiftClosings([shift],outlet,'2026-12-25'));
 for(const report of [{...shift.report,totalPayment:1},{...shift.report,handovers:[note]},{...shift.report,deferred:[note,note]}])assert.throws(()=>validateShiftClosings([{...shift,report}],outlet,day));
});
