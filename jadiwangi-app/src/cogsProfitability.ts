import {parsePayrollNumber} from './payroll.ts';
import type {PayrollRecord} from './data.ts';
import {moveMonth,shiftReportDate} from './expenseReport.ts';
import {expenseCategories,unresolvedExpenseLabel} from './expenseCategories.ts';
export const productionCategories=['Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print','Air PAM','Listrik PLN','Listrik & air (gabungan)'] as const;
export type CogsCostCategory=typeof expenseCategories[number]|'Listrik & air (gabungan)'|'Subkon Karpet/Gorden'|typeof unresolvedExpenseLabel;
export type CogsCost={category:CogsCostCategory;amount:number;count:number;days:number[]};
export type CogsSale={unit:'kg'|'pcs'|'m';quantity:number;revenue:number;internalQuantity:number};
export type CogsMonth={outletId:string;month:string;start:string;end:string;checkedAt:string;target:number;fingerprint:string;expenseReviewed:boolean;expenseCount:number;costs:CogsCost[];payrollComplete:boolean;payroll:PayrollRecord[];archivePayroll:number;sales:CogsSale[];posOrders:number;invalidOrders:number;archiveOrders:number;legacyIncome:boolean;historicalSummary:boolean;firstPosDay:string|null};
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const n=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const q=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const validCat=(v:unknown):v is CogsCostCategory=>typeof v==='string'&&([...expenseCategories,'Listrik & air (gabungan)','Subkon Karpet/Gorden',unresolvedExpenseLabel] as readonly string[]).includes(v);
const fail=():never=>{throw Error('Data COGS belum valid. Muat ulang.')};
export const monthEnd=(month:string,today:string)=>{const last=shiftReportDate(moveMonth(month,1)+'-01',-1);return last>today?today:last};
function isPayroll(v:unknown,month:string):v is PayrollRecord{
 if(!rec(v)||typeof v.id!=='string'||v.month!==month||typeof v.employee!=='string'||!v.employee.trim())return false;
 return ['baseSalary','allowance','meal','ironing','washing','delivery','cashAdvance'].every(k=>n(v[k]))&&(v.washingPiecesPay===undefined||n(v.washingPiecesPay))&&(v.lateDeduction===undefined||n(v.lateDeduction));
}
export function validateCogsMonth(v:unknown,outletId:string,month:string,today:string):CogsMonth{
 const end=monthEnd(month,today);
 if(!rec(v)||v.outletId!==outletId||v.month!==month||v.start!==month+'-01'||v.end!==end||typeof v.checkedAt!=='string'||!Number.isFinite(Date.parse(v.checkedAt))||!q(v.target)||v.target>100||typeof v.fingerprint!=='string'||!/^[a-f0-9]{32}$/.test(v.fingerprint)||typeof v.expenseReviewed!=='boolean'||!n(v.expenseCount)||typeof v.payrollComplete!=='boolean'||!n(v.archivePayroll)||!n(v.posOrders)||!n(v.invalidOrders)||v.invalidOrders>v.posOrders||!n(v.archiveOrders)||typeof v.legacyIncome!=='boolean'||typeof v.historicalSummary!=='boolean'||!(v.firstPosDay===null||typeof v.firstPosDay==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v.firstPosDay))||!Array.isArray(v.costs)||!Array.isArray(v.payroll)||!Array.isArray(v.sales))return fail();
 const costs=v.costs.map((c):CogsCost=>{if(!rec(c)||!validCat(c.category)||!n(c.amount)||!n(c.count)||c.count<1||c.amount<c.count||!Array.isArray(c.days)||!c.days.length||c.days.length>c.count)return fail();const days=c.days as number[];if(days.some((day,i)=>!n(day)||day<1||day>Number(end.slice(-2))||i>0&&day<=days[i-1]))return fail();return {category:c.category,amount:c.amount,count:c.count,days};});
 const sales=v.sales.map((s):CogsSale=>{if(!rec(s)||!(s.unit==='kg'||s.unit==='pcs'||s.unit==='m')||!q(s.quantity)||!q(s.internalQuantity)||!n(s.revenue))return fail();return {unit:s.unit,quantity:s.quantity,revenue:s.revenue,internalQuantity:s.internalQuantity};});
 if(v.payroll.some(p=>!isPayroll(p,month))||new Set(v.payroll.map(p=>p.id)).size!==v.payroll.length||new Set(costs.map(c=>c.category)).size!==costs.length||new Set(sales.map(s=>s.unit)).size!==sales.length||costs.reduce((sum,c)=>sum+c.count,0)!==v.expenseCount)return fail();
 return {outletId,month,start:v.start,end,checkedAt:v.checkedAt,target:v.target,fingerprint:v.fingerprint,expenseReviewed:v.expenseReviewed,expenseCount:v.expenseCount,costs,payrollComplete:v.payrollComplete,payroll:v.payroll as PayrollRecord[],archivePayroll:v.archivePayroll,sales,posOrders:v.posOrders,invalidOrders:v.invalidOrders,archiveOrders:v.archiveOrders,legacyIncome:v.legacyIncome,historicalSummary:v.historicalSummary,firstPosDay:v.firstPosDay};
}
export type CogsSegment={unit:'kg'|'pcs';production:number|null;sold:number|null;revenue:number|null;internalQuantity:number|null;cost:number|null;unitCost:number|null;avgPrice:number|null;profit:number|null;profitPerSoldUnit:number|null;margin:number|null};
/** Split recorded NET pay by employee. Deduction is allocated proportionally;
 * cents/rupiah remainder remains shared so net salaries reconcile exactly. */
export function cogsPayroll(records:readonly PayrollRecord[],month:string){
 let washingKg=0,ironingKg=0,pieces=0,net=0,directKg=0,directPcs=0,invalid=0,missing=0;
 const seen=new Set<string>();
 for(const r of records){
  const key=r.employee.trim().toLowerCase().replace(/\s+/g,' ');
  if(seen.has(key)||r.month!==month||!isPayroll(r,month)){invalid++;continue;}seen.add(key);
  const w=r.input?parsePayrollNumber(r.input.washingKg):null,i=r.input?parsePayrollNumber(r.input.ironingKg):null,p=r.input?.washingPieces!==undefined?parsePayrollNumber(r.input.washingPieces):null;
  if(w===null||i===null||p===null||!Number.isSafeInteger(p)){missing++;continue;}
  const kg=r.washing+r.ironing,pcs=r.washingPiecesPay;
  if(pcs===undefined){missing++;continue;}
  const gross=r.baseSalary+r.allowance+r.meal+r.delivery+kg+pcs,actual=gross-r.cashAdvance-(r.lateDeduction??0);
  if(!n(gross)||!n(actual)||w+i===0&&kg>0||p===0&&pcs>0){invalid++;continue;}
  // BigInt ensures deterministic whole-rupiah allocation without floating drift.
  const part=(x:number)=>gross>0?Number(BigInt(actual)*BigInt(x)/BigInt(gross)):0;
  washingKg+=w;ironingKg+=i;pieces+=p;net+=actual;directKg+=part(kg);directPcs+=part(pcs);
 }
 const valid=records.length>0&&missing===0&&invalid===0;
 return {washingKg:valid?washingKg:null,ironingKg:valid?ironingKg:null,kg:valid?Math.max(washingKg,ironingKg):null,pcs:valid?pieces:null,net:valid?net:null,directKg:valid?directKg:null,directPcs:valid?directPcs:null,shared:valid?net-directKg-directPcs:null,missing,invalid};
}
export function calculateCogsProfitability(data:CogsMonth){
 const payroll=cogsPayroll(data.payroll,data.month);
 const costRows=productionCategories.map(category=>({category,amount:data.costs.find(c=>c.category===category)?.amount??0,days:data.costs.find(c=>c.category===category)?.days??[]}));
 const expenseTotal=costRows.reduce((s,r)=>s+r.amount,0),unresolved=data.costs.find(c=>c.category===unresolvedExpenseLabel)?.amount??0;
 const subcontract=data.costs.find(c=>c.category==='Subkon Karpet/Gorden')?.amount??0;
 const kg=payroll.kg,pcs=payroll.pcs,eq=kg!==null&&pcs!==null?kg+pcs:null;
 const reasons:string[]=[];
 if(!data.payrollComplete)reasons.push('Gaji bulan ini belum ditandai lengkap.');
 if(data.archivePayroll||payroll.missing||payroll.invalid||!data.payroll.length)reasons.push('Slip gaji / volume produksi belum lengkap.');
 if(unresolved>0)reasons.push('Ada biaya yang kategorinya belum jelas. Koreksi di Setelan.');
 if(!data.expenseReviewed)reasons.push('Konfirmasi biaya yang tercatat bulan ini sudah lengkap.');
 if(eq===null||eq<=0)reasons.push('Volume produksi belum tersedia.');
 const ready=reasons.length===0&&payroll.net!==null&&payroll.shared!==null&&eq!==null&&eq>0;
 const costTotal=ready?expenseTotal+payroll.net!:null,shared=ready?expenseTotal+payroll.shared!:null;
 const shareKg=shared!==null&&eq!==null&&kg!==null?Math.round(shared*kg/eq):null,sharePcs=shared!==null&&shareKg!==null?shared-shareKg:null;
 const costKg=shareKg!==null&&payroll.directKg!==null?shareKg+payroll.directKg:null,costPcs=sharePcs!==null&&payroll.directPcs!==null?sharePcs+payroll.directPcs:null;
 // Revenue is POS line item actual order-date omzet, not payments, no freight,
 // no internal Link Aja, no meter services. Archived item prices cannot be guessed.
 const revenueReasons:string[]=[];
 if(data.archiveOrders||data.historicalSummary||data.legacyIncome)revenueReasons.push('Omzet histori belum terpisah per layanan; perlu rekonsiliasi.');
 if(data.invalidOrders)revenueReasons.push('Ada nota POS yang nilai rinciannya belum valid.');
 if(data.firstPosDay===null||data.firstPosDay>data.end)revenueReasons.push('Belum ada periode POS tercatat.');
 else if(data.firstPosDay>data.start)revenueReasons.push('POS mulai di tengah bulan; cakupan omzet belum penuh.');
 const salesReady=revenueReasons.length===0;
 const make=(unit:'kg'|'pcs',prod:number|null,cost:number|null):CogsSegment=>{
  const sale=data.sales.find(s=>s.unit===unit);
  const sold=salesReady?sale?.quantity??0:null,revenue=salesReady?sale?.revenue??0:null;
  const profit=revenue!==null&&cost!==null?revenue-cost:null;
  return {unit,production:prod,sold,revenue,cost,internalQuantity:salesReady?sale?.internalQuantity??0:null,unitCost:cost!==null&&prod!==null&&prod>0?Math.round(cost/prod):null,avgPrice:revenue!==null&&sold!==null&&sold>0?Math.round(revenue/sold):null,profit,profitPerSoldUnit:profit!==null&&sold!==null&&sold>0?Math.round(profit/sold):null,margin:profit!==null&&revenue!==null&&revenue>0?profit/revenue*100:null};
 };
 const kilo=make('kg',kg,costKg),satuan=make('pcs',pcs,costPcs);
 const r=kilo.revenue!==null&&satuan.revenue!==null?kilo.revenue+satuan.revenue:null,profit=r!==null&&costTotal!==null?r-costTotal:null;
 return {payroll,costRows,expenseTotal,unresolved,subcontract,eq,costTotal,cogs:costTotal!==null&&eq!==null&&eq>0?Math.round(costTotal/eq):null,shared,shareKg,sharePcs,kilo,satuan,revenue:r,profit,margin:profit!==null&&r!==null&&r>0?profit/r*100:null,reasons,revenueReasons,excludedMeters:data.sales.find(s=>s.unit==='m')?.quantity??0,excludedMeterRevenue:data.sales.find(s=>s.unit==='m')?.revenue??0};
}
