import {expenseCategories,unresolvedExpenseLabel,displayLedgerCategory} from './expenseCategories.ts';
import type {ReportRow} from './expenseReport.ts';
import {moveMonth,shiftReportDate,summarizeExpenses} from './expenseReport.ts';
export type ExpenseCategoryKey=typeof expenseCategories[number]|typeof unresolvedExpenseLabel;
export type PatternMonths=3|6|12;
export const expenseNotePage=25;
export type ExpenseCategoryTotal={category:ExpenseCategoryKey;amount:number;count:number};
export type ExpensePatternCell=ExpenseCategoryTotal&{month:string;days:number[]};
export type ExpensePeriod={outletId:string;start:string;end:string;patternStart:string;months:PatternMonths;checkedAt:string;total:number;count:number;categories:ExpenseCategoryTotal[];pattern:ExpensePatternCell[]};
export type ExpenseNote={id:string;day:string;amount:number;note:string;originalCategory:string};
export type ExpenseNotes={outletId:string;start:string;end:string;category:ExpenseCategoryKey;offset:number;count:number;total:number;notes:ExpenseNote[]};
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const n=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const iso=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T12:00:00Z'));
const validCat=(v:unknown):v is ExpenseCategoryKey=>typeof v==='string'&&([...expenseCategories,unresolvedExpenseLabel] as readonly string[]).includes(v);
const fail=():never=>{throw Error('Data pengeluaran belum valid. Muat ulang.')};
export function patternStart(end:string,months:PatternMonths){return moveMonth(end.slice(0,7),1-months)+'-01'}
export function patternMonthList(start:string,end:string){const out:string[]=[];for(let m=start.slice(0,7);m<=end.slice(0,7)&&out.length<12;m=moveMonth(m,1))out.push(m);return out;}
function categoryTotal(v:unknown):ExpenseCategoryTotal{
 if(!rec(v)||!validCat(v.category)||!n(v.amount)||!n(v.count)||v.count<1||v.amount<v.count)return fail();return {category:v.category,amount:v.amount,count:v.count}
}
export function validateExpensePeriod(v:unknown,outletId:string,start:string,end:string,months:PatternMonths):ExpensePeriod{
 const h=patternStart(end,months),allowedMonths=patternMonthList(h,end);
 if(!rec(v)||v.outletId!==outletId||v.start!==start||v.end!==end||v.patternStart!==h||v.months!==months||!n(v.total)||!n(v.count)||typeof v.checkedAt!=='string'||!Number.isFinite(Date.parse(v.checkedAt))||!Array.isArray(v.categories)||!Array.isArray(v.pattern))return fail();
 const categories=v.categories.map(categoryTotal),pattern=v.pattern.map((p):ExpensePatternCell=>{
  const base=categoryTotal(p);if(!rec(p)||typeof p.month!=='string'||!allowedMonths.includes(p.month)||!Array.isArray(p.days)||!p.days.length||p.days.length>base.count)return fail();
  const max=Number((p.month===end.slice(0,7)?end:shiftReportDate(moveMonth(p.month,1)+'-01',-1)).slice(-2));
  const days=p.days as number[];
  if(days.some(day=>!n(day)||day<1||day>max)||days.some((day,i)=>i>0&&day<=days[i-1]))return fail();
  return {...base,month:p.month,days};
 });
 if(new Set(categories.map(c=>c.category)).size!==categories.length||new Set(pattern.map(c=>c.category+'|'+c.month)).size!==pattern.length||categories.reduce((sum,c)=>sum+c.amount,0)!==v.total||categories.reduce((sum,c)=>sum+c.count,0)!==v.count)return fail();
 return {outletId,start,end,months,patternStart:h,checkedAt:v.checkedAt,total:v.total,count:v.count,categories,pattern};
}
export function validateExpenseNotes(v:unknown,outletId:string,start:string,end:string,category:ExpenseCategoryKey,offset:number):ExpenseNotes{
 if(!rec(v)||v.outletId!==outletId||v.start!==start||v.end!==end||v.category!==category||v.offset!==offset||!n(v.count)||!n(v.total)||v.total<v.count||!Array.isArray(v.notes)||v.notes.length!==Math.min(expenseNotePage,Math.max(0,v.count-offset)))return fail();
 const notes=v.notes.map((r):ExpenseNote=>{
  if(!rec(r)||typeof r.id!=='string'||!r.id||!iso(r.day)||r.day<start||r.day>end||!n(r.amount)||r.amount<1||typeof r.note!=='string'||typeof r.originalCategory!=='string'||displayLedgerCategory({category:r.originalCategory,note:r.note,kind:'expense'})!==category)return fail();
  return {id:r.id,day:r.day,amount:r.amount,note:r.note,originalCategory:r.originalCategory};
 });
 const pageTotal=notes.reduce((sum,r)=>sum+r.amount,0);
 if(new Set(notes.map(r=>r.id)).size!==notes.length||pageTotal>v.total||(v.count===notes.length&&pageTotal!==v.total))return fail();
 return {outletId,start,end,category,offset,count:v.count,total:v.total,notes};
}
export function categoriesWithZeros(data:ExpensePeriod):ExpenseCategoryTotal[]{
 return ([...expenseCategories,unresolvedExpenseLabel] as ExpenseCategoryKey[]).flatMap(category=>{
  const item=data.categories.find(c=>c.category===category);return category===unresolvedExpenseLabel&&!item?[]:[item??{category,amount:0,count:0}];
 }).sort((a,b)=>b.amount-a.amount||a.category.localeCompare(b.category));
}
export type PatternRow={category:ExpenseCategoryKey;months:(ExpensePatternCell|null)[];routineDay:number|null;coverage:number;count:number;amount:number};
export function patternRows(data:ExpensePeriod):PatternRow[]{
 const months=patternMonthList(data.patternStart,data.end);
 return ([...expenseCategories,unresolvedExpenseLabel] as ExpenseCategoryKey[]).flatMap(category=>{
  const cells=months.map(month=>data.pattern.find(c=>c.category===category&&c.month===month)??null),coverage=cells.filter(Boolean).length;
  if(!coverage)return [];
  // Report actual repetition only when a single date is documented in every month.
  // Multiple dates, missing months, and partial/unknown history never imply a due date.
  const day=cells[0]?.days[0]??null;
  const routineDay=months.length>=2&&day!==null&&cells.every(c=>c?.days.length===1&&c.days[0]===day)?day:null;
  return [{category,months:cells,routineDay,coverage,count:cells.reduce((sum,c)=>sum+(c?.count??0),0),amount:cells.reduce((sum,c)=>sum+(c?.amount??0),0)}];
 }).sort((a,b)=>(a.routineDay===null?1:0)-(b.routineDay===null?1:0)||(a.routineDay??32)-(b.routineDay??32)||b.count-a.count||a.category.localeCompare(b.category));
}
export function fixtureExpensePeriod(rows:ReportRow[],outletId:string,start:string,end:string,months:PatternMonths):ExpensePeriod{
 const period=summarizeExpenses(rows,[outletId],{start,end:shiftReportDate(end,1),label:''});
 const h=patternStart(end,months),all=summarizeExpenses(rows,[outletId],{start:h,end:shiftReportDate(end,1),label:''});
 const map=new Map<string,ExpensePatternCell>();for(const r of all.items){const category=displayLedgerCategory(r) as ExpenseCategoryKey,month=r.business_date.slice(0,7),key=category+'|'+month,prev=map.get(key)??{category,month,amount:0,count:0,days:[]};prev.amount+=r.amount;prev.count++;const day=Number(r.business_date.slice(-2));if(!prev.days.includes(day))prev.days.push(day);map.set(key,prev);}
 return {outletId,start,end,months,patternStart:h,checkedAt:new Date().toISOString(),total:period.total,count:period.count,categories:period.categories.map(c=>({category:c.key as ExpenseCategoryKey,amount:c.amount,count:c.count})),pattern:[...map.values()].map(c=>({...c,days:c.days.sort((a,b)=>a-b)}))};
}
