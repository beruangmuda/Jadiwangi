export type ProductRankRow={label:string;orders:number;priorOrders?:number|null};
export type BusySlot={slot:number;orders:number};
export type ProductPeriod={outletId:string;start:string;end:string;checkedAt:string;periodOrders:number;lifetimeOrders:number;periodArchive:number;periodPos:number;lifetimeArchive:number;lifetimePos:number;withheldPeriod:number;withheldLifetime:number;firstDate:string|null;lastDate:string|null;unknownTime:number;priorAvailable:boolean;priorStart:string;priorEnd:string;period:ProductRankRow[];overall:ProductRankRow[];weekdays:BusySlot[];hours:BusySlot[]};
const n=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const iso=(x:unknown):x is string=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
const fail=():never=>{throw Error('Laporan produk belum valid.')};
function ranks(rows:unknown,max:number,prior:boolean):rows is ProductRankRow[]{
 return Array.isArray(rows)&&rows.length<=50&&rows.every((x,i)=>x&&typeof x.label==='string'&&x.label.trim().length>0&&n(x.orders)&&x.orders>0&&x.orders<=max&&(i===0||rows[i-1].orders>=x.orders)&&(!prior||x.priorOrders===null||n(x.priorOrders)))&&new Set(rows.map(x=>x.label)).size===rows.length;
}
function slots(rows:unknown,from:number,to:number,total:number):rows is BusySlot[]{
 return Array.isArray(rows)&&rows.length===to-from+1&&rows.every((x,i)=>x&&x.slot===from+i&&n(x.orders))&&rows.reduce((s,x)=>s+x.orders,0)===total;
}
export function validateProductPeriod(raw:unknown,outlet:string,start:string,end:string):ProductPeriod{
 const v=raw as ProductPeriod;
 if(!v||v.outletId!==outlet||v.start!==start||v.end!==end||!Number.isFinite(Date.parse(v.checkedAt))||
 ![v.periodOrders,v.lifetimeOrders,v.periodArchive,v.periodPos,v.lifetimeArchive,v.lifetimePos,v.withheldPeriod,v.withheldLifetime,v.unknownTime].every(n)||
 v.periodOrders!==v.periodArchive+v.periodPos||v.lifetimeOrders!==v.lifetimeArchive+v.lifetimePos||v.periodOrders>v.lifetimeOrders||v.withheldPeriod>v.withheldLifetime||v.unknownTime>v.periodOrders||
 !(v.firstDate===null||iso(v.firstDate))||!(v.lastDate===null||iso(v.lastDate))||typeof v.priorAvailable!=='boolean'||!iso(v.priorStart)||!iso(v.priorEnd)||
 !ranks(v.period,v.periodOrders,true)||!ranks(v.overall,v.lifetimeOrders,false)||!slots(v.weekdays,1,7,v.periodOrders)||!slots(v.hours,0,23,v.periodOrders-v.unknownTime))return fail();
 return v;
}
export const dayNames=['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu','Minggu'];
export function peakSlots(rows:readonly BusySlot[]):BusySlot[]{
 const max=Math.max(0,...rows.map(x=>x.orders));return max>0?rows.filter(x=>x.orders===max):[];
}
export function activeHours(rows:readonly BusySlot[]):BusySlot[]{
 const first=rows.findIndex(x=>x.orders>0);let last=rows.length-1;while(last>=0&&rows[last].orders===0)last--;return first<0?[]:rows.slice(first,last+1);
}
export const hourLabel=(h:number)=>String(h).padStart(2,'0')+'.00–'+String((h+1)%24).padStart(2,'0')+'.00';
