import type {ArchivePeriodNote} from './archivePeriod.ts';
import type {PosTransaction} from './liveReports.ts';
import {financeNoteCount,type FinancePaymentFilter,type PosPeriod} from './posPeriod.ts';
export type UnifiedArchiveNote=ArchivePeriodNote&{reportMethod:'cash'|null;reportDay:string};
export type UnifiedRow={source:'pos';key:string;pos:PosTransaction}|{source:'archive';key:string;archive:UnifiedArchiveNote};
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const n=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const q=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const str=(v:unknown):v is string=>typeof v==='string'&&v.length>0;
const timestamp=(v:unknown):v is string=>str(v)&&Number.isFinite(Date.parse(v));
const fail=():never=>{throw Error('Rekap gabungan POS dan nota belum valid.')};
export function validateUnifiedPeriod(v:unknown,outletId:string,start:string,end:string,kind:'finance'|'transactions',method:FinancePaymentFilter,offset:number):PosPeriod{
 if(!rec(v)||v.outletId!==outletId||v.start!==start||v.end!==end||v.kind!==kind||v.method!==method||v.offset!==offset||!timestamp(v.checkedAt)||!n(v.totalNotes)||!n(v.archiveCount)||!n(v.withheldArchive)||!n(v.archivePaid)||!rec(v.financial)||!rec(v.counts)||!Array.isArray(v.rows)||v.rows.length!==Math.min(25,Math.max(0,v.totalNotes-offset)))return fail();
 const f=v.financial as PosPeriod['financial'],counts=v.counts as PosPeriod['counts'];
 if(![f.turnover,f.received,f.cash,f.qris,f.cashCount,f.qrisCount,f.payments,f.outstanding,f.ownerInternalCount,f.ownerInternalValue,f.pettySpent,f.pettyCount,counts.orders].every(n)||![counts.kg,counts.pcs,counts.meters].every(q)||f.received!==f.cash+f.qris||f.payments!==f.cashCount!+f.qrisCount!||v.archivePaid>f.cash||v.archiveCount>counts.orders||v.totalNotes!==(kind==='finance'?financeNoteCount(f,method):counts.orders))return fail();
 const rows=v.rows.map((row):UnifiedRow=>{
  if(!rec(row)||!str(row.key))return fail();
  if(row.source==='archive'){
   const a=row.archive;
   if(!rec(a)||a.key!==row.key||!/^archive:\d{4}-\d{2}-01:\d{1,9}$/.test(row.key)||!str(a.number)||!str(a.customer)||!timestamp(a.createdAt)||!str(a.day)||a.day<start||a.day>end||a.reportDay!==a.day||!n(a.net)||!n(a.paid)||!n(a.outstanding)||!(a.status===null||typeof a.status==='string')||a.reportMethod!==(a.paid>0?'cash':null)||(kind==='finance'&&(a.reportMethod!=='cash'||(method!=='all'&&method!=='cash'))))return fail();
   return {source:'archive',key:row.key,archive:{key:row.key,number:a.number,customer:a.customer,createdAt:a.createdAt,day:a.day,net:a.net,paid:a.paid,outstanding:a.outstanding,status:a.status,reportMethod:a.reportMethod as 'cash'|null,reportDay:a.day}};
  }
  if(row.source==='pos'){
   const o=row.pos;
   if(!rec(o)||!str(o.id)||row.key!=='pos:'+o.id||!str(o.number)||!str(o.customer)||!timestamp(o.createdAt)||!str(o.payment)||!str(o.status)||!n(o.total)||!Array.isArray(o.items)||o.items.some(i=>!rec(i)||!str(i.label)||!q(i.actual)||!q(i.billable)||!str(i.unit)||!n(i.amount)))return fail();
   if(kind==='finance'&&(o.payment!=='PAID'||!(o.method==='cash'||o.method==='qris'||o.method==='owner_internal')||(method!=='all'&&o.method!==method)||(o.method==='owner_internal'?(o.ownerInternal!==true||o.orderInPeriod!==true):o.paidInPeriod!==true)))return fail();
   return {source:'pos',key:row.key,pos:o as unknown as PosTransaction};
  }
  return fail();
 });
 if(new Set(rows.map(r=>r.key)).size!==rows.length)return fail();
 const pos=rows.flatMap(r=>r.source==='pos'?[r.pos]:[]);
 return {outletId,start,end,offset,checkedAt:v.checkedAt,financial:f,counts,transactions:pos,financeTransactions:kind==='finance'?pos:undefined,financeTransactionCount:kind==='finance'?v.totalNotes:undefined,paymentMethod:method,unifiedRows:rows,unifiedNoteCount:v.totalNotes,archiveCount:v.archiveCount,archivePaid:v.archivePaid,withheldArchive:v.withheldArchive};
}
