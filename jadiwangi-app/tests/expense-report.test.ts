import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moveMonth,reportPeriod,summarizeExpenses,readAllReportPages,customReportPeriod,calendarDays,formatDateInput,parseReportDate,type ReportRow} from '../src/expenseReport.ts';
const row=(id:string,outlet_id:string,business_date:string,kind:'income'|'expense',amount:number,category='Operasional'):ReportRow=>({id,client_id:id,outlet_id,business_date,kind,amount,category,method:'cash',note:''});
test('monthly scope excludes income, other dates and other outlets',()=>{
 const p=reportPeriod('2026-12-23','month','2026-12');
 const entries=[row('1','pul','2026-12-01','expense',50,'Bahan laundry'),row('2','dep','2026-12-23','expense',200,'Petty cash'),row('3','pul','2026-12-23','income',500),row('4','pul','2026-11-30','expense',100),row('5','dep','2027-01-01','expense',20),row('6','other','2026-12-23','expense',250)];
 const all=summarizeExpenses(entries,['pul','dep'],p);
 assert.equal(all.total,250);assert.equal(all.count,2);assert.equal(all.categories[0].key,'Petty Cash');assert.equal(all.outlets[0].key,'dep');assert.equal(summarizeExpenses(entries,['pul'],p).total,50);
 assert.equal(summarizeExpenses(entries,['pul','dep'],reportPeriod('2026-12-23','today','2026-12')).total,200);
});
test('month boundaries, leap day and zero state',()=>{
 assert.equal(moveMonth('2026-12',1),'2027-01');assert.equal(moveMonth('2026-01',-1),'2025-12');assert.equal(reportPeriod('2028-02-29','today','2028-02').end,'2028-03-01');
 assert.deepEqual(summarizeExpenses([],['pul'],reportPeriod('2026-12-23','month','2026-12')),{items:[],total:0,count:0,categories:[],outlets:[]});
});
test('deduplicates report rows and groups expense category accurately',()=>{
 const a=row('x','pul','2026-12-23','expense',50),b=row('y','dep','2026-12-23','expense',100);
 const s=summarizeExpenses([a,a,b],['pul','dep'],reportPeriod('2026-12-23','month','2026-12'));
 assert.equal(s.total,150);assert.deepEqual(s.categories,[{key:'Perlu pilih kategori',amount:150,count:2}]);
});
test('pagination respects server count even when the API caps a page below requested size',async()=>{
 const values=Array.from({length:12},(_,i)=>({id:String(i)}));
 const result=await readAllReportPages(async(start,limit)=>({rows:values.slice(start,start+Math.min(limit,5)),count:values.length}),500);
 assert.deepEqual(result,values);
});
test('partial, duplicated, or changing pages fail rather than understate expenses',async()=>{
 await assert.rejects(()=>readAllReportPages(async()=>({rows:[],count:4})));
 await assert.rejects(()=>readAllReportPages(async()=>({rows:[{id:'x'}],count:4})));
 await assert.rejects(()=>readAllReportPages(async(offset)=>({rows:[{id:String(offset)}],count:offset?3:2})));
});

test('yesterday crosses month, leap day and year boundaries',()=>{
 assert.deepEqual(reportPeriod('2027-01-01','yesterday','2027-01'),{start:'2026-12-31',end:'2027-01-01',label:'31 Des 2026'});
 assert.equal(reportPeriod('2028-03-01','yesterday','2028-03').start,'2028-02-29');
});

test('custom dates include the start/end and omit adjacent days across months',()=>{
 const period=customReportPeriod('30-11-2026','02-12-2026','2026-12-23');assert.equal(period.start,'2026-11-30');assert.equal(period.end,'2026-12-03');
 const data=[row('a','pul','2026-11-29','expense',100),row('b','pul','2026-11-30','expense',20),row('c','pul','2026-12-02','expense',40),row('d','pul','2026-12-03','expense',50)];
 assert.equal(summarizeExpenses(data,['pul'],period).total,60);
 assert.equal(customReportPeriod('23-12-2026','23-12-2026','2026-12-23').end,'2026-12-24');
});
test('date input normalizes numeric and ISO paste, checks real date and order',()=>{
 assert.equal(formatDateInput('23122026'),'23-12-2026');assert.equal(formatDateInput('2026-12-23'),'23-12-2026');
 assert.equal(parseReportDate('29-02-2028'),'2028-02-29');assert.equal(parseReportDate('29-02-2026'),null);assert.equal(parseReportDate('31-11-2026'),null);
 assert.throws(()=>customReportPeriod('23-12-2026','22-12-2026','2026-12-23'));assert.throws(()=>customReportPeriod('23-12-2026','24-12-2026','2026-12-23'));assert.throws(()=>customReportPeriod('','23-12-2026','2026-12-23'));
});

test('calendar grid is Monday-first and handles month edges and leap years',()=>{
 const dec=calendarDays('2026-12');assert.equal(dec.length,42);assert.equal(dec[0],null);assert.equal(dec[1],'2026-12-01');assert.equal(dec.filter(Boolean).length,31);
 const feb=calendarDays('2028-02');assert.equal(feb.filter(Boolean).length,29);assert.ok(feb.includes('2028-02-29'));assert.ok(!calendarDays('2026-02').includes('2026-02-29'));
});
test('payment filter changes totals and category/outlet breakdown, not just details',()=>{
 const period=reportPeriod('2026-12-23','month','2026-12');
 const entries=[row('cash','pul','2026-12-01','expense',50),{...row('tr','dep','2026-12-02','expense',200,'Bahan laundry'),method:'transfer' as const},{...row('qr','pul','2026-12-02','expense',75),method:'qris' as const},{...row('oth','dep','2026-12-02','expense',10),method:'other' as const}];
 const ids=['pul','dep'];assert.equal(summarizeExpenses(entries,ids,period).total,335);
 const tr=summarizeExpenses(entries,ids,period,'transfer');assert.equal(tr.total,200);assert.equal(tr.count,1);assert.equal(tr.outlets[0].key,'dep');assert.equal(tr.categories[0].key,'Perlu pilih kategori');
 assert.equal(summarizeExpenses(entries,['pul'],period,'cash').total,50);assert.equal(summarizeExpenses(entries,ids,period,'qris').total,75);assert.equal(summarizeExpenses(entries,ids,period,'other').total,10);
});

test('active-outlet report combines all historical payment methods and new neutral expenses only within that outlet',()=>{
 const p=reportPeriod('2026-12-23','month','2026-12');
 const entries=(['cash','transfer','qris','other'] as const).map((method,i)=>({...row('a'+i,'pul','2026-12-23','expense',100*(i+1)),method}));
 const rows=[...entries,row('other-outlet','dep','2026-12-23','expense',999),row('income','pul','2026-12-23','income',300)];
 assert.equal(summarizeExpenses(rows,['pul'],p).total,1000);assert.equal(summarizeExpenses(rows,['pul'],p).count,4);
 assert.equal(summarizeExpenses(rows,['dep'],p).total,999);
 assert.equal(summarizeExpenses(rows,[],p).total,0);
});

test('legacy electricity and new PLN are one category; ambiguous combined bill remains pending classification',()=>{
 const p=reportPeriod('2026-12-23','month','2026-12');
 const data=[row('1','pul','2026-12-23','expense',100,'Listrik'),row('2','pul','2026-12-23','expense',200,'Listrik PLN'),{...row('3','pul','2026-12-23','expense',300,'Listrik & air'),note:'PDAM'},row('4','pul','2026-12-23','expense',400,'Listrik & air')];
 const result=summarizeExpenses(data,['pul'],p);assert.equal(result.total,1000);assert.equal(result.categories.find(x=>x.key==='Listrik PLN')?.amount,300);assert.equal(result.categories.find(x=>x.key==='Air PAM')?.amount,300);assert.equal(result.categories.find(x=>x.key==='Perlu pilih kategori')?.amount,400);
});
