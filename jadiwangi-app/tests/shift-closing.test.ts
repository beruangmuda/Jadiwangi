import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateShiftClosings,shiftPaymentBreakdown,paymentTimingLabel} from '../src/shiftClosing.ts';
const day='2026-12-26',outlet='outlet-a',startedAt='2026-12-26T01:00:00Z',closedAt='2026-12-26T08:00:00Z',priorDate='2026-12-24T04:00:00Z';
const note={id:'order-a',number:'NOTA/001',customer:'Pelanggan uji',createdAt:startedAt,paidAt:null,handedAt:null,status:'RECEIVED',payment:'UNPAID',total:63000,method:null,paymentSource:null,paymentTiming:null,items:[{label:'Cuci',actual:6,billable:6,unit:'kg',amount:63000,price:10500}],phone:'forged',storagePath:'forged'};
const paid={...note,id:'order-b',status:'RECEIVED',payment:'PAID',paidAt:startedAt,method:'qris',paymentSource:'qris_static',paymentTiming:'upfront'};
const old={...paid,id:'old-1',createdAt:priorDate,status:'HANDED_OVER',paidAt:'2026-12-26T07:00:00Z',handedAt:closedAt,total:75000,paymentTiming:'pickup',createdInShift:false};
const previouslyPaid={...old,id:'old-2',paidAt:priorDate,total:92000,paymentTiming:'upfront'};
const previouslyCash={...previouslyPaid,id:'old-3',method:'cash',paymentSource:null,total:65000};
const unpaid=[note,{...note,id:'order-f'}];
const receipts=[
 {...paid,id:'new-1',total:100000,createdInShift:true},
 {...paid,id:'new-2',total:105000,createdInShift:true},
 {...paid,id:'new-3',total:110000,createdInShift:true},
 {...paid,id:'new-4',method:'cash',paymentSource:null,total:110000,createdInShift:true},
 old,
];
const shift={shiftId:'shift-a',outletId:outlet,day,staffLabel:'Pegawai A',startedAt,closedAt,report:{orderCount:6,newPaid:{cash:1,qris:3,other:0},totalPayment:500000,cash:110000,qris:390000,other:0,pettyBalance:150000,unpaid,payments:receipts,handovers:[old,previouslyPaid,previouslyCash]}};
test('six new orders, four paid three QRIS one cash, two unpaid, three pickups: prior-paid pickup does not double count',()=>{
 const [s]=validateShiftClosings([shift],outlet,day);const r=s.report!;const b=shiftPaymentBreakdown(r);
 assert.equal(r.orderCount,6);assert.equal(b.newPaidTotal,4);assert.equal(r.unpaid.length,2);assert.equal(r.handovers.length,3);
 assert.equal(r.totalPayment,500000);assert.equal(b.priorSettlement,75000);assert.equal(b.groups.qris.length,4);assert.equal(b.groups.cash.length,1);assert.equal(b.groups.qris.reduce((n,o)=>n+o.total,0),390000);
 assert.ok(!b.groups.qris.some(o=>o.id==='old-2'));assert.equal(r.handovers[0].paymentSource,'qris_static');assert.equal(r.handovers[0].paymentTiming,'pickup');assert.equal(r.handovers[1].paymentTiming,'upfront');
 assert.equal(paymentTimingLabel(r.handovers[0].paymentTiming),'Bayar saat Pengambilan');assert.equal(paymentTimingLabel(r.handovers[1].paymentTiming),'Bayar di Awal');assert.equal(paymentTimingLabel('before_pickup'),'Bayar sebelum Pengambilan');assert.equal(paymentTimingLabel(null),null);
 assert.equal(r.unpaid[0].items[0].actual,6);assert.ok(!JSON.stringify(s).includes('forged'));
});
test('multiple same-day shifts and unresolved sessions, legacy empty',()=>{
 assert.equal(validateShiftClosings([shift,{...shift,shiftId:'shift-b',closedAt:null,report:null}],outlet,day).length,2);
 assert.deepEqual(validateShiftClosings([],outlet,day),[]);assert.throws(()=>validateShiftClosings([shift,shift],outlet,day));
});
test('reject wrong scope, inconsistent money/counts, unpaid handovers and duplicated notes',()=>{
 assert.throws(()=>validateShiftClosings([shift],'other',day));assert.throws(()=>validateShiftClosings([shift],outlet,'2026-12-25'));
 for(const report of [{...shift.report,totalPayment:1},{...shift.report,newPaid:{cash:2,qris:3,other:0}},{...shift.report,handovers:[note]},{...shift.report,unpaid:[note,note]},{...shift.report,payments:receipts.slice(1)},{...shift.report,payments:[...receipts,old]},{...shift.report,payments:[...receipts.slice(0,4),{...old,createdInShift:null}]},{...shift.report,unpaid:[paid,note]}])assert.throws(()=>validateShiftClosings([{...shift,report}],outlet,day));
});
test('empty closed shift is valid and never estimates missing historical data',()=>{
 const [s]=validateShiftClosings([{...shift,report:{...shift.report,orderCount:0,newPaid:{cash:0,qris:0,other:0},totalPayment:0,cash:0,qris:0,unpaid:[],payments:[],handovers:[]}}],outlet,day);
 assert.equal(shiftPaymentBreakdown(s.report!).priorSettlement,0);
});
test('Link Aja is a closed internal note, not cash or other real funds',()=>{
 const internal={...paid,id:'internal-1',method:'owner_internal',paymentSource:null,ownerInternal:true,total:88000,paymentTiming:null};
 const r={...shift.report,orderCount:7,newPaid:{...shift.report.newPaid,ownerInternal:1},internalOrders:[internal],handovers:[...shift.report.handovers,{...internal,status:'HANDED_OVER',handedAt:closedAt}]};
 const [s]=validateShiftClosings([{...shift,report:r}],outlet,day);
 const breakdown=shiftPaymentBreakdown(s.report!);
 assert.equal(breakdown.newPaidTotal,5);assert.equal(breakdown.groups.other.length,0);assert.equal(s.report!.totalPayment,500000);assert.equal(s.report!.internalOrders![0].method,'owner_internal');assert.equal(s.report!.handovers.at(-1)!.ownerInternal,true);
 assert.throws(()=>validateShiftClosings([{...shift,report:{...r,payments:[...r.payments,{...internal,createdInShift:true}]}}],outlet,day));
 assert.throws(()=>validateShiftClosings([{...shift,report:{...r,internalOrders:[]}}],outlet,day));
});
