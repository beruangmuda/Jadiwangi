import type { LedgerEntry } from './finance';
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
 const exact=costCategories.find(c=>norm(c)===cat);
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
 return exact??'Lainnya';
}
export type BusinessInputs = {
 month:string; rows:readonly LedgerEntry[]; revenue:number|null; payrollCost:number|null; payrollNet:number|null; payrollComplete:boolean; settings:MonthlySettings;
};
export function calcBusinessReport({month,rows,revenue,payrollCost,payrollNet,payrollComplete,settings}:BusinessInputs){
 const matching=[...new Map(rows.filter(x=>x.business_date.slice(0,7)===month).map(x=>[x.id,x])).values()];
 const income=matching.filter(x=>x.kind==='income');
 const ledgerRevenue=income.length?income.reduce((n,r)=>n+r.amount,0):null;
 const turnover=revenue??ledgerRevenue;
 const incomeSource=revenue!==null?'manual':ledgerRevenue!==null?'ledger':'missing';
 const costs=Object.fromEntries(costCategories.map(k=>[k,0])) as Record<CostCategory,number>;
 for(const r of matching)if(r.kind==='expense')costs[classifyCost(r)]+=r.amount;
 const reserves=costs['Tabungan sewa ruko'];
 const salaryTransactions=costs['Pembayaran gaji/kasbon'];
 const expenses=costCategories.filter(k=>k!=='Tabungan sewa ruko'&&k!=='Pembayaran gaji/kasbon').reduce((n,k)=>n+costs[k],0);
 const afterPayroll=turnover!==null&&payrollCost!==null?turnover-payrollCost:null;
 const operating=afterPayroll!==null?afterPayroll-expenses:null;
 const targetRent=settings.annualRent!=null?Math.round(settings.annualRent/12):null;
 // Reserve transfers do not become operating costs; only the greater of plan and actual is deducted once from cash available.
 const reserve=targetRent!==null?Math.max(targetRent,reserves):reserves>0?reserves:null;
 const available=operating!==null&&reserve!==null?operating-reserve:null;
 const laborPct=settings.productionLaborPct??100, utilityPct=settings.productionUtilityPct??100;
 const utilities=costs['Air PAM']+costs.Listrik+costs['Listrik & air (gabungan)'];
 const productionLabor=payrollCost!==null?Math.round(payrollCost*laborPct/100):null;
 const productionUtility=Math.round(utilities*utilityPct/100);
 const cogs=productionLabor!==null?costs['Bahan laundry']+productionLabor+productionUtility:null;
 const cogsPerKg=cogs!==null&&settings.laundryKg!=null&&settings.laundryKg>0?Math.round(cogs/settings.laundryKg):null;
 const pct=(x:number|null)=>x!==null&&turnover!==null&&turnover>0?x/turnover*100:null;
 return {turnover,incomeSource,ledgerRevenue,payrollCost,payrollNet,payrollComplete,afterPayroll,expenses,operating,costs,reserves,salaryTransactions,targetRent,reserve,available,laborPct,utilityPct,productionLabor,productionUtility,cogs,cogsPerKg,pct};
}
