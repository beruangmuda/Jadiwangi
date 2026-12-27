import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDailyClosing,handoverService} from '../src/dailyClosing.ts';
const base={outletId:'outlet-a',day:'2026-12-26',reportedAt:'2026-12-26T10:01:00Z',staffLabel:'pegawai-uji',revision:1,customerCount:2,orderCount:3,paidCount:2,cashCount:1,qrisCount:1,otherPaidCount:0,unpaidCount:1,unpaid:[{orderId:'o1',number:'UJI-001',customer:'Pelanggan A',phone:'private-not-in-contract'}],handoverCount:1,handovers:[{orderId:'old',number:'UJI-000',customer:'Pelanggan B',paid:true,deliveryMode:'delivery'}]};
test('Owner closing consumes immutable report, keeps unique customer vs order counts and excludes unused contact data',()=>{
 const report=validateDailyClosing(base,'outlet-a','2026-12-26')!;
 assert.equal(report.customerCount,2);assert.equal(report.orderCount,3);assert.equal(report.unpaid[0].customer,'Pelanggan A');assert.equal('phone' in report.unpaid[0],false);
 assert.equal(report.handovers[0].paid,true);assert.equal(handoverService(report.handovers[0].deliveryMode),'Antar');
 assert.equal(handoverService('pickup'),'Jemput');assert.equal(handoverService('roundtrip'),'Antar jemput');assert.equal(handoverService('none'),null);
});
test('legacy snapshot unavailable is null; invalid scope, mismatched counts and invalid payment states rejected',()=>{
 assert.equal(validateDailyClosing(null,'outlet-a','2026-12-26'),null);
 assert.throws(()=>validateDailyClosing(base,'outlet-b','2026-12-26'));
 assert.throws(()=>validateDailyClosing(base,'outlet-a','2026-12-25'));
 assert.throws(()=>validateDailyClosing({...base,paidCount:3},'outlet-a','2026-12-26'));
 assert.throws(()=>validateDailyClosing({...base,handovers:[{...base.handovers[0],paid:'true'}]},'outlet-a','2026-12-26'));
 assert.equal(validateDailyClosing({...base,customerCount:null},'outlet-a','2026-12-26')!.customerCount,null);
});
test('Link Aja paid-internal count is separate from other real payments and legacy defaults zero',()=>{
 const r=validateDailyClosing({...base,orderCount:4,paidCount:3,ownerInternalCount:1,handovers:[{...base.handovers[0],method:'owner_internal'}]},'outlet-a','2026-12-26')!;
 assert.equal(r.ownerInternalCount,1);assert.equal(r.otherPaidCount,0);assert.equal(r.handovers[0].method,'owner_internal');
 assert.equal(validateDailyClosing(base,'outlet-a','2026-12-26')!.ownerInternalCount,0);
 assert.throws(()=>validateDailyClosing({...base,ownerInternalCount:1},'outlet-a','2026-12-26'));
});
