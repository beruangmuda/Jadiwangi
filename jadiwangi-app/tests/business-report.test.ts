import {test} from 'node:test';import assert from 'node:assert/strict';
import {calcBusinessReport,classifyCost,volumeFromPayroll} from '../src/businessReport.ts';
import type {LedgerEntry} from '../src/finance.ts';
import {parsePayrollNumber} from '../src/payroll.ts';
const txn=(id:string,category:string,amount:number,note='',kind:LedgerEntry['kind']='expense',date='2026-12-15'):LedgerEntry=>({id,client_id:id,business_date:date,category,amount,kind,note,method:'cash'});
test('operating result, cost proportions, payroll, and allocated reserve no double count',()=>{
 const rows=[txn('1','Bahan laundry',600000),txn('2','Listrik & air',200000,'PLN'),txn('3','Air PAM',100000),txn('4','WiFi',100000),txn('5','Petty cash',100000),txn('6','Tabungan sewa ruko',1000000),txn('7','Pembayaran gaji/kasbon',200000),txn('8','Laundry kiloan',500000,'','income'),txn('past','Bahan laundry',999,'','expense','2026-11-15')];
 const r=calcBusinessReport({month:'2026-12',rows:[...rows,rows[0]],revenue:10000000,payrollNet:1800000,payrollComplete:true,settings:{annualRent:24000000,productionLaborPct:80,productionUtilityPct:90},laundryVolumeKg:1000});
 assert.equal(r.turnover,10000000);assert.equal(r.afterPayroll,8200000);assert.equal(r.expenses,1100000);assert.equal(r.operating,7100000);
 assert.equal(r.reserve,2000000);assert.equal(r.available,5100000);assert.equal(r.salaryTransactions,200000);
 assert.equal(r.cogs,2700000);assert.equal(r.cogsPerKg,2700);assert.equal(r.pct(r.payrollNet),18);
});
test('manual omzet is not added to ledger, missing revenue and gaji not fabricated',()=>{
 const args={month:'2026-12',rows:[txn('a','Laundry kiloan',500000,'','income')],revenue:null,payrollNet:null,payrollComplete:false,settings:{}};
 const r=calcBusinessReport(args);assert.equal(r.turnover,500000);assert.equal(r.operating,null);assert.equal(r.cogs,null);assert.equal(r.cogsPerKg,null);
 assert.equal(calcBusinessReport({...args,rows:[]}).turnover,null);assert.equal(calcBusinessReport({...args,revenue:0}).turnover,0);
});
test('classification handles legacy combined utility and avoids duplicating reserve',()=>{
 assert.equal(classifyCost(txn('a','Listrik & air',3,'PDAM')),'Air PAM');
 assert.equal(classifyCost(txn('b','Listrik & air',3,'PLN dan PDAM')),'Listrik & air (gabungan)');
 assert.equal(classifyCost(txn('c','Operasional',3,'saving untuk sewa ruko')),'Tabungan sewa ruko');
 assert.equal(classifyCost(txn('d','Operasional',3,'bayar wifi')),'WiFi');
});

test('volume from saved monthly slips sums each employee and chooses larger total, never adds wash and iron',()=>{
 const parse=(n:unknown)=>typeof n==='number'&&n>=0?n:null;
 const row=(id:string,employee:string,month:string,washingKg:number,ironingKg:number,washingPieces=0)=>({id,employee,month,input:{washingKg,ironingKg,washingPieces}} as any);
 const b={payroll:[row('1','A','2026-12',600,900,8),row('2','B','2026-12',500,300,12),row('3','B','2026-11',2000,4000)],archives:[]};
 const volume=volumeFromPayroll(b,'2026-12',parse);
 assert.deepEqual(volume,{washingKg:1100,ironingKg:1200,washingPieces:20,selectedKg:1200,source:'ironing',recorded:2,missing:0,missingPieces:0});
 const second=volumeFromPayroll({...b,payroll:[row('1','A','2026-12',2100,900)]},'2026-12',parse);
 assert.equal(second.selectedKg,2100);assert.equal(second.source,'washing');
 assert.equal(volumeFromPayroll(b,'2025-12',parse).selectedKg,null);
 const old=volumeFromPayroll({payroll:[{id:'legacy',employee:'Old',month:'2026-12'} as any],archives:[]},'2026-12',parse);
 assert.equal(old.missing,1);assert.equal(old.selectedKg,null);
});
test('only actual materials purchases from selected month count and show purchase details',()=>{
 const rows=[txn('a','Bahan laundry',50000,'Detergent'),txn('b','Operasional',10000,'beli deterjen'),txn('c','Bahan laundry',50000,'Retur','income'),txn('d','Bahan laundry',25000,'','expense','2026-11-15')];
 const r=calcBusinessReport({month:'2026-12',rows,revenue:100000,payrollNet:0,payrollComplete:true,settings:{},laundryVolumeKg:100});
 assert.equal(r.costs['Bahan laundry'],60000);assert.equal(r.materialPurchases.length,2);assert.equal(r.cogsPerKg,600);
});

test('linked kg parses actual Indonesian payroll inputs and compares sums',()=>{
 const a={id:'a',employee:'A',month:'2026-12',input:{washingKg:'1.000,5',ironingKg:'700,25',washingPieces:'20'}} as any;
 const b={id:'b',employee:'B',month:'2026-12',input:{washingKg:'90,5',ironingKg:'600,75',washingPieces:5}} as any;
 const v=volumeFromPayroll({payroll:[a,b],archives:[]},'2026-12',parsePayrollNumber);
 assert.equal(v.washingKg,1091);assert.equal(v.ironingKg,1301);assert.equal(v.selectedKg,1301);assert.equal(v.washingPieces,25);
});

test('COGS takes 100% net payroll and recorded utilities, ignoring legacy allocation settings',()=>{
 const rows=[txn('1','Bahan laundry',500000),txn('2','Listrik',120000),txn('3','Air PAM',80000),txn('4','WiFi',100000)];
 const report=calcBusinessReport({month:'2026-12',rows,revenue:10000000,payrollNet:1800000,payrollComplete:true,settings:{productionLaborPct:50,productionUtilityPct:50},laundryVolumeKg:1000});
 assert.equal(report.productionLabor,1800000);assert.equal(report.productionUtility,200000);
 assert.equal(report.cogs,2500000);assert.equal(report.cogsPerKg,2500);
});

test('legacy payroll slip without piece quantity does not become an invented zero',()=>{
 const x={id:'legacy',employee:'A',month:'2026-12',input:{washingKg:100,ironingKg:120}} as any;
 const v=volumeFromPayroll({payroll:[x],archives:[]},'2026-12',parsePayrollNumber);
 assert.equal(v.selectedKg,120);assert.equal(v.washingPieces,null);assert.equal(v.missingPieces,1);
});

test('all five new material categories enter COGS; utilities and petty cash are correctly separated',()=>{
 const rows=['Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print','Air PAM','Listrik PLN','Wifi','Petty Cash','Kasbon'].map((c,i)=>txn(String(i),c,100));
 const r=calcBusinessReport({month:'2026-12',rows,revenue:10000,payrollNet:1000,payrollComplete:true,settings:{},laundryVolumeKg:100});
 assert.equal(r.materialCost,500);assert.equal(r.productionUtility,200);assert.equal(r.salaryTransactions,100);assert.equal(r.cogs,1700);assert.equal(r.expenseBreakdown.length,9);assert.equal(r.expenseBreakdown.reduce((sum,g)=>sum+g.amount,0),r.expenses);
});

test('manual salary recording stays separate from calculated payroll and COGS',()=>{const r=calcBusinessReport({month:'2026-12',rows:[txn('g','Gaji',1000000),txn('k','Kasbon',100000),txn('d','Detergen',500000)],revenue:5000000,payrollNet:1000000,payrollComplete:true,settings:{},laundryVolumeKg:100});assert.equal(r.salaryRecorded,1000000);assert.equal(r.kasbonRecorded,100000);assert.equal(r.expenses,500000);assert.equal(r.operating,3500000);assert.equal(r.cogs,1500000);});

test('2027 cash financial summary uses paid salary; production COGS still uses slips',()=>{const r=calcBusinessReport({month:'2027-01',rows:[txn('g','Gaji',700000,'','expense','2027-01-02'),txn('d','Detergen',500000,'','expense','2027-01-02')],revenue:5000000,payrollNet:1000000,payrollComplete:true,settings:{},laundryVolumeKg:100});assert.equal(r.financialSalary,700000);assert.equal(r.operating,3800000);assert.equal(r.cogs,1500000);});

// Cross-year regression: a completed December slip and January cash payment have separate dates.
import {startExpense,applyExpense,nextQuestion,toExpenseDraft} from '../src/voiceExpense.ts';
import {annualBusinessSummary} from '../src/annualReport.ts';
test('December payroll paid on New Year WIB enters January cash only and never January COGS',()=>{
 const paid=1234560,today='2027-01-01';
 const state=applyExpense(startExpense(today),'hari ini bayar gaji pegawai Rp1.234.560 untuk Pulomas',today,'Pulomas');
 assert.equal(nextQuestion(state),'complete');
 const draft=toExpenseDraft(state,'year-boundary');
 assert.equal(draft.business_date,today);assert.equal(draft.category,'Gaji');assert.equal(draft.amount,paid);
 const cash:LedgerEntry={id:'year-boundary',...draft};
 const month=(month:string,payrollNet:number)=>({month,revenue:5000000,payrollNet,payrollComplete:true,employeeNet:null});
 const months=[month('2026-12',paid),month('2027-01',0)];
 const dec=(rows:LedgerEntry[])=>calcBusinessReport({month:'2026-12',rows,revenue:5000000,payrollNet:paid,payrollComplete:true,settings:{},laundryVolumeKg:100});
 const jan=(rows:LedgerEntry[])=>calcBusinessReport({month:'2027-01',rows,revenue:5000000,payrollNet:0,payrollComplete:true,settings:{},laundryVolumeKg:100});
 assert.equal(jan([]).financialSalary,0);assert.equal(jan([cash,cash]).financialSalary,paid);
 assert.equal(jan([cash]).cogs,0);assert.equal(dec([cash]).cogs,paid);
 assert.deepEqual(annualBusinessSummary(2026,months,[],[cash], '2027-01'),annualBusinessSummary(2026,months,[],[], '2027-01'));
 assert.equal(annualBusinessSummary(2027,months,[],[cash,cash], '2027-01').expenses,paid);
});
