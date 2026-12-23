import test from 'node:test';
import assert from 'node:assert/strict';
import {employeeSalaryTrend,employeeTrendOptions} from '../src/employeeSalaryTrend.ts';
import type {Book,PayrollRecord} from '../src/data';
const payroll=(month:string,employee:string,baseSalary:number,lateDeduction=0):PayrollRecord=>({month,employee,id:month+'-'+employee,position:'Produksi',baseSalary,allowance:100,meal:100,ironing:100,washing:100,delivery:100,cashAdvance:500,lateDeduction});
const book:Book={payroll:[payroll('2025-12','  Aji  Pratama ',1000),payroll('2026-01','aji pratama',1200,100),payroll('2026-03','Aji Pratama',800),payroll('2026-04','Aji Pratama',0),payroll('2026-05','Aji Pratama',500),payroll('2026-06','Aji Pratama',-100)],archives:[{id:'archive',month:'2026-01',employee:'AJI PRATAMA',position:'Produksi',gross:5000,net:5000,source:'archive'},{id:'archive-b',month:'2026-02',employee:'Budi',position:'Kasir',gross:500,net:450,source:'archive'}],months:[]};
test('monthly salary uses net after deductions, normalized identity, current slip over archive, and prior-year December',()=>{
 const rows=employeeSalaryTrend(book,2026,'AJI PRATAMA');
 assert.equal(rows.length,12);assert.deepEqual(rows[0],{month:'2026-01',net:1100,change:100,percent:10});
 assert.deepEqual(rows[1],{month:'2026-02',net:null,change:null,percent:null});
 assert.deepEqual(rows[2],{month:'2026-03',net:800,change:null,percent:null});
});
test('zero, negative and missing data remain distinct and zero baseline has no percentage',()=>{
 const rows=employeeSalaryTrend(book,2026,'aji pratama');
 assert.deepEqual(rows[3],{month:'2026-04',net:0,change:-800,percent:-100});
 assert.deepEqual(rows[4],{month:'2026-05',net:500,change:500,percent:null});
 assert.deepEqual(rows[5],{month:'2026-06',net:-100,change:-600,percent:-120});
 assert.equal(rows[6].change,null);
});
test('archived-only employees are selectable, names deduplicated, no false zero months',()=>{
 assert.deepEqual(employeeTrendOptions(book).map(o=>o.value),['aji pratama','budi']);
 assert.equal(employeeSalaryTrend(book,2026,'budi')[1].net,450);
 assert.ok(employeeSalaryTrend(book,2026,'someone else').every(row=>row.net===null));
});
test('cuci satuan enters employee salary trend while historical missing piece pay is zero',()=>{
 const old=payroll('2026-01','Aji',1000);
 const newRecord={...payroll('2026-02','Aji',1000),washingPiecesPay:400};
 const rows=employeeSalaryTrend({...book,archives:[],payroll:[old,newRecord]},2026,'Aji');
 assert.equal(rows[0].net,1000);
 assert.equal(rows[1].net,1400);
 assert.equal(rows[1].change,400);
 assert.equal(rows[1].percent,40);
});

import {salaryChartGeometry} from '../src/employeeSalaryTrend.ts';
test('salary chart uses signed baseline and distinguishes missing from recorded zero',()=>{
 const rows=[100,null,0,-50].map((net,i)=>({month:'2026-0'+(i+1),net,change:null,percent:null}));
 const g=salaryChartGeometry(rows,150);
 assert.equal(g.zero,100);assert.deepEqual(g.bars[0],{top:0,height:100});assert.equal(g.bars[1],null);
 assert.deepEqual(g.bars[2],{top:100,height:2});assert.deepEqual(g.bars[3],{top:100,height:50});
 const zero=salaryChartGeometry([{month:'2026-01',net:0,change:null,percent:null}],150);
 assert.deepEqual(zero.bars,[{top:148,height:2}]);assert.equal(zero.zero,150);
});

import {totalSalaryTrend} from '../src/employeeSalaryTrend.ts';
test('total chart sums each employee net, deduplicates archives, and breaks down the same selected-month total',()=>{
 const b={...book,payroll:[...book.payroll,payroll('2026-01','Budi',800)],months:[{month:'2026-01',revenue:null,payrollComplete:true},{month:'2026-12',revenue:null,payrollComplete:true}]};
 const rows=totalSalaryTrend(b,2026);
 assert.equal(rows[0].net,1900);assert.equal(rows[0].change,900);assert.equal(rows[0].complete,true);
 assert.equal(rows[0].employees.length,2);assert.deepEqual(rows[0].employees.map(e=>e.net),[1100,800]);assert.equal(rows[0].employees.reduce((s,e)=>s+e.net,0),rows[0].net);
 assert.equal(rows[1].net,450);assert.equal(rows[1].employees.length,1);assert.equal(rows[6].net,null);
 assert.equal(rows[11].net,0);assert.deepEqual(rows[11].employees,[]);
});
