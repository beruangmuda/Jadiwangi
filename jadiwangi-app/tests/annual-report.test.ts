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

test('historic snapshots keep distinct omzet and cash received, direct expenses, annual target, and avoid adding detailed records',()=>{
 const facts=[m('2026-01',1000,999),m('2026-02',null,null,false),m('2026-03',1500,300)];
 const summary=[{month:'2026-01',turnover:1000,received:900,expenses:400,annualRent:1000,source:'pdf' as const}];
 const ledger=[row('a','2026-01','expense','Detergen',555),row('b','2026-02','expense','Listrik PLN',100),row('c','2026-03','expense','Detergen',100)];
 const a=annualBusinessSummary(2026,facts,[],ledger,'2026-03',summary);
 assert.equal(a.revenue,2500);assert.equal(a.received,2400);assert.equal(a.expenses,800);assert.equal(a.net,1600);assert.equal(a.afterRent,600);assert.equal(a.historicalMonths,1);assert.equal(a.includedMonths,2);assert.equal(a.pendingMonths,1);
});
test('historical-only year and missing months are correctly reported, no false zeros',()=>{
 const data=[{month:'2025-05',turnover:2000,received:1800,expenses:700,annualRent:1000,source:'pdf' as const}];
 const a=annualBusinessSummary(2025,Array.from({length:12},(_,i)=>m('2025-'+String(i+1).padStart(2,'0'),null,null,false)),[],[],'2026-12',data);
 assert.equal(a.net,1100);assert.equal(a.afterRent,100);assert.equal(a.includedMonths,1);assert.equal(a.periodMonths,12);assert.equal(a.monthsPayrollComplete,0);
});

test('2027 annual records salary by payment month only; slips not added to cash expenses',()=>{const months=[m('2027-01',5000000,1000000),m('2027-02',4000000,2000000)];const ledger=[row('a','2027-01','expense','Gaji',800000),row('b','2027-02','expense','Detergen',200000)];const r=annualBusinessSummary(2027,months,[],ledger,'2027-02');assert.equal(r.expenses,1000000);assert.equal(r.net,8000000);});
