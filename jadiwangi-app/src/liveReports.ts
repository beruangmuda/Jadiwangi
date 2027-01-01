import type {Book} from './data.ts';
import type {LedgerEntry} from './finance.ts';
import type {MonthlyReport} from './ReportScreen';
import {calcBusinessReport,classifyCost} from './businessReport.ts';
export type PosMonth={month:string;orders:number;turnover:number;outstanding:number;payments:number;received:number;cash:number;qris:number;pettySpent:number;pettyCount:number};
export type ProductRank={key:string;label:string;unit:string;orders:number;priorOrders:number|null;quantity:number;amount:number};
export type CustomerRank={key:string;name:string;lastFour:string;spend:number;priorSpend:number|null;orders:number};
export type PosTransaction={id:string;number:string;customer:string;createdAt:string;paidAt:string|null;handedAt?:string|null;paymentSource?:string|null;ownerInternal?:boolean;paymentTiming?:'upfront'|'pickup'|'before_pickup'|null;confirmedBy?:string|null;cashReceived?:number|null;cashChange?:number|null;status:string;payment:string;total:number;method:string|null;orderInPeriod?:boolean;paidInPeriod?:boolean;items:{label:string;actual:number;billable:number;unit:string;amount:number;price?:number|null;speed?:string|null;dettol?:boolean|null;addonPrice?:number|null;softener?:boolean|null;softenerPrice?:number|null}[]};
export type PosReport={outletId:string;year:number;month:string;monthEnd:string;priorStart:string;priorEnd:string;checkedAt:string;firstOrderDate:string|null;firstPettyDate:string|null;monthly:PosMonth[];financial:PosMonth;products:ProductRank[];customers:CustomerRank[];hasPriorOrders:boolean;hasPriorPaid:boolean;transactions:PosTransaction[];transactionCount:number;offset:number};
const sum=(v:number[])=>v.reduce((s,x)=>s+x,0);
export function annualRecorded(year:number,months:readonly MonthlyReport[],book:Book,rows:readonly LedgerEntry[],todayMonth:string,pos:Pick<PosReport,'monthly'|'firstOrderDate'|'firstPettyDate'>){
 const prefix=String(year)+'-',end=prefix+'12'<todayMonth?prefix+'12':todayMonth;
 const history=new Map((book.summaries??[]).filter(h=>h.month.startsWith(prefix)&&h.month<=end).map(h=>[h.month,h]));
 const posByMonth=new Map(pos.monthly.map(p=>[p.month,p]));
 const firstOrder=pos.firstOrderDate?.slice(0,10)??null,firstPettyMonth=pos.firstPettyDate?.slice(0,7)??null;
 let turnover=0,received=0,expenses=0,turnoverKnown=false,receivedKnown=false,expensesKnown=false,complete=0,recorded=0,overlap=0,partial=false;
 for(const m of months.filter(x=>x.month.startsWith(prefix)&&x.month<=end)){
  const snapshot=history.get(m.month),p=posByMonth.get(m.month);
  const actualPos=!!p&&(p.orders>0||p.payments>0||p.pettyCount>0);
  // An imported month and POS activity may overlap; never sum them together. Detailed data takes priority and flags reconciliation.
  if(snapshot&&!actualPos){turnover+=snapshot.turnover;received+=snapshot.received;expenses+=snapshot.expenses;turnoverKnown=receivedKnown=expensesKnown=true;complete++;recorded++;continue}
  if(snapshot&&actualPos){overlap++;partial=true}
  const monthly=rows.filter(x=>x.business_date.startsWith(m.month+'-'));
  const usesPos=firstOrder!==null&&m.month>=firstOrder.slice(0,7);
  const usesPetty=firstPettyMonth!==null&&m.month>=firstPettyMonth;
  const legacyIncome=monthly.filter(x=>x.kind==='income'&&(!usesPos||x.business_date<firstOrder!));
  const oldReceived=legacyIncome.length?sum(legacyIncome.map(x=>x.amount)):null;
  const oldRevenue=usesPos?oldReceived:(m.revenue??oldReceived);
  const posTurnover=usesPos?p?.turnover??0:0,posReceived=usesPos?p?.received??0:0;
  const present=actualPos||monthly.length>0||m.payrollNet!==null||(!usesPos&&m.revenue!==null);
  if(!present)continue;recorded++;
  if(usesPos||oldRevenue!==null){turnover+=posTurnover+(oldRevenue??0);turnoverKnown=true;}
  if(usesPos||oldReceived!==null){received+=posReceived+(oldReceived??0);receivedKnown=true;}
  // Manual Petty Cash denotes a cash allocation; when POS petty cash starts, use its actual spending from that month onward instead.
  const costs=monthly.filter(x=>x.kind==='expense'&&(!usesPetty||classifyCost(x)!=='Petty cash'));
  const calc=calcBusinessReport({month:m.month,rows:costs,revenue:null,payrollNet:m.payrollNet,payrollComplete:m.payrollComplete,settings:{}});
  expenses+=calc.expenses+(calc.financialSalary??0)+(usesPetty?p?.pettySpent??0:0);
  expensesKnown=true;
  const fullyKnown=m.payrollComplete&&m.payrollNet!==null&&(usesPos||oldRevenue!==null&&oldReceived!==null)&&!snapshot&&m.month<todayMonth;
  if(fullyKnown)complete++;else partial=true;
 }
 const targets=[...(book.summaries??[]).map(h=>({month:h.month,rent:h.annualRent,priority:0})),...book.months.map(h=>({month:h.month,rent:h.annualRent,priority:1}))].filter(x=>x.month<=end&&x.rent!=null).sort((a,b)=>b.month.localeCompare(a.month)||b.priority-a.priority);
 const annualRent=targets[0]?.rent??null;
 const net=receivedKnown&&expensesKnown?received-expenses:null;
 return {turnover:turnoverKnown?turnover:null,received:receivedKnown?received:null,expenses:expensesKnown?expenses:null,net,annualRent,afterRent:net!==null&&annualRent!==null?net-annualRent:null,complete,recorded,partial,overlap};
}
export function yoyPercent(current:number,previous:number|null):number|null{
 if(previous===null||previous===0)return null;return (current-previous)/previous*100;
}
