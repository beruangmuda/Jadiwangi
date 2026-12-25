import test from 'node:test';import assert from 'node:assert/strict';
import {annualRecorded,yoyPercent,type PosMonth} from '../src/liveReports.ts';
import type {Book,MonthRecord} from '../src/data.ts';
import type {MonthlyReport} from '../src/ReportScreen';
import type {LedgerEntry} from '../src/finance.ts';
const book:Book={profiles:[],payroll:[],archives:[],months:[],summaries:[{month:'2026-01',turnover:100000,received:90000,expenses:40000,annualRent:60000,source:'pdf'}]};
const january:MonthlyReport={month:'2026-01',employeeNet:null,payrollNet:null,revenue:100000,payrollComplete:false};
const dec:MonthlyReport={month:'2026-12',employeeNet:null,payrollNet:20000,revenue:null,payrollComplete:false};
const entry=(id:string,date:string,kind:'income'|'expense',category:string,amount:number):LedgerEntry=>({id,client_id:id,business_date:date,kind,category,amount,method:'other',note:''});
const p:PosMonth={month:'2026-12',orders:3,turnover:80000,outstanding:30000,payments:2,received:50000,cash:50000,qris:0,pettySpent:5000,pettyCount:1};
test('annual sums historical once, POS settled/turnover separately, actual petty not manual allocation, and recorded salary',()=>{
 const rows=[entry('old','2026-01-03','expense','Detergen',999999),entry('pre','2026-12-01','income','Laundry',10000),entry('dupe','2026-12-26','income','Laundry',999999),entry('materials','2026-12-25','expense','Detergen',10000),entry('petty','2026-12-25','expense','Petty Cash',200000),entry('kasbon','2026-12-25','expense','Kasbon',1000)];
 const v=annualRecorded(2026,[january,dec],book,rows,'2026-12',{monthly:[p],firstOrderDate:'2026-12-25',firstPettyDate:'2026-12-25'});
 assert.equal(v.turnover,190000);assert.equal(v.received,150000);assert.equal(v.expenses,75000);assert.equal(v.net,75000);assert.equal(v.afterRent,15000);assert.equal(v.complete,1);assert.equal(v.recorded,2);assert.equal(v.partial,true);
});
test('overlapping imported snapshot never counted twice, comparison missing not invented',()=>{
 const v=annualRecorded(2026,[january],book,[],'2026-12',{monthly:[{...p,month:'2026-01'}],firstOrderDate:'2026-01-01',firstPettyDate:'2026-01-01'});
 assert.equal(v.turnover,80000);assert.equal(v.overlap,1);assert.equal(v.complete,0);
 assert.equal(yoyPercent(10,5),100);assert.equal(yoyPercent(10,0),null);assert.equal(yoyPercent(10,null),null);
});
