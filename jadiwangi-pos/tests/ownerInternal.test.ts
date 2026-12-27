import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBook,outlets,services,nextOrder,priceItem,isOwnerInternalDraft,ownerInternalFinalizePayload,finalizeOwnerInternalDraft,isOwnerInternalOrder,paymentMethodLabel,cashPayment,deferPayment,selectQrisPreview,staticQrisDetailsValid,selectOrders,dashboardOrders,dailyTotals,paidCustomerSpend,isLoyalCustomer,receiptText,readyText,completionReceiptText,advanceOrder,type Order} from '../src/domain.ts';
const at='2026-12-26T04:00:00.000Z',outlet=outlets[0],phone='081234567890';
const quote=(changes:Partial<Order>={}):Order=>({...nextOrder(emptyBook,outlet,'Contoh Pengujian',phone,true,[priceItem(services[0],5)],'','example-id',at),number:'Draft pembayaran',isDraft:true,rowVersion:1,...changes});
const draft=quote({ownerInternal:true});
const settled:Order={...draft,isDraft:false,number:'JWPUL/20261226/001',payment:'PAID',method:'owner_internal',paidAt:at};
test('only authoritative flagged draft selects Link Aja; exact special finalize payload, no local name or phone inference',()=>{
 assert.equal(isOwnerInternalDraft(quote()),false);
 assert.equal(isOwnerInternalDraft(quote({ownerInternal:false})),false);
 assert.equal(isOwnerInternalDraft(draft),true);
 assert.equal(isOwnerInternalDraft(settled),false);
 assert.deepEqual(ownerInternalFinalizePayload(draft),{id:draft.id,rowVersion:1,mode:'owner_internal'});
 assert.throws(()=>ownerInternalFinalizePayload(quote()),/Link Aja/);
 assert.throws(()=>ownerInternalFinalizePayload({...draft,rowVersion:undefined}),/Link Aja/);
 assert.throws(()=>ownerInternalFinalizePayload(settled),/Link Aja/);
 assert.equal(cashPayment(quote(),quote().total,undefined,at).method,'cash');
 assert.equal(deferPayment(quote()).paymentDeferred,true);
 assert.throws(()=>cashPayment(draft,draft.total,undefined,at),/Link Aja/);
 assert.throws(()=>deferPayment(draft));
 assert.throws(()=>selectQrisPreview(draft));
 assert.equal(staticQrisDetailsValid(draft,draft.total,'TEST-1234',true,{uri:'sample.jpg',capturedAt:at,expiresAt:at,verified:true}),false);
});
test('Link Aja saves only server acknowledgement; ambiguous retry reuses original mode and draft ID',async()=>{
 const payloads:unknown[]=[];
 let release!:(value:Order)=>void;
 let resolved=false;
 const promise=finalizeOwnerInternalDraft(draft,async payload=>{payloads.push(payload);return new Promise<Order>(r=>{release=r})}).then(result=>{resolved=true;return result;});
 assert.equal(resolved,false);assert.equal(draft.payment,'UNPAID');assert.equal(draft.isDraft,true);
 release(settled);assert.deepEqual(await promise,settled);
 assert.equal(resolved,true);
 await assert.rejects(finalizeOwnerInternalDraft(draft,async payload=>{payloads.push(payload);throw Error('network timeout')}),/network timeout/);
 assert.deepEqual(await finalizeOwnerInternalDraft(draft,async payload=>{payloads.push(payload);return settled}),settled);
 assert.deepEqual(payloads,[ownerInternalFinalizePayload(draft),ownerInternalFinalizePayload(draft),ownerInternalFinalizePayload(draft)]);
 for(const invalid of [undefined,draft,{...settled,method:'cash'},{...settled,ownerInternal:false},{...settled,paidAt:undefined},{...settled,cashReceived:50000},{...settled,paymentDeferred:true},{...settled,number:'Draft pembayaran'},{...settled,outletId:outlets[1].id},{...settled,id:'wrong'}]){
  await assert.rejects(finalizeOwnerInternalDraft(draft,async()=>invalid),/belum terkonfirmasi/);
 }
});
test('Link Aja retains order volume and production but excludes internal amounts from all income/spend and turnover selectors',()=>{
 const internal={...settled,total:20_000_000},cash:Order={...settled,id:'cash',ownerInternal:false,method:'cash',total:50000},qris:Order={...settled,id:'qris',ownerInternal:false,method:'qris',total:60000};
 const book={...emptyBook,orders:[internal,cash,qris]};
 assert.equal(isOwnerInternalOrder(internal),true);
 assert.equal(isOwnerInternalOrder({...internal,ownerInternal:undefined}),true);
 assert.deepEqual(selectOrders(book,outlet.id,'INCOME_TODAY',at).map(o=>o.id).sort(),['cash','qris']);
 const dashboard=dashboardOrders(book,outlet.id,at);assert.equal(dashboard.today,3);assert.equal(dashboard.todayActive,3);assert.equal(dashboard.processing,3);assert.equal(dashboard.income,110000);assert.equal(dashboard.turnover,110000);
 const totals=dailyTotals(book,outlet.id,at);assert.equal(totals.transactions,3);assert.equal(totals.kg,15);assert.equal(totals.income,110000);assert.equal(totals.turnover,110000);assert.equal(totals.cash,50000);assert.equal(totals.qris,60000);
 assert.equal(paidCustomerSpend(book,phone),110000);assert.equal(isLoyalCustomer(book,phone),false);
});
test('Link Aja is labeled correctly on order, pickup and completion receipts and remains eligible for paid handover',()=>{
 assert.equal(paymentMethodLabel(settled.method),'Link Aja');
 assert.match(receiptText(settled,outlet),/Pembayaran: Link Aja • \*LUNAS\*/);
 assert.doesNotMatch(receiptText(settled,outlet),/Pembayaran: (Tunai|QRIS)/);
 const ready:Order={...settled,status:'READY'};
 assert.match(readyText(ready,outlet),/Status pembayaran: Link Aja • \*LUNAS\*/);
 const done=advanceOrder(ready,'HANDED_OVER',at);
 assert.equal(done.method,'owner_internal');
 assert.match(completionReceiptText(done,outlet),/Pembayaran: Link Aja • \*LUNAS\*/);
});
