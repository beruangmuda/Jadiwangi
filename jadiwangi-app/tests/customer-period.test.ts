import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCustomerPeriod,validateCustomerNotes,validateCustomerNoteDetail,customerPageSize} from '../src/customerPeriod.ts';
const key='a'.repeat(32),start='2026-12-01',end='2026-12-29',base={outletId:'pul',start,end,key};
const row={key,name:'Pelanggan B',lastFour:'1202',orders:201,repeatOrders:200,spending:2010000,paidNotes:201,loyal:false,priorSpending:null};
const rank={...base,checkedAt:'2026-12-29T12:00Z',withheldPeriod:0,withheldLifetime:0,unlinkedPeriod:0,loyalCount:0,priorAvailable:false,repeat:[row],spending:[row],loyal:[]};
const notes=Array.from({length:customerPageSize},(_,i)=>({receiptKey:'pos:'+i,source:'pos',number:'N'+i,createdAt:'2026-12-29T01:00Z',paidAt:'2026-12-29T02:00Z',spendDay:end,amount:10000,noteTotal:10000,payment:'PAID',method:'cash'}));
test('customer ranking uses masked identity and scoped valid counts',()=>{
 assert.equal(validateCustomerPeriod(rank,'pul',start,end).spending[0].paidNotes,201);
 assert.throws(()=>validateCustomerPeriod(rank,'wrong',start,end));
 assert.throws(()=>validateCustomerPeriod({...rank,spending:[{...row,lastFour:'0812120212'}]},'pul',start,end));
 assert.throws(()=>validateCustomerPeriod({...rank,repeat:[{...row,repeatOrders:202}]},'pul',start,end));
});
test('pagination retains full total and rejects repeated or out-of-scope note headers',()=>{
 const page={...base,offset:0,count:201,total:2010000,notes};
 assert.equal(validateCustomerNotes(page,'pul',key,start,end,0).total,2010000);
 assert.throws(()=>validateCustomerNotes({...page,notes:[...notes,notes[0]]},'pul',key,start,end,0));
 assert.throws(()=>validateCustomerNotes({...page,notes:notes.map(x=>({...x,spendDay:'2025-01-01'}))},'pul',key,start,end,0));
 assert.throws(()=>validateCustomerNotes({...page,count:25,total:2010000},'pul',key,start,end,0));
});
test('selected note loads independently; historical line price/method cannot be invented',()=>{
 const detail={...base,...notes[0],orderId:'id1',paymentSource:'cash',items:[{label:'CKS',actual:5,unit:'kg',amount:10000,price:2000}]};
 assert.equal(validateCustomerNoteDetail(detail,'pul',key,detail.receiptKey).items.length,1);
 const archive={...detail,receiptKey:'archive:1',source:'archive',method:null,paidAt:null,orderId:null,paymentSource:null,items:[{label:'CKS',actual:5,unit:'kg',amount:null,price:null}]};
 assert.equal(validateCustomerNoteDetail(archive,'pul',key,archive.receiptKey).items[0].amount,null);
 assert.throws(()=>validateCustomerNoteDetail({...archive,items:[{...archive.items[0],amount:10000}]},'pul',key,archive.receiptKey));
});
