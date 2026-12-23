import {test} from 'node:test';import assert from 'node:assert/strict';
import {calcBusinessReport,classifyCost} from '../src/businessReport.ts';
import type {LedgerEntry} from '../src/finance.ts';
const txn=(id:string,category:string,amount:number,note='',kind:LedgerEntry['kind']='expense',date='2026-12-15'):LedgerEntry=>({id,client_id:id,business_date:date,category,amount,kind,note,method:'cash'});
test('operating result, cost proportions, payroll, and allocated reserve no double count',()=>{
 const rows=[txn('1','Bahan laundry',600000),txn('2','Listrik & air',200000,'PLN'),txn('3','Air PAM',100000),txn('4','WiFi',100000),txn('5','Petty cash',100000),txn('6','Tabungan sewa ruko',1000000),txn('7','Pembayaran gaji/kasbon',200000),txn('8','Laundry kiloan',500000,'','income'),txn('past','Bahan laundry',999,'','expense','2026-11-15')];
 const r=calcBusinessReport({month:'2026-12',rows:[...rows,rows[0]],revenue:10000000,payrollCost:2000000,payrollNet:1800000,payrollComplete:true,settings:{annualRent:24000000,laundryKg:1000,productionLaborPct:80,productionUtilityPct:90}});
 assert.equal(r.turnover,10000000);assert.equal(r.afterPayroll,8000000);assert.equal(r.expenses,1100000);assert.equal(r.operating,6900000);
 assert.equal(r.reserve,2000000);assert.equal(r.available,4900000);assert.equal(r.salaryTransactions,200000);
 assert.equal(r.cogs,2470000);assert.equal(r.cogsPerKg,2470);assert.equal(r.pct(r.payrollCost),20);
});
test('manual omzet is not added to ledger, missing revenue and gaji not fabricated',()=>{
 const args={month:'2026-12',rows:[txn('a','Laundry kiloan',500000,'','income')],revenue:null,payrollCost:null,payrollNet:null,payrollComplete:false,settings:{}};
 const r=calcBusinessReport(args);assert.equal(r.turnover,500000);assert.equal(r.operating,null);assert.equal(r.cogs,null);assert.equal(r.cogsPerKg,null);
 assert.equal(calcBusinessReport({...args,rows:[]}).turnover,null);assert.equal(calcBusinessReport({...args,revenue:0}).turnover,0);
});
test('classification handles legacy combined utility and avoids duplicating reserve',()=>{
 assert.equal(classifyCost(txn('a','Listrik & air',3,'PDAM')),'Air PAM');
 assert.equal(classifyCost(txn('b','Listrik & air',3,'PLN dan PDAM')),'Listrik & air (gabungan)');
 assert.equal(classifyCost(txn('c','Operasional',3,'saving untuk sewa ruko')),'Tabungan sewa ruko');
 assert.equal(classifyCost(txn('d','Operasional',3,'bayar wifi')),'WiFi');
});
