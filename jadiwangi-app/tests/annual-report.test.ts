import {test} from 'node:test';
import assert from 'node:assert/strict';
import {annualBusinessSummary} from '../src/annualReport.ts';
import type {LedgerEntry} from '../src/finance.ts';
import type {MonthlyReport} from '../src/ReportScreen.tsx';
const m=(month:string,revenue:number|null,payrollNet:number|null,payrollComplete=true):MonthlyReport=>({month,revenue,payrollNet,payrollComplete,employeeNet:null});
const row=(id:string,month:string,kind:LedgerEntry['kind'],category:string,amount:number):LedgerEntry=>({id,client_id:id,business_date:month+'-01',kind,category,amount,method:'other',note:''});
test('annual highlight reconciles manual and ledger omzet, salary and canonical expense, without double counting kasbon or rent saving',()=>{
 const months=[m('2026-01',10000000,2000000),m('2026-02',null,1000000),m('2026-03',null,null,false)];
 const ledger=[row('1','2026-01','income','Laundry kiloan',6000000),row('2','2026-02','income','Laundry kiloan',5000000),row('3','2026-01','expense','Detergen',1000000),row('4','2026-02','expense','Listrik PLN',300000),row('5','2026-02','expense','Kasbon',200000),row('6','2026-02','expense','Tabungan sewa ruko',400000),row('7','2025-12','expense','Listrik PLN',10000000)];
 const settings=[{month:'2025-12',revenue:null,payrollComplete:false,annualRent:12000000},{month:'2026-02',revenue:null,payrollComplete:true,annualRent:10000000}];
 const r=annualBusinessSummary(2026,months,settings,[...ledger,ledger[3]],'2026-02');
 assert.equal(r.revenue,15000000);assert.equal(r.expenses,4300000);assert.equal(r.net,10700000);assert.equal(r.annualRent,10000000);assert.equal(r.afterRent,700000);assert.equal(r.monthsWithData,2);
});
test('annual full target deducted once, past target used and zero/negative result stays exact',()=>{
 const facts=[m('2026-01',1000,200)],rent=[{month:'2025-12',revenue:null,payrollComplete:true,annualRent:900},{month:'2027-01',revenue:null,payrollComplete:true,annualRent:100}];
 const a=annualBusinessSummary(2026,facts,rent,[],'2026-12');assert.equal(a.afterRent,-100);
 const b=annualBusinessSummary(2026,facts,[{...rent[0],annualRent:800}],[],'2026-12');assert.equal(b.afterRent,0);
 const c=annualBusinessSummary(2026,facts,[],[],'2026-12');assert.equal(c.afterRent,null);assert.equal(c.net,800);
});
test('missing data remains null, no guessed net income or unavailable rent',()=>{
 const rows=[row('a','2026-01','expense','Dettol',300)];
 const r=annualBusinessSummary(2026,[m('2026-01',null,null,false)],[],rows,'2026-01');
 assert.equal(r.revenue,null);assert.equal(r.expenses,300);assert.equal(r.net,null);assert.equal(r.afterRent,null);
 const p=annualBusinessSummary(2026,[m('2026-01',1000,100,false)],[],rows,'2026-01');
 assert.equal(p.expenses,400);assert.equal(p.net,null);assert.equal(p.missingPayroll,1);
 const empty=annualBusinessSummary(2026,[m('2026-01',null,null,false)],[],[],'2026-01');assert.equal(empty.expenses,null);assert.equal(empty.revenue,null);
});
