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

import {ledgerChanges,validateLedgerChanges,replaceLedgerRow} from '../src/ledgerManagement.ts';
test('transaction revisions reject invalid dates and amounts, keep identity',()=>{
 const row=exampleLedger()[0],draft=ledgerChanges(row);
 assert.equal('client_id' in draft,false);
 assert.equal(validateLedgerChanges({...draft,amount:50000},row.business_date).amount,50000);
 for(const input of [{...draft,amount:0},{...draft,business_date:'2026-02-30'},{...draft,business_date:'9999-01-01'},{...draft,category:' '},{...draft,note:'a'.repeat(501)}])assert.throws(()=>validateLedgerChanges(input,row.business_date));
});
test('revision and deletion update today ledger without duplicates or backdated entries',()=>{
 const rows=exampleLedger(),original=rows[0],corrected={...original,amount:50000};
 const changed=replaceLedgerRow(rows,original.id,corrected,original.business_date);
 assert.equal(changed.length,rows.length);assert.equal(changed.find(r=>r.id===original.id)?.amount,50000);
 assert.equal(totalLedger(changed).income,totalLedger(rows).income-original.amount+50000);
 const backdate=replaceLedgerRow(rows,original.id,{...corrected,business_date:'2020-01-01'},original.business_date);
 assert.equal(backdate.length,rows.length-1);assert.equal(backdate.some(r=>r.id===original.id),false);
 assert.equal(replaceLedgerRow(rows,original.id,null).length,rows.length-1);
});

test('only approved categories can be saved on new or revised expenses',()=>{
 const draft=ledgerChanges(exampleLedger()[2]);
 assert.equal(validateLedgerChanges(draft,draft.business_date).category,'Detergen');
 for(const category of ['Listrik','Listrik & air','Operasional','Lainnya','Bahan laundry'])assert.throws(()=>validateLedgerChanges({...draft,category},draft.business_date));
 for(const category of ['Listrik PLN','Petty Cash','Air PAM','Kertas Print'])assert.equal(validateLedgerChanges({...draft,category},draft.business_date).category,category);
});
