import {test} from 'node:test';import assert from 'node:assert/strict';
import {jakartaDate,parseAmount,exampleLedger,totalLedger} from '../src/finance.ts';
import {calculatePayroll,defaultPayrollInput,defaultPayrollRates} from '../src/payroll.ts';
test('WIB midnight and currency validation',()=>{assert.equal(jakartaDate(new Date('2026-12-23T17:01:00Z')),'2026-12-24');assert.equal(parseAmount('120.000'),120000);for(const x of ['0','-1','1,5','Rp5000','1.00',''])assert.equal(parseAmount(x),null);});
test('ledger aggregates income, expense, net and empty state',()=>{assert.deepEqual(totalLedger(exampleLedger()),{income:395000,expense:45000,net:350000});assert.deepEqual(totalLedger([]),{income:0,expense:0,net:0});});
test('existing payroll accuracy preserved',()=>{const r=calculatePayroll({...defaultPayrollInput,washingKg:'316,65'},defaultPayrollRates);assert.equal(r.totals?.net,94995);assert.equal(calculatePayroll({...defaultPayrollInput,mealDays:-1}).totals,null);});
test('payroll deducts cash advance and late attendance independently',()=>{
  const r=calculatePayroll({...defaultPayrollInput,baseSalary:1000000,cashAdvance:'200.000',lateDeduction:'50.000'});
  assert.equal(r.totals?.gross,1000000);
  assert.equal(r.totals?.cashAdvance,200000);
  assert.equal(r.totals?.lateDeduction,50000);
  assert.equal(r.totals?.net,750000);
});
test('older payroll inputs default missing late deduction to zero; invalid amounts fail',()=>{
  const {lateDeduction,...oldInput}=defaultPayrollInput;
  const old=calculatePayroll({...oldInput,baseSalary:100000,cashAdvance:20000} as typeof defaultPayrollInput);
  assert.equal(old.totals?.net,80000);
  assert.equal(old.totals?.lateDeduction,0);
  for(const v of [-100,'abc','']) assert.equal(calculatePayroll({...defaultPayrollInput,lateDeduction:v}).totals,null);
  assert.equal(calculatePayroll({...defaultPayrollInput,baseSalary:10000,cashAdvance:5000,lateDeduction:10000}).totals?.net,-5000);
});
test('cuci kiloan and cuci satuan are separate earnings, both included in gross and net',()=>{
 const r=calculatePayroll({...defaultPayrollInput,washingKg:'31,5',washingPieces:7,baseSalary:100000,cashAdvance:1000,lateDeduction:500},{...defaultPayrollRates,washingPerKg:300,washingPerPiece:2000});
 assert.equal(r.totals?.washing,9450);
 assert.equal(r.totals?.washingPiecesPay,14000);
 assert.equal(r.totals?.gross,123450);
 assert.equal(r.totals?.net,121950);
});
test('old wash profile/slip with no piece count or rate keeps exact amount; default piece tariff is zero',()=>{
 const {washingPieces,...legacyInput}=defaultPayrollInput,{washingPerPiece,...legacyRates}=defaultPayrollRates;
 const result=calculatePayroll({...legacyInput,washingKg:'316,65'},legacyRates);
 assert.equal(result.totals?.net,94995);
 assert.equal(result.totals?.washingPiecesPay,0);
 assert.equal(calculatePayroll({...defaultPayrollInput,washingPieces:12}).totals?.washingPiecesPay,0);
 for(const count of [-1,'1,5','abc'])assert.equal(calculatePayroll({...defaultPayrollInput,washingPieces:count}).totals,null);
});
