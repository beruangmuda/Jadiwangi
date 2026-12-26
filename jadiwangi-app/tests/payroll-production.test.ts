import test from 'node:test';
import assert from 'node:assert/strict';
import {applyProductionToPayroll,defaultPayrollInput} from '../src/payroll.ts';
test('pull replaces only enabled real work quantities and preserves manual salary inputs',()=>{
 const input={...defaultPayrollInput,baseSalary:500000,cashAdvance:20000,lateDeduction:5000,washingKg:99,ironingKg:77,washingPieces:11};
 const w={washingKg:9,ironingKg:5,washingPieces:2};
 assert.deepEqual(applyProductionToPayroll(input,['washingKg','ironingKg','washingPieces'],w),{...input,...w});
 assert.deepEqual(applyProductionToPayroll(input,['ironingKg'],w),{...input,ironingKg:5});
 assert.throws(()=>applyProductionToPayroll(input,['washingKg'],{...w,washingKg:-1}));
});
