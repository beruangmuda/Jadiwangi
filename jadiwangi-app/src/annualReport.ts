import {calcBusinessReport} from './businessReport.ts';
import type {LedgerEntry} from './finance';
import type {MonthRecord} from './data';
import type {MonthlyReport} from './ReportScreen';
// Annual figures use exactly the same basis as the monthly report. A manual
// revenue record overrides ledger income for that month, never adds to it.
export function annualBusinessSummary(year:number,months:readonly MonthlyReport[],settings:readonly MonthRecord[],ledger:readonly LedgerEntry[],todayMonth:string){
 const prefix=String(year)+'-',end=prefix+'12'<todayMonth?prefix+'12':todayMonth;
 const scoped=months.filter(r=>r.month.startsWith(prefix)&&r.month<=end);
 const actual=ledger.filter(r=>r.business_date.slice(0,7).startsWith(prefix)&&r.business_date.slice(0,7)<=end);
 const records=new Map(actual.map(r=>[r.id,r]));
 const rows=[...records.values()];
 const relevant=scoped.filter(m=>m.revenue!==null||m.payrollNet!==null||rows.some(r=>r.business_date.startsWith(m.month+'-')));
 const calculated=relevant.map(m=>calcBusinessReport({month:m.month,rows,revenue:m.revenue,payrollNet:m.payrollNet,payrollComplete:m.payrollComplete,settings:{}}));
 const revenues=calculated.filter(r=>r.turnover!==null);
 const revenue=revenues.length?revenues.reduce((sum,r)=>sum+r.turnover!,0):null;
 const payroll=calculated.filter(r=>r.payrollNet!==null);
 const knownExpenses=calculated.reduce((sum,r)=>sum+r.expenses+(r.payrollNet??0),0);
 const expenseKnown=rows.some(r=>r.kind==='expense')||payroll.length>0;
 const expenses=expenseKnown?knownExpenses:null;
 const missingRevenue=relevant.length-revenues.length,missingPayroll=calculated.filter(r=>!r.payrollComplete||r.payrollNet===null).length;
 const net=revenue!==null&&expenses!==null&&missingRevenue===0&&missingPayroll===0?revenue-expenses:null;
 // A yearly target is a single amount, not twelve separate annual targets.
 // Use the latest recorded target applicable as at the end of this year/period.
 const target=settings.filter(m=>m.month<=end&&m.annualRent!==undefined&&m.annualRent!==null).sort((a,b)=>b.month.localeCompare(a.month))[0];
 const annualRent=target?.annualRent??null;
 const afterRent=net!==null&&annualRent!==null?net-annualRent:null;
 return {revenue,expenses,net,annualRent,afterRent,monthsWithData:relevant.length,monthsRevenue:revenues.length,monthsPayrollComplete:relevant.length-missingPayroll,missingRevenue,missingPayroll,periodMonths:scoped.length};
}
