import type {LedgerEntry} from './finance';
export type ReportRow=LedgerEntry&{outlet_id:string};
export type Period={start:string;end:string;label:string};
export function moveMonth(month:string,step:number){const date=new Date(month+'-01T12:00:00Z');date.setUTCMonth(date.getUTCMonth()+step);return date.toISOString().slice(0,7);}
const fmt=(date:string,options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('id-ID',{...options,timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
export const formatReportDate=(date:string)=>fmt(date,{day:'numeric',month:'short',year:'numeric'});
export function reportPeriod(today:string,mode:'today'|'month',month:string):Period{
 if(mode==='today'){const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+1);return {start:today,end:d.toISOString().slice(0,10),label:formatReportDate(today)};}
 return {start:month+'-01',end:moveMonth(month,1)+'-01',label:fmt(month+'-01',{month:'long',year:'numeric'})};
}
export function summarizeExpenses(rows:ReportRow[],ids:string[],period:Period){
 const allowed=new Set(ids),unique=new Map<string,ReportRow>();
 for(const row of rows)if(row.kind==='expense'&&allowed.has(row.outlet_id)&&row.business_date>=period.start&&row.business_date<period.end)unique.set(row.outlet_id+'|'+row.id,row);
 const items=[...unique.values()].sort((a,b)=>b.business_date.localeCompare(a.business_date)||b.id.localeCompare(a.id));
 const total=items.reduce((sum,r)=>sum+r.amount,0);
 function group(key:(r:ReportRow)=>string){const groups=new Map<string,{key:string;amount:number;count:number}>();for(const row of items){const k=key(row),v=groups.get(k)??{key:k,amount:0,count:0};v.amount+=row.amount;v.count++;groups.set(k,v);}return [...groups.values()].sort((a,b)=>b.amount-a.amount||a.key.localeCompare(b.key));}
 return {items,total,count:items.length,categories:group(r=>r.category),outlets:group(r=>r.outlet_id)};
}
// Honor the server's exact count and actual page size, not just the requested page size.
export async function readAllReportPages<T extends {id:string}>(read:(offset:number,limit:number)=>Promise<{rows:T[];count:number|null}>,pageSize=500):Promise<T[]>{
 const result:T[]=[];let expected:number|null=null;const seen=new Set<string>();
 do{const page=await read(result.length,pageSize);if(page.count===null)throw Error('Jumlah transaksi belum dapat diverifikasi. Muat ulang laporan.');if(expected===null)expected=page.count;else if(expected!==page.count)throw Error('Data berubah saat laporan dimuat. Muat ulang laporan.');
 for(const row of page.rows){if(seen.has(row.id))throw Error('Data berubah saat laporan dimuat. Muat ulang laporan.');seen.add(row.id);result.push(row);}
 if(!page.rows.length&&result.length<expected||result.length>expected)throw Error('Laporan belum lengkap. Muat ulang laporan.');
 }while(result.length<(expected??0));
 return result;
}
