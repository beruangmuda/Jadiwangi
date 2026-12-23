import type {LedgerEntry} from './finance';
import {displayLedgerCategory} from './expenseCategories.ts';
export type ReportRow=LedgerEntry&{outlet_id:string};
export type Period={start:string;end:string;label:string};
export type MethodFilter=LedgerEntry['method']|'all';
export function moveMonth(month:string,step:number){const date=new Date(month+'-01T12:00:00Z');date.setUTCMonth(date.getUTCMonth()+step);return date.toISOString().slice(0,7);}
const fmt=(date:string,options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('id-ID',{...options,timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
export const formatReportDate=(date:string)=>fmt(date,{day:'numeric',month:'short',year:'numeric'});
export function shiftReportDate(date:string,days:number){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
export function reportPeriod(today:string,mode:'today'|'yesterday'|'month',month:string):Period{
 if(mode==='today'||mode==='yesterday'){const start=mode==='today'?today:shiftReportDate(today,-1);return {start,end:shiftReportDate(start,1),label:formatReportDate(start)};}
 return {start:month+'-01',end:moveMonth(month,1)+'-01',label:fmt(month+'-01',{month:'long',year:'numeric'})};
}
export function dateInputValue(iso:string){return iso.split('-').reverse().join('-');}
export function formatDateInput(value:string){
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return dateInputValue(value);
 const raw=value.replace(/\D/g,'').slice(0,8);return [raw.slice(0,2),raw.slice(2,4),raw.slice(4)].filter(Boolean).join('-');
}
export function parseReportDate(input:string):string|null{
 const m=/^(\d{2})-(\d{2})-(\d{4})$/.exec(input.trim());if(!m)return null;
 const iso=m[3]+'-'+m[2]+'-'+m[1],dt=new Date(iso+'T12:00:00Z');
 return Number(m[3])>=1900&&!isNaN(dt.valueOf())&&dt.toISOString().slice(0,10)===iso?iso:null;
}
export function customReportPeriod(startInput:string,endInput:string,today:string):Period{
 const start=parseReportDate(startInput),last=parseReportDate(endInput);
 if(!start||!last)throw Error('Masukkan tanggal yang valid (DD-MM-YYYY).');
 if(start>last)throw Error('Tanggal mulai tidak boleh setelah tanggal sampai.');
 if(last>today)throw Error('Tanggal sampai tidak boleh melebihi hari ini.');
 return {start,end:shiftReportDate(last,1),label:start===last?formatReportDate(start):formatReportDate(start)+' – '+formatReportDate(last)};
}
// Monday-first, six complete weeks; null cells are outside the selected month.
export function calendarDays(month:string):(string|null)[]{
 const first=new Date(month+'-01T12:00:00Z'),offset=(first.getUTCDay()+6)%7;
 const last=new Date(first);last.setUTCMonth(last.getUTCMonth()+1);last.setUTCDate(0);
 return Array.from({length:42},(_,i)=>{const day=i-offset+1;return day>0&&day<=last.getUTCDate()?month+'-'+String(day).padStart(2,'0'):null;});
}
export function summarizeExpenses(rows:ReportRow[],ids:string[],period:Period,method:MethodFilter='all'){
 const allowed=new Set(ids),unique=new Map<string,ReportRow>();
 for(const row of rows)if(row.kind==='expense'&&(method==='all'||row.method===method)&&allowed.has(row.outlet_id)&&row.business_date>=period.start&&row.business_date<period.end)unique.set(row.outlet_id+'|'+row.id,row);
 const items=[...unique.values()].sort((a,b)=>b.business_date.localeCompare(a.business_date)||b.id.localeCompare(a.id));
 const total=items.reduce((sum,r)=>sum+r.amount,0);
 function group(key:(r:ReportRow)=>string){const groups=new Map<string,{key:string;amount:number;count:number}>();for(const row of items){const k=key(row),v=groups.get(k)??{key:k,amount:0,count:0};v.amount+=row.amount;v.count++;groups.set(k,v);}return [...groups.values()].sort((a,b)=>b.amount-a.amount||a.key.localeCompare(b.key));}
 return {items,total,count:items.length,categories:group(displayLedgerCategory),outlets:group(r=>r.outlet_id)};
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
