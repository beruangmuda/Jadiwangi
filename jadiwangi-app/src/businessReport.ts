import {historicalExpenseCategory,displayLedgerCategory} from './expenseCategories.ts';
import type { LedgerEntry } from './finance';
import type { Book } from './data';
import type { PayrollNumber } from './payroll';
export type MonthlySettings = {
  laundryKg?: number | null;
  annualRent?: number | null;
  productionLaborPct?: number | null;
  productionUtilityPct?: number | null;
};
export const costCategories=['Bahan laundry','Petty cash','Air PAM','Listrik','Listrik & air (gabungan)','WiFi','Sewa ruko','Operasional','Transportasi','Lainnya','Tabungan sewa ruko','Pembayaran gaji/kasbon'] as const;
export type CostCategory=typeof costCategories[number];
const norm=(s:string)=>s.trim().toLowerCase();
export function classifyCost(row:Pick<LedgerEntry,'category'|'note'>):CostCategory{
 const cat=norm(row.category),note=norm(row.note);
 const canonical=historicalExpenseCategory(row);
 if(canonical){if(['Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print'].includes(canonical))return 'Bahan laundry';if(canonical==='Listrik PLN')return 'Listrik';if(canonical==='Air PAM')return 'Air PAM';if(canonical==='Wifi')return 'WiFi';if(canonical==='Petty Cash')return 'Petty cash';if(canonical==='Kasbon'||canonical==='Gaji')return 'Pembayaran gaji/kasbon';}
 const exact=costCategories.find(c=>norm(c)===cat);
 if(/\b(deterjen|detergen|detergent)\b/.test(cat))return 'Bahan laundry';
 // Existing broad categories are refined only by clear description; leave ambiguous bills combined.
 if(exact&&cat!=='operasional'&&cat!=='lainnya')return exact;
 const text=cat+' '+note;
 if(/\b(tabungan|saving|cadangan|alokasi)\b.*\b(sewa|ruko)\b|\b(sewa|ruko)\b.*\b(tabungan|saving|cadangan|alokasi)\b/.test(text))return 'Tabungan sewa ruko';
 if(/\b(gaji|kasbon|upah pegawai)\b/.test(text))return 'Pembayaran gaji/kasbon';
 if(/\b(sewa ruko|sewa toko|sewa tempat)\b/.test(text))return 'Sewa ruko';
 if(/\b(wifi|wi-fi|internet)\b/.test(text))return 'WiFi';
 const electricity=/\b(listrik|pln|token listrik)\b/.test(note),water=/\b(pam|pdam|air pam|tagihan air)\b/.test(note);
 if(cat==='listrik & air'||cat==='listrik dan air')return electricity&&!water?'Listrik':water&&!electricity?'Air PAM':'Listrik & air (gabungan)';
 if(electricity&&water)return 'Listrik & air (gabungan)';
 if(electricity)return 'Listrik';if(water)return 'Air PAM';
 if(/\b(bahan laundry|deterjen|detergen|detergent|sabun laundry|pewangi|pelicin|softener|parfum laundry|plastik laundry|chemical|pemutih)\b/.test(note))return 'Bahan laundry';
 return exact??'Lainnya';
}
export type LaundryVolume={washingKg:number|null;ironingKg:number|null;washingPieces:number|null;selectedKg:number|null;source:'washing'|'ironing'|'equal'|null;recorded:number;missing:number;missingPieces:number};
export function volumeFromPayroll(book:Pick<Book,'payroll'|'archives'>,month:string,parse:(v:PayrollNumber)=>number|null):LaundryVolume{
 const key=(name:string)=>name.trim().toLowerCase().replace(/\s+/g,' ');
 const slips=new Map(book.payroll.filter(r=>r.month===month).map(r=>[key(r.employee),r]));
 const history=new Set(book.archives.filter(r=>r.month===month&&!slips.has(key(r.employee))).map(r=>key(r.employee)));
 let washingKg=0,ironingKg=0,washingPieces=0,recorded=0,missing=history.size,missingPieces=history.size;
 for(const r of slips.values()){
  if(!r.input){missing++;missingPieces++;continue;}
  const wash=parse(r.input.washingKg),iron=parse(r.input.ironingKg),pieces=r.input.washingPieces===undefined?null:parse(r.input.washingPieces);
  if(pieces===null)missingPieces++;else washingPieces+=pieces;
  if(wash===null||iron===null){missing++;continue;}
  washingKg+=wash;ironingKg+=iron;recorded++;
 }
 if(!recorded)return {washingKg:null,ironingKg:null,washingPieces:null,selectedKg:null,source:null,recorded,missing,missingPieces};
 const source=washingKg>ironingKg?'washing':ironingKg>washingKg?'ironing':'equal';
 return {washingKg,ironingKg,washingPieces:missingPieces>0?null:washingPieces,selectedKg:Math.max(washingKg,ironingKg),source,recorded,missing,missingPieces};
}
export type BusinessInputs = {
 month:string; rows:readonly LedgerEntry[]; revenue:number|null; payrollNet:number|null; payrollComplete:boolean; settings:MonthlySettings; laundryVolumeKg?:number|null;
};
// New cash-basis policy begins Jan 2027; preserve prior year reports and snapshots.
export const usesRecordedSalary=(month:string)=>month>='2027-01';
export function calcBusinessReport({month,rows,revenue,payrollNet,payrollComplete,settings,laundryVolumeKg}:BusinessInputs){
 const matching=[...new Map(rows.filter(x=>x.business_date.slice(0,7)===month).map(x=>[x.id,x])).values()];
 const income=matching.filter(x=>x.kind==='income');
 const ledgerRevenue=income.length?income.reduce((n,r)=>n+r.amount,0):null;
 const turnover=revenue??ledgerRevenue;
 const incomeSource=revenue!==null?'manual':ledgerRevenue!==null?'ledger':'missing';
 const costs=Object.fromEntries(costCategories.map(k=>[k,0])) as Record<CostCategory,number>;
 const materialPurchases:LedgerEntry[]=[];
 const expenseGroups=new Map<string,number>();
 for(const r of matching)if(r.kind==='expense'){const category=classifyCost(r);costs[category]+=r.amount;if(category==='Bahan laundry')materialPurchases.push(r);if(category!=='Tabungan sewa ruko'&&category!=='Pembayaran gaji/kasbon'){const label=displayLedgerCategory(r);expenseGroups.set(label,(expenseGroups.get(label)??0)+r.amount);}}
 materialPurchases.sort((a,b)=>b.business_date.localeCompare(a.business_date)||a.id.localeCompare(b.id));
 const reserves=costs['Tabungan sewa ruko'];
 const salaryTransactions=costs['Pembayaran gaji/kasbon'];
 const salaryRecorded=matching.filter(r=>r.kind==='expense'&&historicalExpenseCategory(r)==='Gaji').reduce((sum,r)=>sum+r.amount,0);
 const kasbonRecorded=matching.filter(r=>r.kind==='expense'&&historicalExpenseCategory(r)==='Kasbon').reduce((sum,r)=>sum+r.amount,0);
 const expenses=costCategories.filter(k=>k!=='Tabungan sewa ruko'&&k!=='Pembayaran gaji/kasbon').reduce((n,k)=>n+costs[k],0);
 const financialSalary=usesRecordedSalary(month)?salaryRecorded:payrollNet;
 const afterPayroll=turnover!==null&&financialSalary!==null?turnover-financialSalary:null;
 const operating=afterPayroll!==null?afterPayroll-expenses:null;
 const targetRent=settings.annualRent!=null?Math.round(settings.annualRent/12):null;
 // Reserve transfers do not become operating costs; only the greater of plan and actual is deducted once from cash available.
 const reserve=targetRent!==null?Math.max(targetRent,reserves):reserves>0?reserves:null;
 const available=operating!==null&&reserve!==null?operating-reserve:null;
 const utilities=costs['Air PAM']+costs.Listrik+costs['Listrik & air (gabungan)'];
 const productionLabor=payrollNet;
 const productionUtility=utilities;
 const materialCost=costs['Bahan laundry'];
 const cogs=productionLabor!==null?materialCost+productionLabor+productionUtility:null;
 const cogsPerKg=cogs!==null&&laundryVolumeKg!=null&&laundryVolumeKg>0?Math.round(cogs/laundryVolumeKg):null;
 const pct=(x:number|null)=>x!==null&&turnover!==null&&turnover>0?x/turnover*100:null;
 const expenseBreakdown=[...expenseGroups].map(([category,amount])=>({category,amount})).sort((a,b)=>b.amount-a.amount||a.category.localeCompare(b.category));
 return {month,expenseBreakdown,turnover,incomeSource,ledgerRevenue,payrollNet,payrollComplete,financialSalary,afterPayroll,expenses,operating,costs,materialCost,materialPurchases,reserves,salaryTransactions,salaryRecorded,kasbonRecorded,targetRent,reserve,available,productionLabor,productionUtility,cogs,cogsPerKg,pct};
}

export function monthlyActualFromPayroll(book:Book,month:string,parse:(v:PayrollNumber)=>number|null){
 const volume=volumeFromPayroll(book,month,parse);
 const complete=book.months.some(m=>m.month===month&&m.payrollComplete);
 return {complete,volume:{...(volume.missing===0&&volume.washingKg!==null&&volume.ironingKg!==null?{washingKg:volume.washingKg,ironingKg:volume.ironingKg}:{}),...(volume.washingPieces!==null?{pcs:volume.washingPieces}:{})}};
}
