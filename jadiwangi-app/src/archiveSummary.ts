export type ArchiveTotals={orders:number;linkedOrders:number;unlinkedOrders:number;customers:number;net:number;received:number;outstanding:number;kg:number;pcs:number;meters:number};
export type ArchiveSummary={outletId:string;start:string;end:string;coverage:{months:number;firstMonth:string|null;lastMonth:string|null};totals:ArchiveTotals;customerStats:{repeatCustomers:number;oneTimeCustomers:number;lifetimeLoyalCustomers:number};topCustomers:{name:string;lastFour:string;orders:number;net:number;paid:number;lastOrderAt:string}[];topProducts:{label:string;unit:'kg'|'pcs'|'m';quantity:number;orders:number}[];months:{month:string;orders:number;net:number;received:number;outstanding:number}[]};
const rec=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const count=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
const qty=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const money=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x);
const str=(x:unknown):x is string=>typeof x==='string'&&x.length>0;
const month=(x:unknown):x is string=>typeof x==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(x);
const date=(x:unknown):x is string=>str(x)&&Number.isFinite(Date.parse(x));
const fail=():never=>{throw Error('Data arsip belum valid.')};
export function validateArchiveSummary(v:unknown,outletId:string,start:string,end:string):ArchiveSummary{
 if(!rec(v)||v.outletId!==outletId||v.start!==start||v.end!==end||!rec(v.coverage)||!rec(v.totals)||!rec(v.customerStats)||!Array.isArray(v.topCustomers)||!Array.isArray(v.topProducts)||!Array.isArray(v.months))return fail();
 const c=v.coverage,t=v.totals,s=v.customerStats;
 if(!count(c.months)||!(c.firstMonth===null||month(c.firstMonth))||!(c.lastMonth===null||month(c.lastMonth))||
 !count(t.orders)||!count(t.linkedOrders)||!count(t.unlinkedOrders)||!count(t.customers)||!money(t.net)||!money(t.received)||!money(t.outstanding)||!qty(t.kg)||!qty(t.pcs)||!qty(t.meters)||t.linkedOrders+t.unlinkedOrders!==t.orders||
 !count(s.repeatCustomers)||!count(s.oneTimeCustomers)||!count(s.lifetimeLoyalCustomers))return fail();
 const topCustomers=v.topCustomers.map(x=>{
  if(!rec(x)||!str(x.phone)||!str(x.name)||!count(x.orders)||!money(x.net)||!money(x.paid)||!date(x.lastOrderAt))return fail();
  // No full customer phone retained in UI state or output.
  return {name:x.name,lastFour:x.phone.slice(-4),orders:x.orders,net:x.net,paid:x.paid,lastOrderAt:x.lastOrderAt};
 });
 const topProducts=v.topProducts.map(x=>{
  if(!rec(x)||!str(x.label)||!(x.unit==='kg'||x.unit==='pcs'||x.unit==='m')||!qty(x.quantity)||!count(x.orders))return fail();
  return {label:x.label,unit:x.unit,quantity:x.quantity,orders:x.orders} as ArchiveSummary['topProducts'][number];
 });
 const months=v.months.map(x=>{
  if(!rec(x)||!month(x.month)||x.month<start.slice(0,7)||x.month>end.slice(0,7)||!count(x.orders)||!money(x.net)||!money(x.received)||!money(x.outstanding))return fail();
  return {month:x.month,orders:x.orders,net:x.net,received:x.received,outstanding:x.outstanding};
 });
 if(new Set(months.map(x=>x.month)).size!==months.length||c.months!==months.length||months.reduce((a,b)=>a+b.orders,0)!==t.orders||months.reduce((a,b)=>a+b.net,0)!==t.net||months.reduce((a,b)=>a+b.received,0)!==t.received||months.reduce((a,b)=>a+b.outstanding,0)!==t.outstanding)return fail();
 return {outletId,start,end,coverage:{months:c.months,firstMonth:c.firstMonth,lastMonth:c.lastMonth},totals:{orders:t.orders,linkedOrders:t.linkedOrders,unlinkedOrders:t.unlinkedOrders,customers:t.customers,net:t.net,received:t.received,outstanding:t.outstanding,kg:t.kg,pcs:t.pcs,meters:t.meters},customerStats:{repeatCustomers:s.repeatCustomers,oneTimeCustomers:s.oneTimeCustomers,lifetimeLoyalCustomers:s.lifetimeLoyalCustomers},topCustomers,topProducts,months};
}
