import test from 'node:test';
import assert from 'node:assert/strict';
import {applyPayrollActivity,validatePayrollActivity,validatePayrollActivityDetail,type PayrollActivity} from '../src/payrollActivity.ts';
import {calculatePayroll,defaultPayrollInput,defaultPayrollRates} from '../src/payroll.ts';
const a:PayrollActivity={outletId:'pul',employeeKey:'staff-example',month:'2027-01',linked:true,recordedDays:3,morningDays:2,deliveryTrips:3,lateCount:1,deliveryNotes:2,unassignedTrips:1,checkedAt:'2027-01-01T00:00:00Z'};
test('actual trip and morning late count prefill, while monetary deduction and production stay untouched',()=>{
 const input={...defaultPayrollInput,deliveryTrips:17,lateDeduction:125000,washingKg:876.5};const p=applyPayrollActivity(input,a,true);
 assert.equal(p.deliveryTrips,3);assert.equal(p.lateCount,1);assert.equal(p.lateDeduction,125000);assert.equal(p.washingKg,876.5);assert.equal(calculatePayroll(p,defaultPayrollRates).totals?.delivery,15000);
});
test('manual values typed while data loads remain; absent data never replaces old or manual figures',()=>{
 const input={...defaultPayrollInput,deliveryTrips:17,lateCount:4};
 assert.deepEqual(applyPayrollActivity(input,a,true,new Set(['deliveryTrips','lateCount'])),input);
 assert.deepEqual(applyPayrollActivity(input,{...a,deliveryTrips:null,lateCount:null},true),input);
 assert.equal(applyPayrollActivity(input,a,false).deliveryTrips,17);
 assert.deepEqual(applyPayrollActivity(input,{...a,linked:false},true),input);
});
test('validates selection, late count, official trip totals and editable whole number',()=>{
 assert.deepEqual(validatePayrollActivity(a,'pul','staff-example','2027-01'),a);
 assert.throws(()=>validatePayrollActivity({...a,lateCount:3},'pul','staff-example','2027-01'));
 assert.throws(()=>validatePayrollActivity({...a,deliveryTrips:5},'pul','staff-example','2027-01'));
 assert.throws(()=>validatePayrollActivity(a,'different','staff-example','2027-01'));
 assert.equal(calculatePayroll({...defaultPayrollInput,lateCount:1.5},defaultPayrollRates).totals,null);
 assert.ok(calculatePayroll({...defaultPayrollInput,lateCount:'',lateDeduction:0},defaultPayrollRates).totals);
});

test('detail pages verify payroll scope, employee label, trip count and attendance status',()=>{const t={outletId:'pul',employeeKey:'staff-example',month:'2027-01',kind:'trips',offset:0,count:1,totalTrips:2,rows:[{id:'x',day:'2027-01-01',number:'JWPUL/20270101/999',mode:'roundtrip',trips:2,employee:'Kasir A'}]};assert.equal(validatePayrollActivityDetail(t,'pul','staff-example','2027-01','trips',0).count,1);assert.throws(()=>validatePayrollActivityDetail({...t,rows:[{...t.rows[0],trips:1}]},'pul','staff-example','2027-01','trips',0));const r={...t,kind:'attendance',count:2,lateCount:1,rows:[{id:'a',day:'2027-01-01',slot:1,startedAt:'2027-01-01T00:15:01Z',employee:'Kasir A',state:'late'},{id:'b',day:'2027-01-01',slot:2,startedAt:'2027-01-01T07:20:00Z',employee:'Kasir A',state:'shift2'}]};assert.equal(validatePayrollActivityDetail(r,'pul','staff-example','2027-01','attendance',0).count,2);assert.throws(()=>validatePayrollActivityDetail({...r,rows:[r.rows[0],{...r.rows[1],state:'late'}]},'pul','staff-example','2027-01','attendance',0));assert.throws(()=>validatePayrollActivityDetail(r,'other','staff-example','2027-01','attendance',0));});
