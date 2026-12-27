import test from 'node:test';
import assert from 'node:assert/strict';
import {homePeriod,homeExpenses,HOME_PERIOD_OPTIONS,loadOutstandingNotes} from '../src/homePeriod.ts';
import type {PosPeriod} from '../src/posPeriod.ts';
import type {PosTransaction} from '../src/liveReports.ts';
import type {LedgerEntry} from '../src/finance.ts';

test('home period uses exactly three options and inclusive WIB through today',()=>{
 assert.deepEqual(HOME_PERIOD_OPTIONS.map(x=>x.label),['Hari ini','Bulan ini','Rentang waktu']);
 const day='2026-12-27';
 assert.deepEqual([homePeriod(day,{mode:'today'}).start,homePeriod(day,{mode:'today'}).endExclusive],['2026-12-27','2026-12-28']);
 assert.deepEqual([homePeriod(day,{mode:'month'}).start,homePeriod(day,{mode:'month'}).endExclusive],['2026-12-01','2026-12-28']);
 const range=homePeriod('2027-01-01',{mode:'range',start:'2026-12-25',end:'2026-12-31'});
 assert.equal(range.start,'2026-12-25');assert.equal(range.endExclusive,'2027-01-01');
 assert.equal(homePeriod('2027-01-01',{mode:'month'}).start,'2027-01-01');
});
test('historical expense filtering includes start/end and excludes income and outside days',()=>{
 const make=(id:string,date:string,kind:'income'|'expense'):LedgerEntry=>({id,client_id:id,business_date:date,kind,category:'Petty Cash',amount:1000,method:'other',note:''});
 const rows=[make('old','2026-11-30','expense'),make('first','2026-12-01','expense'),make('last','2026-12-27','expense'),make('other','2026-12-28','expense'),make('income','2026-12-25','income')];
 assert.deepEqual(homeExpenses(rows,'2026-12-01','2026-12-27').map(x=>x.id),['last','first']);
});
function note(id:string,total:number,payment='PAID'):PosTransaction{return {id,number:'JW/'+id,customer:'Contoh',createdAt:'2026-12-27T00:00:00Z',paidAt:payment==='PAID'?'2026-12-27T01:00:00Z':null,status:'ACTIVE',payment,total,method:payment==='PAID'?'qris':null,items:[]}}
function page(offset:number,notes:PosTransaction[],count:number,outstanding:number):PosPeriod{
 return {outletId:'outlet',start:'2026-12-01',end:'2026-12-27',checkedAt:'2026-12-27T00:00:00Z',offset,financial:{turnover:300000,received:120000,outstanding,cash:0,qris:120000,pettySpent:3000,payments:3},counts:{orders:count,kg:0,pcs:0,meters:0},transactions:notes};
}
test('unpaid notes are read from every order page, including pending payments and never prior paid evidence',async()=>{
 const first=page(0,Array.from({length:25},(_,i)=>note(String(i),10000)),27,60000);
 const second=page(25,[note('25',50000,'UNPAID'),note('26',10000,'PENDING')],27,60000);
 const offsets:number[]=[];
 const out=await loadOutstandingNotes(async offset=>{offsets.push(offset);return second},first);
 assert.deepEqual(offsets,[25]);assert.equal(out.amount,60000);assert.deepEqual(out.notes.map(x=>x.id),['25','26']);
});
test('an entirely paid period is a verified empty list, not inferred from income',async()=>{
 const out=await loadOutstandingNotes(async()=>page(0,[note('paid',25000)],1,0));
 assert.deepEqual(out,{notes:[],amount:0});
});
test('reject incomplete, changed, duplicate, cancelled or cross-outlet pages and mismatched totals',async()=>{
 const first=page(0,[note('1',10000,'UNPAID')],2,10000);
 const mismatches=[page(1,[],2,10000),page(1,[note('2',10000)],3,10000),page(1,[note('1',10000)],2,10000),{...page(1,[note('2',10000)],2,10000),outletId:'other'},page(1,[{...note('2',0),status:'CANCELLED'}],2,10000)];
 for(const bad of mismatches)await assert.rejects(()=>loadOutstandingNotes(async()=>bad,first));
 await assert.rejects(()=>loadOutstandingNotes(async()=>page(0,[note('1',5000,'UNPAID')],1,10000)));
});
test('cancelling a request prevents reading additional pages',async()=>{
 let called=0;await assert.rejects(()=>loadOutstandingNotes(async()=>{called++;return page(1,[],2,10000)},page(0,[note('1',10000,'PENDING')],2,10000),()=>false));assert.equal(called,0);
});
