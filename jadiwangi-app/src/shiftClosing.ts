import type {PosTransaction} from './liveReports';
export type ShiftClosingReport={orderCount:number;totalPayment:number;cash:number;qris:number;other:number;pettyBalance:number;deferred:PosTransaction[];handovers:PosTransaction[]};
export type ShiftClosing={shiftId:string;outletId:string;day:string;staffLabel:string;startedAt:string;closedAt:string|null;report:ShiftClosingReport|null};
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const money=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const qty=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const str=(v:unknown):v is string=>typeof v==='string'&&v.length>0;
const date=(v:unknown):v is string=>str(v)&&Number.isFinite(Date.parse(v));
const optionalString=(v:unknown):v is string|null=>v===null||typeof v==='string';
const fail=():never=>{throw Error('Rincian shift belum valid.')};
function notes(v:unknown):PosTransaction[]{
 if(!Array.isArray(v))return fail();
 const result=v.map((o):PosTransaction=>{
  if(!rec(o)||!str(o.id)||!str(o.number)||!str(o.customer)||!date(o.createdAt)||!(o.paidAt===null||date(o.paidAt))||!(o.handedAt===null||date(o.handedAt))||!str(o.status)||!str(o.payment)||!money(o.total)||!optionalString(o.method)||!optionalString(o.paymentSource)||!Array.isArray(o.items))return fail();
  if(o.payment==='PAID'&&(!date(o.paidAt)||!str(o.method)))return fail();
  const items=o.items.map((i):PosTransaction['items'][number]=>{
   if(!rec(i)||!str(i.label)||!qty(i.actual)||!qty(i.billable)||!str(i.unit)||!money(i.amount))return fail();
   return {label:i.label,actual:i.actual,billable:i.billable,unit:i.unit,amount:i.amount,price:money(i.price)?i.price:null,speed:optionalString(i.speed)?i.speed:null,dettol:i.dettol===true,addonPrice:money(i.addonPrice)?i.addonPrice:null,softener:i.softener===true,softenerPrice:money(i.softenerPrice)?i.softenerPrice:null};
  });
  return {id:o.id,number:o.number,customer:o.customer,createdAt:o.createdAt,paidAt:o.paidAt,handedAt:o.handedAt,status:o.status,payment:o.payment,total:o.total,method:o.method,paymentSource:o.paymentSource,items};
 });
 if(new Set(result.map(o=>o.id)).size!==result.length)return fail();
 return result;
}
export function validateShiftClosings(v:unknown,outletId:string,day:string):ShiftClosing[]{
 if(!Array.isArray(v))return fail();
 const result=v.map((x):ShiftClosing=>{
  if(!rec(x)||x.outletId!==outletId||x.day!==day||!str(x.shiftId)||!str(x.staffLabel)||!date(x.startedAt)||!(x.closedAt===null||date(x.closedAt))||(x.closedAt===null)!==(x.report===null))return fail();
  let report:null|ShiftClosingReport=null;
  const r=x.report;
  if(r!==null){
   if(!rec(r)||!money(r.orderCount)||!money(r.totalPayment)||!money(r.cash)||!money(r.qris)||!money(r.other)||!money(r.pettyBalance)||r.totalPayment!==r.cash+r.qris+r.other||!date(x.closedAt)||Date.parse(x.closedAt)<Date.parse(x.startedAt))return fail();
   const deferred=notes(r.deferred),handovers=notes(r.handovers);
   if(deferred.length>r.orderCount||handovers.some(o=>o.payment!=='PAID'||o.status!=='HANDED_OVER'||!o.handedAt))return fail();
   report={orderCount:r.orderCount,totalPayment:r.totalPayment,cash:r.cash,qris:r.qris,other:r.other,pettyBalance:r.pettyBalance,deferred,handovers};
  }
  return {shiftId:x.shiftId,outletId,day,staffLabel:x.staffLabel,startedAt:x.startedAt,closedAt:x.closedAt,report};
 });
 if(new Set(result.map(s=>s.shiftId)).size!==result.length)return fail();
 return result;
}
