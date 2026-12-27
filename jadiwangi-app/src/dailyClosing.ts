export type ClosingOrderRef={orderId:string;number:string|null;customer:string|null};
export type ClosingHandover=ClosingOrderRef&{paid:boolean;method?:string|null;deliveryMode:'none'|'pickup'|'delivery'|'roundtrip'|null};
export type DailyClosing={
 outletId:string;day:string;reportedAt:string;staffLabel:string;revision:number;
 customerCount:number|null;orderCount:number;paidCount:number;cashCount:number;qrisCount:number;otherPaidCount:number;ownerInternalCount?:number;unpaidCount:number;unpaid:ClosingOrderRef[];
 handoverCount:number;handovers:ClosingHandover[];
};
const count=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const stringOrNull=(v:unknown):v is string|null=>v===null||typeof v==='string';
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
function orderRef(v:unknown):ClosingOrderRef{
 if(!record(v)||typeof v.orderId!=='string'||!v.orderId||!stringOrNull(v.number)||!stringOrNull(v.customer))throw Error('Rincian closing belum valid.');
 // Retain only fields required for this Owner report, never phone or order value.
 return {orderId:v.orderId,number:v.number,customer:v.customer};
}
export function validateDailyClosing(v:unknown,outletId:string,day:string):DailyClosing|null{
 if(v===null)return null;
 if(!record(v)||v.outletId!==outletId||v.day!==day||typeof v.reportedAt!=='string'||!Number.isFinite(Date.parse(v.reportedAt))||typeof v.staffLabel!=='string'||!v.staffLabel.trim()||
  !count(v.revision)||v.revision<1||!count(v.orderCount)||!count(v.paidCount)||!count(v.cashCount)||!count(v.qrisCount)||!count(v.otherPaidCount)||(v.ownerInternalCount!==undefined&&!count(v.ownerInternalCount))||!count(v.unpaidCount)||!count(v.handoverCount)||
  !(v.customerCount===null||count(v.customerCount)&&v.customerCount<=v.orderCount)||v.paidCount+v.unpaidCount!==v.orderCount||v.cashCount+v.qrisCount+v.otherPaidCount+(typeof v.ownerInternalCount==='number'?v.ownerInternalCount:0)!==v.paidCount||!Array.isArray(v.unpaid)||v.unpaid.length!==v.unpaidCount||!Array.isArray(v.handovers)||v.handovers.length!==v.handoverCount)throw Error('Rincian closing belum valid.');
 const unpaid=v.unpaid.map(orderRef);
 const handovers=v.handovers.map((h):ClosingHandover=>{
  const ref=orderRef(h);
  if(!record(h)||typeof h.paid!=='boolean'||!(h.deliveryMode===null||h.deliveryMode==='none'||h.deliveryMode==='pickup'||h.deliveryMode==='delivery'||h.deliveryMode==='roundtrip'))throw Error('Rincian serah terima belum valid.');
  if(h.method!==undefined&&!stringOrNull(h.method))throw Error('Rincian serah terima belum valid.');
  return {...ref,paid:h.paid,deliveryMode:h.deliveryMode,method:h.method};
 });
 if(new Set(unpaid.map(x=>x.orderId)).size!==unpaid.length||new Set(handovers.map(x=>x.orderId)).size!==handovers.length)throw Error('Rincian closing berulang.');
 return {outletId,day,reportedAt:v.reportedAt,staffLabel:v.staffLabel,revision:v.revision,customerCount:v.customerCount,orderCount:v.orderCount,paidCount:v.paidCount,cashCount:v.cashCount,qrisCount:v.qrisCount,otherPaidCount:v.otherPaidCount,ownerInternalCount:typeof v.ownerInternalCount==='number'?v.ownerInternalCount:0,unpaidCount:v.unpaidCount,unpaid,handoverCount:v.handoverCount,handovers};
}
export function handoverService(mode:ClosingHandover['deliveryMode']){
 return mode==='pickup'?'Jemput':mode==='delivery'?'Antar':mode==='roundtrip'?'Antar jemput':null;
}
