export type ArchiveMonthTotal={month:string;count:number;turnover:number;paid:number;outstanding:number;withheld:number};
export type ArchivePeriodNote={key:string;number:string;customer:string;createdAt:string;day:string;net:number;paid:number;outstanding:number;status:string|null};
export type ArchivePeriod={outletId:string;start:string;end:string;offset:number|null;checkedAt:string;count:number;withheld:number;turnover:number;paid:number;outstanding:number;kg:number;pcs:number;meters:number;months:ArchiveMonthTotal[];reviewedMonths:string[];notes:ArchivePeriodNote[]};
export type ArchiveNoteDetail={outletId:string;key:string;number:string;createdAt:string;billed:number;discount:number;net:number;paid:number;outstanding:number;items:{label:string;quantity:number;unit:string}[]};
export const archivePageSize=25;
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const n=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const q=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const str=(v:unknown):v is string=>typeof v==='string'&&v.length>0;
const timestamp=(v:unknown):v is string=>str(v)&&Number.isFinite(Date.parse(v));
const key=(v:unknown):v is string=>str(v)&&/^archive:\d{4}-\d{2}-01:\d{1,9}$/.test(v);
const fail=():never=>{throw Error('Data nota arsip belum valid.')};
export function validateArchivePeriod(v:unknown,outletId:string,start:string,end:string,offset:number|null):ArchivePeriod{
 if(!rec(v)||v.outletId!==outletId||v.start!==start||v.end!==end||v.offset!==offset||!timestamp(v.checkedAt)||!n(v.count)||!n(v.withheld)||!n(v.turnover)||!n(v.paid)||!n(v.outstanding)||!q(v.kg)||!q(v.pcs)||!q(v.meters)||!Array.isArray(v.months)||!Array.isArray(v.reviewedMonths)||!Array.isArray(v.notes)||v.notes.length!==(offset===null?0:Math.min(archivePageSize,Math.max(0,v.count-offset))))return fail();
 const months=v.months.map((m):ArchiveMonthTotal=>{if(!rec(m)||!str(m.month)||!/^\d{4}-\d{2}$/.test(m.month)||m.month<start.slice(0,7)||m.month>end.slice(0,7)||!n(m.count)||!n(m.turnover)||!n(m.paid)||!n(m.outstanding)||!n(m.withheld))return fail();return {month:m.month,count:m.count,turnover:m.turnover,paid:m.paid,outstanding:m.outstanding,withheld:m.withheld}});
 const reviewedMonths=v.reviewedMonths.map(m=>{if(!str(m)||!/^\d{4}-\d{2}$/.test(m)||m<start.slice(0,7)||m>end.slice(0,7))return fail();return m});if(new Set(reviewedMonths).size!==reviewedMonths.length)return fail();
 const notes=v.notes.map((r):ArchivePeriodNote=>{if(!rec(r)||!key(r.key)||!str(r.number)||!str(r.customer)||!timestamp(r.createdAt)||!str(r.day)||r.day<start||r.day>end||!n(r.net)||!n(r.paid)||!n(r.outstanding)||!(r.status===null||typeof r.status==='string'))return fail();return {key:r.key,number:r.number,customer:r.customer,createdAt:r.createdAt,day:r.day,net:r.net,paid:r.paid,outstanding:r.outstanding,status:r.status}});
 if(new Set(months.map(m=>m.month)).size!==months.length||new Set(notes.map(m=>m.key)).size!==notes.length||months.reduce((a,m)=>a+m.count,0)!==v.count||months.reduce((a,m)=>a+m.withheld,0)!==v.withheld||months.reduce((a,m)=>a+m.turnover,0)!==v.turnover||months.reduce((a,m)=>a+m.paid,0)!==v.paid||months.reduce((a,m)=>a+m.outstanding,0)!==v.outstanding)return fail();
 return {outletId,start,end,offset,checkedAt:v.checkedAt,count:v.count,withheld:v.withheld,turnover:v.turnover,paid:v.paid,outstanding:v.outstanding,kg:v.kg,pcs:v.pcs,meters:v.meters,months,reviewedMonths,notes};
}
export function validateArchiveNoteDetail(v:unknown,outletId:string,noteKey:string):ArchiveNoteDetail{
 if(!rec(v)||v.outletId!==outletId||v.key!==noteKey||!key(v.key)||!str(v.number)||!timestamp(v.createdAt)||!n(v.billed)||!n(v.discount)||!n(v.net)||v.billed-v.discount!==v.net||!n(v.paid)||!n(v.outstanding)||!Array.isArray(v.items))return fail();
 const items=v.items.map((i)=>{if(!rec(i)||!str(i.label)||!q(i.quantity)||!str(i.unit))return fail();return {label:i.label,quantity:i.quantity,unit:i.unit}});
 return {outletId,key:v.key,number:v.number,createdAt:v.createdAt,billed:v.billed,discount:v.discount,net:v.net,paid:v.paid,outstanding:v.outstanding,items};
}
