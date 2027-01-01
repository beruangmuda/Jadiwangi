import type {LedgerEntry,LedgerDraft} from './finance';
import {expenseCategories,isExpenseCategory} from './expenseCategories.ts';
export const ledgerCategories:{income:string[];expense:readonly string[]}={income:['Laundry kiloan','Laundry satuan','Antar jemput','Lainnya'],expense:expenseCategories};
export const ledgerMethods=[['cash','Tunai'],['qris','QRIS'],['transfer','Transfer'],['other','Lainnya']] as const;
export type LedgerChanges=Omit<LedgerDraft,'client_id'>;
export function ledgerChanges(row:LedgerEntry):LedgerChanges {
 const {business_date,kind,category,amount,method,note}=row;
 return {business_date,kind,category,amount,method,note};
}
export function validateLedgerChanges(change:LedgerChanges,today:string){
 const date=change.business_date,parsed=new Date(date+'T12:00:00Z');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parsed.valueOf())||parsed.toISOString().slice(0,10)!==date||date<'1900-01-01'||date>today)throw Error('Tanggal transaksi tidak valid.');
 if(!Number.isSafeInteger(change.amount)||change.amount<=0)throw Error('Nominal harus lebih dari Rp0.');
 if(!['income','expense'].includes(change.kind)||!change.category.trim()||change.category.trim().length>80)throw Error('Kategori transaksi tidak valid.');
 if(change.kind==='expense'&&!isExpenseCategory(change.category))throw Error('Pilih salah satu dari '+expenseCategories.length+' kategori pengeluaran.');
 if(!ledgerMethods.some(([v])=>v===change.method)||change.note.length>500)throw Error('Metode atau catatan tidak valid.');
 return {...change,category:change.category.trim(),note:change.note.trim()};
}
export function replaceLedgerRow(rows:LedgerEntry[],id:string,replacement:LedgerEntry|null,todayOnly?:string):LedgerEntry[]{
 const next=rows.filter(r=>r.id!==id);
 if(replacement&&(!todayOnly||replacement.business_date===todayOnly))next.push(replacement);
 return next.sort((a,b)=>b.business_date.localeCompare(a.business_date)||b.id.localeCompare(a.id));
}
