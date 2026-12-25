import test from 'node:test';import assert from 'node:assert/strict';
import {emptyBook,outlets,addFund,addExpense,pettySummary,fundBalance,expiry,purgePreview,type Book,type Expense} from '../src/domain.ts';
const outletId=outlets[0].id,other=outlets[1].id,at='2026-12-25T02:00:00Z';
const evidence={uri:'receipt.jpg',capturedAt:at,expiresAt:expiry(at),verified:true};
const expense=(id:string,note:string,amount:number,createdAt:string):Expense=>({id,outletId,category:'Petty Cash',note,amount,createdAt,date:'2026-12-25',evidence,status:'SUBMITTED'});
test('Petty Cash starts at zero; explicit Owner allocation and free-text expenses appear in one history',()=>{
 assert.equal(fundBalance(emptyBook,outletId),0);
 const grant={id:'owner-cash',outletId,amount:200000,source:'external' as const,at};
 let book=addFund(emptyBook,grant);book=addFund(book,grant);
 assert.equal(book.funds.length,1);assert.equal(fundBalance(book,outletId),200000);
 for(const e of [expense('a','Beli galon',20000,'2026-12-25T03:00:00Z'),expense('b','Beli gas',25000,'2026-12-25T05:00:00Z'),expense('c','Iuran kebersihan',15000,'2026-12-25T08:00:00Z')])book=addExpense(book,e,e.createdAt);
 const s=pettySummary(book,outletId);assert.equal(s.received,200000);assert.equal(s.spent,60000);assert.equal(s.balance,140000);assert.deepEqual(s.entries.map(e=>e.id),['c','b','a','owner-cash']);assert.equal(pettySummary(book,other).balance,0);
 assert.equal(addExpense(book,book.expenses[0],at),book);
 assert.equal(book.expenses.every(e=>e.category==='Petty Cash'&&e.vendor===undefined),true);
});
test('photo, nonempty usage and sufficient cash required; no automatic credit or duplicate charges',()=>{
 const book=addFund(emptyBook,{id:'f',outletId,amount:200000,source:'external',at});
 const e=expense('a','Beli galon',20000,'2026-12-25T03:00:00Z');
 assert.throws(()=>addExpense(book,{...e,note:' '},at));assert.throws(()=>addExpense(book,{...e,amount:200001},at));assert.throws(()=>addExpense(book,{...e,outletId:other},at));
 assert.throws(()=>addExpense(book,{...e,evidence:{...evidence,verified:false}},at));assert.throws(()=>addExpense(book,{...e,evidence:{...evidence,uri:''}},at));assert.throws(()=>addExpense(book,e,expiry(at)));
 const after=addExpense(book,e,at);const cleared=purgePreview(after,expiry(at)).book;assert.equal(cleared.expenses[0].evidence.uri,'');assert.equal(fundBalance(cleared,outletId),180000);
});
