import test from 'node:test';import assert from 'node:assert/strict';
import {emptyBook,outlets,services,priceItem,nextOrder,deliveryOption,productionRoute,advanceProduction,advanceOrder,stageLabel,expiry,deferPayment,selectQrisPreview,confirmQrisPreview,confirmStaticQrisPreview,staticQrisDetailsValid,qrisEvidenceReference,cashPayment,recordReceiptPreview,receiptText,completionReceiptText,readyText,dashboardOrders,cashExpected} from '../src/domain.ts';
const at='2026-12-25T09:00:00.000Z',outlet=outlets[0],find=(id:string)=>services.find(s=>s.id===id)!;
const create=(ids=['cks-reg'],delivery:'none'|'pickup'|'delivery'|'roundtrip'='none')=>nextOrder(emptyBook,outlet,'Pelanggan','081234567890',true,ids.map(id=>priceItem(find(id),5)),'','o',at,delivery);
const proof={uri:'proof.jpg',capturedAt:at,expiresAt:expiry(at),verified:true};
function ready(order:ReturnType<typeof create>){for(let i=0;i<5&&order.status!=='READY';i++)order=advanceProduction(order,at);assert.equal(order.status,'READY');return order}
test('shipping is one per order, default zero, amounts exactly as approved',()=>{
 assert.equal(create().total,52500);assert.equal(create(['cks-reg'],'pickup').total,57500);assert.equal(create(['cks-reg'],'delivery').total,57500);
 const order=create(['cks-reg','lipat-reg'],'roundtrip');assert.equal(order.shippingFee,10000);assert.equal(order.total,102500);
 assert.match(receiptText(order,outlet),/Ongkir Antar Jemput • Rp10.000/);assert.match(readyText(order,outlet),/\*Sudah Selesai dan Siap Diantar\*/);
 assert.throws(()=>deliveryOption('forged' as any));
});
test('five production stages advance in order; skips only unused kiloan operations',()=>{
 const order=create();assert.deepEqual(productionRoute(order),['WASHING','DRYER','IRON_QUEUE','PACKING','READY']);
 assert.deepEqual(productionRoute(create(['lipat-reg'])),['WASHING','DRYER','PACKING','READY']);
 assert.deepEqual(productionRoute(create(['setrika-reg'])),['IRON_QUEUE','PACKING','READY']);
 assert.deepEqual(productionRoute(create(['lipat-reg','setrika-reg'])),['WASHING','DRYER','IRON_QUEUE','PACKING','READY']);
 let p=order;for(const label of ['Dicuci','Pengering','Antrian Setrika','Packing']){p=advanceProduction(p,at);assert.equal(stageLabel(p),label);assert.equal(p.status,'IN_PROGRESS')}
 p=advanceProduction(p,at);assert.equal(p.status,'READY');assert.equal(p.notices.filter(n=>n.event==='ready').length,1);assert.equal(ready(create(['cks-reg'],'pickup')).notices.filter(n=>n.event==='ready').length,1);assert.throws(()=>advanceProduction(p,at));
});
test('receipt only after payment or explicit deferred choice; final receipt only after handover',()=>{
 let order=create();assert.equal(order.notices.length,0);assert.throws(()=>recordReceiptPreview(order,'receipt',at));assert.throws(()=>recordReceiptPreview(order,'completion',at));
 order=deferPayment(order);assert.equal(order.payment,'UNPAID');order=recordReceiptPreview(order,'receipt',at);assert.equal(order.notices.length,1);assert.equal(recordReceiptPreview(order,'receipt',at).notices.length,1);
 order=ready(order);assert.throws(()=>deferPayment(order));assert.throws(()=>advanceOrder(order,'HANDED_OVER',at));assert.throws(()=>completionReceiptText(order,outlet));
 order=selectQrisPreview(order);assert.throws(()=>deferPayment(order));assert.throws(()=>advanceOrder(order,'HANDED_OVER',at));order=confirmQrisPreview(order,at);
 assert.equal(order.payment,'PAID');assert.throws(()=>recordReceiptPreview(order,'completion',at));order=advanceOrder(order,'HANDED_OVER',at);assert.equal(order.evidence,undefined);
 assert.match(completionReceiptText(order,outlet),/\*Sudah Selesai\*/);assert.match(completionReceiptText(order,outlet),/QRIS • \*LUNAS\*/);order=recordReceiptPreview(order,'completion',at);assert.equal(order.notices.filter(n=>n.event==='completion').length,1);assert.equal(recordReceiptPreview(order,'completion',at).notices.filter(n=>n.event==='completion').length,1);
});
test('shipping included in final payment and cash/dashboard totals, no duplicate payment',()=>{
 const order=create(['cks-reg'],'roundtrip'),shift={id:'shift',outletId:outlet.id,openedAt:at,opening:10000};
 assert.throws(()=>cashPayment(order,52500,shift,at));const paid=cashPayment(order,62500,shift,at);
 const b={...emptyBook,orders:[paid],shifts:[shift]};assert.equal(dashboardOrders(b,outlet.id,at).income,62500);assert.equal(cashExpected(b,shift),72500);assert.throws(()=>cashPayment(paid,62500,shift,at));assert.throws(()=>selectQrisPreview(paid));
});

test('static QRIS requires exact amount, reference, photo and explicit merchant check',()=>{
 const order=create();assert.equal(staticQrisDetailsValid(order,order.total,'REF1000',true,proof),true);
 for(const [amount,reference,checked,evidence] of [[1,'REF1000',true,proof],[order.total,'',true,proof],[order.total,'REF1000',false,proof],[order.total,'REF1000',true,undefined]] as const)assert.equal(staticQrisDetailsValid(order,amount,reference,checked,evidence),false);
 const paid=confirmStaticQrisPreview(order,order.total,'REF1000',true,proof,at);assert.equal(paid.payment,'PAID');assert.equal(paid.method,'qris');assert.equal(paid.paymentSource,'qris_static');assert.equal(staticQrisDetailsValid(paid,order.total,'REF1000',true,proof),false);
});

test('simplified QRIS generates a system evidence ID; tagihan and explicit confirmation are still required',()=>{
 const order=create(),id='ee7df672-1111-4222-8333-aa1234567890';const reference=qrisEvidenceReference(id);assert.equal(reference,'BUKTI-POS-EE7DF672-1111-4222-8333-AA1234567890');assert.throws(()=>qrisEvidenceReference('bank-ref'));assert.equal(staticQrisDetailsValid(order,order.total,reference,true,proof),true);assert.equal(staticQrisDetailsValid(order,order.total,reference,true,undefined),false);assert.equal(staticQrisDetailsValid(order,order.total,reference,false,proof),false);
});
