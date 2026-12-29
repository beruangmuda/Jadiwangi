export type CustomerRankRow={key:string;name:string;lastFour:string;orders?:number;repeatOrders?:number;spending:number;paidNotes:number;loyal:boolean;priorSpending?:number|null};
export type CustomerPeriod={outletId:string;start:string;end:string;checkedAt:string;withheldPeriod:number;withheldLifetime:number;unlinkedPeriod:number;loyalCount:number;priorAvailable:boolean;repeat:CustomerRankRow[];spending:CustomerRankRow[];loyal:CustomerRankRow[]};
export type CustomerSpendNote={receiptKey:string;source:'pos'|'archive';number:string;createdAt:string;paidAt:string|null;spendDay:string;amount:number;noteTotal:number;payment:string;method:string|null};
export type CustomerNotesPage={outletId:string;key:string;start:string;end:string;offset:number;count:number;total:number;notes:CustomerSpendNote[]};
export type CustomerSpendItem={label:string;actual:number;unit:string;amount:number|null;price?:number|null;billable?:number;speed?:string|null;dettol?:boolean;addonPrice?:number|null;softener?:boolean;softenerPrice?:number|null};
export type CustomerNoteDetail={outletId:string;key:string;receiptKey:string;source:'pos'|'archive';number:string;createdAt:string;paidAt:string|null;amount:number;noteTotal:number;payment:string;method:string|null;orderId:string|null;paymentSource:string|null;items:CustomerSpendItem[]};
const n=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const money=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x);
const str=(x:unknown):x is string=>typeof x==='string'&&x.length>0;
const date=(x:unknown):x is string=>str(x)&&Number.isFinite(Date.parse(x));
const key=(x:unknown)=>str(x)&&/^[0-9a-f]{32}$/.test(x);
const fail=():never=>{throw Error('Data laporan pelanggan belum valid.')};
function ranking(rows:unknown,kind:'repeat'|'spending'|'loyal'):rows is CustomerRankRow[]{
 return Array.isArray(rows)&&rows.length<=(kind==='loyal'?100:50)&&new Set(rows.map(x=>x?.key)).size===rows.length&&rows.every(x=>x&&key(x.key)&&str(x.name)&&/^\d{4}$/.test(x.lastFour)&&money(x.spending)&&n(x.paidNotes)&&typeof x.loyal==='boolean'&&(kind==='loyal'?x.loyal===true&&x.spending>10000000:n(x.orders)&&n(x.repeatOrders)&&x.repeatOrders<=x.orders&&(kind==='repeat'?x.repeatOrders>0:x.spending>0&&x.paidNotes>0))&&(x.priorSpending===undefined||x.priorSpending===null||money(x.priorSpending)));
}
export function validateCustomerPeriod(raw:unknown,outlet:string,start:string,end:string):CustomerPeriod{
 const v=raw as CustomerPeriod;if(!v||v.outletId!==outlet||v.start!==start||v.end!==end||!date(v.checkedAt)||![v.withheldPeriod,v.withheldLifetime,v.unlinkedPeriod,v.loyalCount].every(n)||v.withheldPeriod>v.withheldLifetime||typeof v.priorAvailable!=='boolean'||!ranking(v.repeat,'repeat')||!ranking(v.spending,'spending')||!ranking(v.loyal,'loyal')||v.loyal.length>v.loyalCount)return fail();return v;
}
function validNote(x:any){return x&&str(x.receiptKey)&&['pos','archive'].includes(x.source)&&str(x.number)&&date(x.createdAt)&&(x.paidAt===null||date(x.paidAt))&&str(x.payment)&&money(x.amount)&&x.amount!==0&&money(x.noteTotal)&&(x.source==='archive'?x.method===null&&x.paidAt===null:['cash','qris'].includes(x.method)&&date(x.paidAt)&&x.payment==='PAID');}
export function validateCustomerNotes(raw:unknown,outlet:string,customerKey:string,start:string,end:string,offset:number):CustomerNotesPage{
 const v=raw as CustomerNotesPage;if(!v||v.outletId!==outlet||v.key!==customerKey||v.start!==start||v.end!==end||v.offset!==offset||!n(v.count)||!money(v.total)||!Array.isArray(v.notes)||v.notes.length>25||v.notes.length!==Math.min(25,Math.max(0,v.count-offset))||new Set(v.notes.map(x=>x.receiptKey)).size!==v.notes.length||v.notes.some(x=>!validNote(x)||!str(x.spendDay)||x.spendDay<start||x.spendDay>end)||(offset===0&&v.count<=25&&v.notes.reduce((a,b)=>a+b.amount,0)!==v.total))return fail();return v;
}
export function validateCustomerNoteDetail(raw:unknown,outlet:string,customerKey:string,receipt:string):CustomerNoteDetail{
 const v=raw as CustomerNoteDetail;if(!v||v.outletId!==outlet||v.key!==customerKey||v.receiptKey!==receipt||!validNote(v)||(v.source==='pos'?!str(v.orderId):v.orderId!==null)||!Array.isArray(v.items)||v.items.some(i=>!i||!str(i.label)||typeof i.actual!=='number'||!Number.isFinite(i.actual)||i.actual<0||!str(i.unit)||(i.amount!==null&&!money(i.amount))||(i.price!=null&&!money(i.price))||(v.source==='archive'&&(i.amount!==null||i.price!=null))))return fail();return v;
}
export const customerPageSize=25;
