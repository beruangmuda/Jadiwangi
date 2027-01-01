import type {Book} from './data.ts';
import type {LedgerEntry} from './finance.ts';
import type {MonthlyReport} from './ReportScreen';
import type {PosReport} from './liveReports.ts';
import type {ArchivePeriod} from './archivePeriod.ts';
import {calcBusinessReport,classifyCost,usesRecordedSalary} from './businessReport.ts';
/** Authoritative snapshot months are never silently overwritten by partial
 * order data. Archive-only months supplement missing omzet and Owner-classified cash by note date when expenses are complete. */
export function annualVerified(year:number,months:readonly MonthlyReport[],book:Book,rows:readonly LedgerEntry[],todayMonth:string,pos:Pick<PosReport,'monthly'|'firstOrderDate'|'firstPettyDate'>,archive:ArchivePeriod){
 const prefix=String(year)+'-',end=prefix+'12'<todayMonth?prefix+'12':todayMonth;
 const history=new Map((book.summaries??[]).filter(h=>h.month.startsWith(prefix)&&h.month<=end).map(h=>[h.month,h]));
 const posByMonth=new Map(pos.monthly.map(p=>[p.month,p])),archiveByMonth=new Map(archive.months.map(m=>[m.month,m]));
 const reviewed=new Set(archive.reviewedMonths),firstOrder=pos.firstOrderDate?.slice(0,10)??null,firstPettyMonth=pos.firstPettyDate?.slice(0,7)??null;
 let turnover=0,expenses=0,net=0,turnoverKnown=false,expensesKnown=false,netKnown=false,complete=0,archiveOnly=0,overlap=0,recorded=0;
 for(const m of months.filter(x=>x.month.startsWith(prefix)&&x.month<=end)){
  const snap=history.get(m.month),p=posByMonth.get(m.month),a=archiveByMonth.get(m.month);
  const financialPos=!!p&&(p.turnover>0||p.payments>0||p.pettyCount>0),archiveOverlap=(a?.withheld??0)>0;
  const manual=rows.filter(r=>r.business_date.startsWith(m.month+'-'));
  if(snap){
   turnover+=snap.turnover;expenses+=snap.expenses;turnoverKnown=expensesKnown=true;recorded++;
   if(financialPos||archiveOverlap)overlap++;else{complete++;net+=snap.received-snap.expenses;netKnown=true;}
   continue;
  }
  const usesPos=firstOrder!==null&&m.month>=firstOrder.slice(0,7),usesPetty=firstPettyMonth!==null&&m.month>=firstPettyMonth;
  const legacyIncome=manual.filter(r=>r.kind==='income'&&(!usesPos||r.business_date<firstOrder!));
  const oldRevenue=legacyIncome.length?legacyIncome.reduce((sum,r)=>sum+r.amount,0):!usesPos?m.revenue:null;
  const archivePresent=(a?.count??0)>0;
  if(archivePresent){turnover+=a!.turnover;turnoverKnown=true;archiveOnly++;}
  else if(oldRevenue!==null){turnover+=oldRevenue;turnoverKnown=true;}
  if(archiveOverlap||archivePresent&&oldRevenue!==null)overlap++;
  if(usesPos&&p){turnover+=p.turnover;turnoverKnown=true;}
  const costs=manual.filter(r=>r.kind==='expense'&&(!usesPetty||classifyCost(r)!=='Petty cash'));
  const calc=calcBusinessReport({month:m.month,rows:costs,revenue:null,payrollNet:m.payrollNet,payrollComplete:m.payrollComplete,settings:{}});
  const currentExpenses=calc.expenses+(calc.financialSalary??0)+(usesPetty?p?.pettySpent??0:0);
  if(manual.some(r=>r.kind==='expense')||!usesRecordedSalary(m.month)&&m.payrollNet!==null||p?.pettyCount){expenses+=currentExpenses;expensesKnown=true;}
  if(archivePresent||financialPos||manual.length||m.payrollNet!==null||oldRevenue!==null)recorded++;
  // Only matched, closed, verified months contribute to net. Owner's archive
  // reporting convention counts recorded payments as cash on the note date.
  const posFull=usesPos&&firstOrder!<=m.month+'-01';
  if(m.month<todayMonth&&(usesRecordedSalary(m.month)||m.payrollComplete&&m.payrollNet!==null)&&reviewed.has(m.month)&&!archiveOverlap&&!(archivePresent&&oldRevenue!==null)&&(posFull||oldRevenue!==null||archivePresent)){
   const received=archivePresent?a!.paid+(p?.received??0):posFull?(p?.received??0)+(legacyIncome.length?oldRevenue??0:0):oldRevenue??0;
   net+=received-currentExpenses;netKnown=true;complete++;
  }
 }
 const targets=[...(book.summaries??[]).map(h=>({month:h.month,rent:h.annualRent,priority:0})),...book.months.map(h=>({month:h.month,rent:h.annualRent,priority:1}))].filter(x=>x.month.startsWith(prefix)&&x.month<=end&&x.rent!=null).sort((a,b)=>b.month.localeCompare(a.month)||b.priority-a.priority);
 const annualRent=targets[0]?.rent??null;
 return {turnover:turnoverKnown?turnover:null,expenses:expensesKnown?expenses:null,net:netKnown?net:null,annualRent,afterRent:netKnown&&annualRent!==null?net-annualRent:null,complete,recorded,archiveOnly,overlap};
}
