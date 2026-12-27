import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateArchiveSummary} from '../src/archiveSummary.ts';
const scope={outletId:'test-outlet',start:'2021-04-01',end:'2021-04-30'};
const base={...scope,coverage:{months:1,firstMonth:'2021-04',lastMonth:'2021-04'},totals:{orders:2,linkedOrders:1,unlinkedOrders:1,customers:1,net:15000,received:10000,outstanding:5000,kg:2,pcs:1,meters:0},customerStats:{repeatCustomers:0,oneTimeCustomers:1,lifetimeLoyalCustomers:1},topCustomers:[{phone:'6281000000123',name:'Contoh A',orders:1,net:10000,paid:10000,lastOrderAt:'2021-04-02T00:00:00Z'}],topProducts:[{label:'Cuci',unit:'kg',quantity:2,orders:1}],months:[{month:'2021-04',orders:2,net:15000,received:10000,outstanding:5000}]};
test('archive reports exact coverage and masks phone without changing financial facts',()=>{
 const r=validateArchiveSummary(base,scope.outletId,scope.start,scope.end);assert.equal(r.topCustomers[0].lastFour,'0123');assert.ok(!JSON.stringify(r).includes('6281000000123'));assert.equal(r.totals.net,15000);assert.equal(r.totals.unlinkedOrders,1);
});
test('invalid archive scope or aggregate rejected',()=>{
 assert.throws(()=>validateArchiveSummary(base,'other',scope.start,scope.end));
 assert.throws(()=>validateArchiveSummary({...base,totals:{...base.totals,orders:9}},scope.outletId,scope.start,scope.end));
 assert.throws(()=>validateArchiveSummary({...base,months:[]},scope.outletId,scope.start,scope.end));
});
test('missing coverage remains explicitly absent',()=>{
 const r=validateArchiveSummary({...base,coverage:{months:0,firstMonth:null,lastMonth:null},totals:Object.fromEntries(Object.keys(base.totals).map(k=>[k,0])),customerStats:{repeatCustomers:0,oneTimeCustomers:0,lifetimeLoyalCustomers:0},topCustomers:[],topProducts:[],months:[]},scope.outletId,scope.start,scope.end);
 assert.equal(r.coverage.months,0);
});
