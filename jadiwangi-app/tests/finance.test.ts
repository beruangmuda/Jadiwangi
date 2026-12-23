import {test} from 'node:test';import assert from 'node:assert/strict';
import {jakartaDate,parseAmount,exampleLedger,totalLedger} from '../src/finance.ts';
import {calculatePayroll,defaultPayrollInput,defaultPayrollRates} from '../src/payroll.ts';
test('WIB midnight and currency validation',()=>{assert.equal(jakartaDate(new Date('2026-12-23T17:01:00Z')),'2026-12-24');assert.equal(parseAmount('120.000'),120000);for(const x of ['0','-1','1,5','Rp5000','1.00',''])assert.equal(parseAmount(x),null);});
test('ledger aggregates income, expense, net and empty state',()=>{assert.deepEqual(totalLedger(exampleLedger()),{income:395000,expense:45000,net:350000});assert.deepEqual(totalLedger([]),{income:0,expense:0,net:0});});
test('existing payroll accuracy preserved',()=>{const r=calculatePayroll({...defaultPayrollInput,washingKg:'316,65'},defaultPayrollRates);assert.equal(r.totals?.net,94995);assert.equal(calculatePayroll({...defaultPayrollInput,mealDays:-1}).totals,null);});
