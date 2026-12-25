import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBook,outlets,services,priceItem,nextOrder,cashPayment,closeDayPreview,closingState,dailyTotals,addFund,addExpense,expiry,localDay,millisecondsUntilWibMidnight,selectOrders,dashboardOrders} from '../src/domain.ts';
const at='2026-12-25T10:00:00Z',outlet=outlets[0];
const kilo=services.find(s=>s.id==='cks-reg')!,pcs=services.find(s=>s.unit==='pcs')!,meter=services.find(s=>s.unit==='m')!;
const make=(id:string,date=at,items=[priceItem(kilo,3)])=>nextOrder(emptyBook,outlet,'Test','081234567890',false,items,'',id,date);
test('daily closing counts each order once, actual kg/pcs and meter separately, payments on the received day',()=>{
 const today=make('today',at,[priceItem(kilo,3),priceItem(pcs,2),priceItem(meter,1.5)]);
 const old=cashPayment(make('old','2026-12-24T10:00:00Z'),52500,undefined,at);
 const excluded={...make('cancelled'),status:'CANCELLED' as const};
 const other={...make('other'),outletId:outlets[1].id};
 let b={...emptyBook,orders:[today,today,old,excluded,other]};
 b=addFund(b,{id:'fund',outletId:outlet.id,amount:200000,source:'external',at});
 b=addExpense(b,{id:'expense',outletId:outlet.id,category:'Petty Cash',amount:60000,note:'Gas',createdAt:at,date:'2026-12-25',evidence:{uri:'mock.jpg',capturedAt:at,expiresAt:expiry(at),verified:true},status:'SUBMITTED'},at);
 const totals=dailyTotals(b,outlet.id,at);
 assert.deepEqual([totals.transactions,totals.kg,totals.pcs,totals.meters,totals.pettyBalance],[1,3,2,1.5,140000]);
 assert.equal(totals.turnover,today.total);assert.equal(totals.income,52500);assert.equal(totals.pettySpent,60000);
 assert.throws(()=>cashPayment(old,52500,undefined,at));
});
test('closing is idempotent, per outlet/day; revision replaces snapshot instead of counting transactions twice',()=>{
 const original={...emptyBook,orders:[make('1')]};
 const first=closeDayPreview(original,outlet.id,at);
 assert.equal(closeDayPreview(first,outlet.id,at),first);
 assert.equal(closingState(first,outlet.id,at).unchanged,true);
 assert.equal(closingState(first,outlets[1].id,at).saved,undefined);
 const more={...first,orders:[...first.orders,make('2')]};
 assert.equal(closingState(more,outlet.id,at).unchanged,false);
 const second=closeDayPreview(more,outlet.id,at);
 assert.equal(second.closings!.length,1);assert.equal(second.closings![0].revision,2);assert.equal(second.closings![0].totals.transactions,2);
 assert.equal(closingState(second,outlet.id,'2026-12-25T17:01:00Z').saved,undefined);
 assert.equal(closeDayPreview(second,outlet.id,'2026-12-25T17:01:00Z').closings!.length,2);
});

test('WIB midnight starts a fresh daily record while keeping unpaid and unfinished orders visible',()=>{
 const before='2026-12-25T16:59:59.999Z',after='2026-12-25T17:00:00.000Z';
 const previous=make('previous',before,[priceItem(kilo,3)]);
 const priorPaid=cashPayment(make('paid',before),52500,undefined,before);
 let book={...emptyBook,orders:[previous,priorPaid]};
 book=addFund(book,{id:'fund',outletId:outlet.id,amount:200000,source:'external',at:before});
 book=addExpense(book,{id:'expense',outletId:outlet.id,category:'Petty Cash',amount:50000,note:'Gas',createdAt:before,date:'2026-12-25',evidence:{uri:'mock.jpg',capturedAt:before,expiresAt:expiry(before),verified:true},status:'SUBMITTED'},before);
 const closed=closeDayPreview(book,outlet.id,before);
 assert.equal(closingState(closed,outlet.id,before).saved?.totals.transactions,2);
 assert.equal(closingState(closed,outlet.id,after).saved,undefined);
 assert.deepEqual(dailyTotals(closed,outlet.id,after),{transactions:0,kg:0,pcs:0,meters:0,pettyBalance:150000,income:0,turnover:0,cash:0,qris:0,pettySpent:0});
 assert.equal(dashboardOrders(closed,outlet.id,after).today,0);
 assert.equal(selectOrders(closed,outlet.id,'ACTIVE',after).length,2);
 // Payment for a previous day's order is counted in the new day's receipts, not turnover.
 const later={...closed,orders:[cashPayment(previous,52500,undefined,after),priorPaid]};
 assert.equal(dailyTotals(later,outlet.id,after).income,52500);
 assert.equal(dailyTotals(later,outlet.id,after).turnover,0);
 const newlyClosed=closeDayPreview(later,outlet.id,after);
 assert.equal(newlyClosed.closings?.length,2);
 assert.equal(closingState(newlyClosed,outlet.id,before).saved?.totals.transactions,2);
 assert.equal(closingState(newlyClosed,outlet.id,after).saved?.totals.transactions,0);
});
test('midnight timer and date key use WIB despite device timezone/UTC rollover',()=>{
 assert.equal(localDay('2026-12-25T16:59:59.999Z'),'2026-12-25');
 assert.equal(localDay('2026-12-25T17:00:00.000Z'),'2026-12-26');
 assert.equal(localDay('2026-12-26T00:00:00+07:00'),'2026-12-26');
 assert.equal(millisecondsUntilWibMidnight('2026-12-25T16:59:59.999Z'),1);
 assert.equal(millisecondsUntilWibMidnight('2026-12-25T17:00:00.000Z'),86400000);
 assert.equal(millisecondsUntilWibMidnight('2026-12-31T16:59:00Z'),60000);
 assert.equal(localDay('2026-12-31T17:00:00Z'),'2027-01-01');
});
