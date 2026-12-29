import type {PosTransaction} from './liveReports';
export type PaymentTiming='upfront'|'pickup'|'before_pickup'|null;
export type ShiftNote=PosTransaction&{paymentTiming:PaymentTiming};
export type ShiftPaymentNote=ShiftNote&{createdInShift:boolean};
export type PaymentGroup='cash'|'qris'|'other';
export type PaymentCounts=Record<PaymentGroup,number>;
export type ShiftClosingReport={orderCount:number;newPaid:PaymentCounts&{ownerInternal?:number};totalPayment:number;cash:number;qris:number;other:number;pettyBalance:number;unpaid:ShiftNote[];payments:ShiftPaymentNote[];internalOrders?:ShiftNote[];handovers:ShiftNote[]};
export type ShiftClosing={shiftId:string;outletId:string;day:string;staffLabel:string;slot?:1|2|null;startedAt:string;closedAt:string|null;report:ShiftClosingReport|null};
export const paymentGroup=(method:string|null):PaymentGroup=>method==='qris'?'qris':method==='cash'?'cash':'other';
export function paymentTimingLabel(timing:PaymentTiming):string|null{
 return timing==='upfront'?'Bayar di Awal':timing==='pickup'?'Bayar saat Pengambilan':timing==='before_pickup'?'Bayar sebelum Pengambilan':null;
}
export function shiftPaymentBreakdown(report:ShiftClosingReport){
 const groups:Record<PaymentGroup,ShiftPaymentNote[]>={cash:[],qris:[],other:[]};
 let priorSettlement=0;
 for(const o of report.payments){groups[paymentGroup(o.method)].push(o);if(!o.createdInShift)priorSettlement+=o.total}
 return {groups,priorSettlement,newPaidTotal:report.newPaid.cash+report.newPaid.qris+report.newPaid.other+(report.newPaid.ownerInternal??0)};
}
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const money=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const qty=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const str=(v:unknown):v is string=>typeof v==='string'&&v.length>0;
const date=(v:unknown):v is string=>str(v)&&Number.isFinite(Date.parse(v));
const optionalString=(v:unknown):v is string|null=>v===null||typeof v==='string';
const timing=(v:unknown):v is PaymentTiming=>v===null||v==='upfront'||v==='pickup'||v==='before_pickup';
const fail=():never=>{throw Error('Rincian shift belum valid.')};
function note(o:unknown):ShiftNote{
 if(!rec(o)||!str(o.id)||!str(o.number)||!str(o.customer)||!date(o.createdAt)||!(o.paidAt===null||date(o.paidAt))||!(o.handedAt===null||date(o.handedAt))||!str(o.status)||!str(o.payment)||!money(o.total)||!optionalString(o.method)||!optionalString(o.paymentSource)||!timing(o.paymentTiming)||!Array.isArray(o.items))return fail();
 if(o.payment==='PAID'&&(!date(o.paidAt)||!str(o.method)))return fail();
 if(o.ownerInternal===true&&o.method!=='owner_internal')return fail();
 if(o.method==='owner_internal'&&o.payment!=='PAID')return fail();
 if(o.payment!=='PAID'&&o.paymentTiming!==null)return fail();
 const items=o.items.map((i):PosTransaction['items'][number]=>{
  if(!rec(i)||!str(i.label)||!qty(i.actual)||!qty(i.billable)||!str(i.unit)||!money(i.amount))return fail();
  return {label:i.label,actual:i.actual,billable:i.billable,unit:i.unit,amount:i.amount,price:money(i.price)?i.price:null,speed:optionalString(i.speed)?i.speed:null,dettol:i.dettol===true,addonPrice:money(i.addonPrice)?i.addonPrice:null,softener:i.softener===true,softenerPrice:money(i.softenerPrice)?i.softenerPrice:null};
 });
 return {id:o.id,number:o.number,customer:o.customer,createdAt:o.createdAt,paidAt:o.paidAt,handedAt:o.handedAt,status:o.status,payment:o.payment,total:o.total,method:o.method,paymentSource:o.paymentSource,paymentTiming:o.paymentTiming,ownerInternal:o.method==='owner_internal',items};
}
function unique<T extends ShiftNote>(result:T[]):T[]{if(new Set(result.map(o=>o.id)).size!==result.length)return fail();return result}
function notes(v:unknown):ShiftNote[]{if(!Array.isArray(v))return fail();return unique(v.map(note))}
function payments(v:unknown):ShiftPaymentNote[]{
 if(!Array.isArray(v))return fail();
 return unique(v.map(x=>{if(!rec(x)||typeof x.createdInShift!=='boolean')return fail();const o=note(x);if(o.payment!=='PAID'||o.method==='owner_internal')return fail();return {...o,createdInShift:x.createdInShift}}));
}
export function validateShiftClosings(v:unknown,outletId:string,day:string):ShiftClosing[]{
 if(!Array.isArray(v))return fail();
 const result=v.map((x):ShiftClosing=>{
  if(!rec(x)||x.outletId!==outletId||x.day!==day||!str(x.shiftId)||!str(x.staffLabel)||!date(x.startedAt)||!(x.closedAt===null||date(x.closedAt))||(x.closedAt===null)!==(x.report===null))return fail();
  let report:null|ShiftClosingReport=null;
  const r=x.report;
  if(r!==null){
   if(!rec(r)||!money(r.orderCount)||!money(r.totalPayment)||!money(r.cash)||!money(r.qris)||!money(r.other)||!money(r.pettyBalance)||r.totalPayment!==r.cash+r.qris+r.other||!date(x.closedAt)||Date.parse(x.closedAt)<Date.parse(x.startedAt)||!rec(r.newPaid)||!money(r.newPaid.cash)||!money(r.newPaid.qris)||!money(r.newPaid.other))return fail();
   const unpaid=notes(r.unpaid),handovers=notes(r.handovers),receipts=payments(r.payments);
   if(r.newPaid.ownerInternal!==undefined&&!money(r.newPaid.ownerInternal))return fail();
   const internalOrders=r.internalOrders===undefined?[]:notes(r.internalOrders);
   const newPaid={cash:r.newPaid.cash,qris:r.newPaid.qris,other:r.newPaid.other,ownerInternal:r.newPaid.ownerInternal??0};
   if(internalOrders.length!==newPaid.ownerInternal||internalOrders.some(o=>o.payment!=='PAID'||o.method!=='owner_internal'))return fail();
   if(unpaid.some(o=>o.payment==='PAID'||o.status==='CANCELLED'||o.status==='HANDED_OVER')||unpaid.length+newPaid.cash+newPaid.qris+newPaid.other+newPaid.ownerInternal!==r.orderCount||handovers.some(o=>o.payment!=='PAID'||o.status!=='HANDED_OVER'||!o.handedAt))return fail();
   const paidTotals:PaymentCounts={cash:0,qris:0,other:0};
   for(const o of receipts)paidTotals[paymentGroup(o.method)]+=o.total;
   if(paidTotals.cash!==r.cash||paidTotals.qris!==r.qris||paidTotals.other!==r.other)return fail();
   if(receipts.some(o=>unpaid.some(u=>u.id===o.id)))return fail();
   report={orderCount:r.orderCount,newPaid,totalPayment:r.totalPayment,cash:r.cash,qris:r.qris,other:r.other,pettyBalance:r.pettyBalance,unpaid,payments:receipts,internalOrders,handovers};
  }
  if(x.slot!==undefined&&x.slot!==null&&x.slot!==1&&x.slot!==2)return fail();
  return {shiftId:x.shiftId,outletId,day,staffLabel:x.staffLabel,...(x.slot!==undefined?{slot:x.slot}:{}),startedAt:x.startedAt,closedAt:x.closedAt,report};
 });
 if(new Set(result.map(s=>s.shiftId)).size!==result.length)return fail();
 return result;
}
