import {calcBusinessReport,usesRecordedSalary} from './businessReport.ts';
import type {LedgerEntry} from './finance';
import type {MonthRecord} from './data';
import type {MonthlyReport} from './ReportScreen';
import type {MonthlySummary} from './monthlySummary';
export function annualBusinessSummary(year:number,months:readonly MonthlyReport[],settings:readonly MonthRecord[],ledger:readonly LedgerEntry[],todayMonth:string,summaries:readonly MonthlySummary[]=[]){
 const prefix=String(year)+'-',end=prefix+'12'<todayMonth?prefix+'12':todayMonth;
 const scoped=months.filter(r=>r.month.startsWith(prefix)&&r.month<=end);
 const actual=ledger.filter(r=>r.business_date.slice(0,7).startsWith(prefix)&&r.business_date.slice(0,7)<=end);
 const rows=[...new Map(actual.map(r=>[r.id,r])).values()];
 const history=[...new Map(summaries.filter(h=>h.month.startsWith(prefix)&&h.month<=end).map(h=>[h.month,h])).values()];
 const historicMonths=new Set(history.map(h=>h.month));
 // Snapshot months override the detailed ledger/payroll only in this report.
 // Never mix old aggregate expenses with same-period payroll or transactions.
 const relevant=scoped.filter(m=>!historicMonths.has(m.month)&&(m.revenue!==null||m.payrollNet!==null||rows.some(r=>r.business_date.startsWith(m.month+'-'))));
 const calculated=relevant.map(m=>calcBusinessReport({month:m.month,rows,revenue:m.revenue,payrollNet:m.payrollNet,payrollComplete:m.payrollComplete,settings:{}}));
 const completed=calculated.filter(r=>r.turnover!==null&&r.payrollComplete&&r.payrollNet!==null);
 const included=history.length?completed:calculated;
 const revenues=included.filter(r=>r.turnover!==null);
 const historyTurnover=history.reduce((sum,r)=>sum+r.turnover,0),historyReceived=history.reduce((sum,r)=>sum+r.received,0),historyExpense=history.reduce((sum,r)=>sum+r.expenses,0);
 const liveRevenue=revenues.reduce((sum,r)=>sum+r.turnover!,0);
 const revenue=history.length||revenues.length?historyTurnover+liveRevenue:null;
 const received=history.length||revenues.length?historyReceived+liveRevenue:null;
 const payroll=included.filter(r=>!usesRecordedSalary(r.month)&&r.payrollNet!==null);
 const knownExpenses=historyExpense+included.reduce((sum,r)=>sum+r.expenses+(r.financialSalary??0),0);
 const expenseKnown=history.length>0||rows.some(r=>r.kind==='expense')||payroll.length>0;
 const expenses=expenseKnown?knownExpenses:null;
 const missingRevenue=relevant.length-calculated.filter(r=>r.turnover!==null).length,missingPayroll=calculated.filter(r=>!r.payrollComplete||r.payrollNet===null).length;
 // Imported snapshots are already final totals. In years with snapshots we
 // show the reconciled subtotal and flag incomplete live months separately.
 const net=received!==null&&expenses!==null&&(history.length>0||missingRevenue===0&&missingPayroll===0)?received-expenses:null;
 const targets=[...summaries.map(h=>({month:h.month,annualRent:h.annualRent,priority:0})),...settings.map(m=>({month:m.month,annualRent:m.annualRent,priority:1}))].filter(m=>m.month<=end&&m.annualRent!=null).sort((a,b)=>b.month.localeCompare(a.month)||b.priority-a.priority);
 const annualRent=targets[0]?.annualRent??null;
 const afterRent=net!==null&&annualRent!==null?net-annualRent:null;
 return {revenue,received,expenses,net,annualRent,afterRent,monthsWithData:history.length+relevant.length,monthsRevenue:history.length+revenues.length,monthsPayrollComplete:completed.length,missingRevenue,missingPayroll,periodMonths:scoped.length,historicalMonths:history.length,includedMonths:history.length+completed.length,pendingMonths:calculated.length-completed.length};
}
