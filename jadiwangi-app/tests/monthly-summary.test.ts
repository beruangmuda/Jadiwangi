import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseSummaryAmount,validateMonthlySummary} from '../src/monthlySummary.ts';
test('manual ringkasan accepts real zero and Indonesian-format whole rupiah only',()=>{
 for(const [text,expected] of [['0',0],['1.000',1000],['40000000',40000000],['',null],['-1',null],['1,5',null],['1.00',null]] as const) assert.equal(parseSummaryAmount(text),expected);
});
test('summary validation prevents future periods and invalid amounts',()=>{
 const base={month:'2026-09',turnover:100,received:90,expenses:80,annualRent:1000,source:'manual' as const};
 assert.deepEqual(validateMonthlySummary(base,'2026-12'),base);
 for(const row of [{...base,month:'2027-01'},{...base,month:'2026-13'},{...base,expenses:-1},{...base,turnover:1.2}])assert.throws(()=>validateMonthlySummary(row,'2026-12'));
});
