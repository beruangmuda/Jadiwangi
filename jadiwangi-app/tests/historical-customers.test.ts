import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historicalCustomerRange,validateHistoricalCustomers} from '../src/historicalCustomers.ts';
const zero={month:'2021-03',rows:0,transactions:0,nominal:0,recordedTurnover:null,difference:null};
const actual={month:'2021-04',rows:2,transactions:3,nominal:95000,recordedTurnover:100000,difference:-5000};
const base={outletId:'test-outlet',start:'2021-01',end:'2021-12',source:'legacy_monthly_customer_aggregate',identityBasis:'reported_name',reportedMonths:2,rowCount:2,transactionCount:3,nominalTotal:95000,distinctReportedNames:1,repeatReportedNames:0,months:[zero,actual],topNames:[{name:'Contoh A',transactions:3,nominal:95000,activeMonths:1,ambiguousSameMonth:true,phone:'not-needed'}]};
test('legacy summary preserves reported empty month, nonreported dates remain missing, scopes, nominal and reported-name warnings',()=>{
 const r=validateHistoricalCustomers(base,'test-outlet',base.start,base.end);
 assert.equal(r.months[0].nominal,0);assert.equal(r.months.length,2);assert.equal(r.months[1].difference,-5000);
 assert.equal(r.topNames[0].ambiguousSameMonth,true);assert.ok(!JSON.stringify(r).includes('not-needed'));
 assert.equal(r.identityBasis,'reported_name');
});
test('zero coverage is missing, not a reported zero month',()=>{
 const no={...base,reportedMonths:0,rowCount:0,transactionCount:0,nominalTotal:0,distinctReportedNames:0,repeatReportedNames:0,months:[],topNames:[]};
 assert.equal(validateHistoricalCustomers(no,'test-outlet',base.start,base.end).reportedMonths,0);
 assert.throws(()=>validateHistoricalCustomers({...no,reportedMonths:1},'test-outlet',base.start,base.end));
});
test('payload rejects bad counts, source identity, scope, leaked malformed rows and out-of-range months',()=>{
 for(const invalid of [{...base,nominalTotal:1},{...base,source:'pos'},{...base,months:[zero,{...actual,month:'2020-12'}]},{...base,repeatReportedNames:2},{...base,topNames:[{...base.topNames[0],activeMonths:3}]}])assert.throws(()=>validateHistoricalCustomers(invalid,'test-outlet',base.start,base.end));
 assert.throws(()=>validateHistoricalCustomers(base,'other',base.start,base.end));
});
test('monthly selection and historical/full year or current YTD',()=>{
 assert.deepEqual(historicalCustomerRange('2021-04',2021,'2026-07','month'),{start:'2021-04',end:'2021-04'});
 assert.deepEqual(historicalCustomerRange('2021-04',2021,'2026-07','year'),{start:'2021-01',end:'2021-12'});
 assert.deepEqual(historicalCustomerRange('2026-04',2026,'2026-07','year'),{start:'2026-01',end:'2026-07'});
});
