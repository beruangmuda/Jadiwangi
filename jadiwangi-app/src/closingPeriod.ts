import {validateShiftClosings,type ShiftClosing} from './shiftClosing.ts';
import type {ClosingExpense} from './closingEvidence.ts';
export const closingPageSize=25;
export type ClosingSlot=1|2|null;
export type ClosingHeader={id:string;day:string;staffLabel:string;slot:ClosingSlot;startedAt:string|null;closedAt:string|null;orderCount:number|null;kind:'shift'|'daily'};
export type ClosingPage={outletId:string;start:string;end:string;offset:number;count:number;closedCount:number;rows:ClosingHeader[]};
type DailyTotals={turnover:number;income:number;cash:number;qris:number;transactions:number;kg:number;pcs:number;meters:number;pettySpent:number;pettyBalance:number};
export type ClosingDetail={shift:ShiftClosing|null;daily:{closedAt:string;revision:number;totals:DailyTotals}|null;expenses:ClosingExpense[]};
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const n=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const timestamp=(x:unknown):x is string=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const iso=(x:unknown):x is string=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
const fail=():never=>{throw Error('Data closing belum valid. Muat ulang.')};
export const shiftSchedule=(slot:ClosingSlot)=>slot===1?'07.00–15.00':slot===2?'14.00–21.00':null;
export function validateClosingPage(v:unknown,outletId:string,start:string,end:string,offset:number):ClosingPage{
 if(!record(v)||v.outletId!==outletId||v.start!==start||v.end!==end||v.offset!==offset||!n(v.count)||!n(v.closedCount)||v.closedCount>v.count||!Array.isArray(v.rows)||v.rows.length!==Math.min(closingPageSize,Math.max(0,v.count-offset)))return fail();
 const rows=v.rows.map((r):ClosingHeader=>{
  if(!record(r)||typeof r.id!=='string'||!r.id||!iso(r.day)||r.day<start||r.day>end||typeof r.staffLabel!=='string'||!r.staffLabel.trim()||!(r.slot===null||r.slot===1||r.slot===2)||!(r.closedAt===null||timestamp(r.closedAt))||!(r.orderCount===null||n(r.orderCount)))return fail();
  if(r.kind==='daily'){if(r.id!=='daily:'+r.day||r.slot!==null||r.startedAt!==null||!timestamp(r.closedAt)||!n(r.orderCount))return fail();}
  else if(r.kind==='shift'){if(!timestamp(r.startedAt)||(r.closedAt!==null&&Date.parse(r.closedAt)<Date.parse(r.startedAt))||(r.closedAt===null)!==(r.orderCount===null))return fail();}
  else return fail();
  return {id:r.id,day:r.day,staffLabel:r.staffLabel,slot:r.slot,startedAt:r.startedAt as string|null,closedAt:r.closedAt,orderCount:r.orderCount,kind:r.kind};
 });
 if(new Set(rows.map(r=>r.id)).size!==rows.length)return fail();
 return {outletId,start,end,offset,count:v.count,closedCount:v.closedCount,rows};
}
export function validateClosingDetail(v:unknown,outletId:string,day:string,shiftId:string|null):ClosingDetail{
 if(!record(v)||v.outletId!==outletId||v.day!==day||!Array.isArray(v.expenses))return fail();
 let shift:ShiftClosing|null=null,daily:ClosingDetail['daily']=null;
 if(shiftId!==null){shift=validateShiftClosings([v.shift],outletId,day)[0];if(shift.shiftId!==shiftId||v.daily!==null)return fail();}
 else{if(v.shift!==null)return fail();if(v.daily!==null){const d=v.daily;if(!record(d)||d.outletId!==outletId||d.day!==day||!timestamp(d.closedAt)||!n(d.revision)||!record(d.totals))return fail();const t=d.totals;if(!['turnover','income','cash','qris','transactions','kg','pcs','meters','pettySpent','pettyBalance'].every(k=>typeof t[k]==='number'&&Number.isFinite(t[k])))return fail();daily={closedAt:d.closedAt,revision:d.revision,totals:t as DailyTotals};}}
 const expenses=v.expenses.map((e):ClosingExpense=>{
  if(!record(e)||e.outletId!==outletId||e.date!==day||typeof e.id!=='string'||typeof e.note!=='string'||!n(e.amount)||!timestamp(e.createdAt)||!record(e.evidence)||!(e.evidence.storagePath===null||typeof e.evidence.storagePath==='string'&&e.evidence.storagePath.startsWith(outletId+'/'))||!(e.evidence.expiresAt===null||timestamp(e.evidence.expiresAt)))return fail();
  return {id:e.id,outletId,note:e.note,amount:e.amount,date:day,createdAt:e.createdAt,evidence:{storagePath:e.evidence.storagePath??undefined,expiresAt:e.evidence.expiresAt??undefined}};
 });
 if(new Set(expenses.map(e=>e.id)).size!==expenses.length)return fail();
 return {shift,daily,expenses};
}
