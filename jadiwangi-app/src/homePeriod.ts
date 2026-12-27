import {resolvePosPeriod,type PeriodSelection,type PosPeriod} from './posPeriod.ts';
import {shiftReportDate} from './expenseReport.ts';
import type {LedgerEntry} from './finance.ts';
import type {PosTransaction} from './liveReports.ts';

export const HOME_PERIOD_OPTIONS=[{value:'today',label:'Hari ini'},{value:'month',label:'Bulan ini'},{value:'range',label:'Rentang waktu'}] as const;
export type HomeMode=typeof HOME_PERIOD_OPTIONS[number]['value'];
export type HomeSelection=PeriodSelection & {mode:HomeMode};
export function homePeriod(today:string,selection:HomeSelection){
 const period=resolvePosPeriod(today,selection);
 return {...period,endExclusive:shiftReportDate(period.end,1)};
}
export function homeExpenses(rows:readonly LedgerEntry[],start:string,end:string){
 return rows.filter(r=>r.kind==='expense'&&r.business_date>=start&&r.business_date<=end).sort((a,b)=>b.business_date.localeCompare(a.business_date));
}
// The existing owner-only period RPC paginates orders (not payments) in descending order.
// Verify count and outstanding subtotal across pages rather than reporting incomplete debt.
export async function loadOutstandingNotes(read:(offset:number)=>Promise<PosPeriod>,first?:PosPeriod,active=()=>true){
 const page=first??await read(0);
 const expected=page.counts.orders,amount=page.financial.outstanding;
 if(!Number.isSafeInteger(expected)||expected<0||!Number.isSafeInteger(amount)||amount<0||page.offset!==0)throw Error('Data nota belum valid.');
 const seen=new Set<string>(),notes:PosTransaction[]=[];
 let next=page;
 for(;;){
  if(!active())throw Error('Permintaan dibatalkan.');
  if(next.outletId!==page.outletId||next.start!==page.start||next.end!==page.end||next.counts.orders!==expected||next.financial.outstanding!==amount||next.offset!==seen.size)throw Error('Data berubah saat dimuat. Coba lagi.');
  for(const note of next.transactions){
   if(seen.has(note.id)||!Number.isSafeInteger(note.total)||note.total<0||note.status==='CANCELLED')throw Error('Data nota berubah saat dimuat. Coba lagi.');
   seen.add(note.id);
   if(note.payment!=='PAID')notes.push(note);
  }
  if(seen.size===expected)break;
  if(seen.size>expected||!next.transactions.length)throw Error('Daftar nota belum lengkap. Coba lagi.');
  next=await read(seen.size);
 }
 if(notes.reduce((sum,n)=>sum+n.total,0)!==amount)throw Error('Total nota belum cocok. Coba lagi.');
 return {notes,amount};
}
