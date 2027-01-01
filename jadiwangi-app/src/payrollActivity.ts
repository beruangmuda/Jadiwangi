import type {PayrollInput} from './payroll.ts';
export type PayrollActivity={outletId:string;employeeKey:string;month:string;linked:boolean;recordedDays:number;morningDays:number;deliveryTrips:number|null;lateCount:number|null;deliveryNotes:number;unassignedTrips:number;checkedAt:string};
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const nullableInteger=(v:unknown):v is number|null=>v===null||integer(v);
export function validatePayrollActivity(value:unknown,outletId:string,employeeKey:string,month:string):PayrollActivity{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Data kehadiran dan antar jemput belum valid.');
 const v=value as Record<string,unknown>;
 if(v.outletId!==outletId||v.employeeKey!==employeeKey||v.month!==month||typeof v.linked!=='boolean'||!integer(v.recordedDays)||!integer(v.morningDays)||v.morningDays>v.recordedDays||!nullableInteger(v.deliveryTrips)||!nullableInteger(v.lateCount)||v.lateCount!==null&&v.lateCount>v.morningDays||!integer(v.deliveryNotes)||!integer(v.unassignedTrips)||v.deliveryTrips!==null&&(v.deliveryTrips<v.deliveryNotes||v.deliveryTrips>v.deliveryNotes*2)||!v.linked&&(v.deliveryTrips!==null||v.lateCount!==null)||typeof v.checkedAt!=='string'||!Number.isFinite(Date.parse(v.checkedAt)))throw Error('Data kehadiran dan antar jemput belum valid.');
 return v as PayrollActivity;
}
export function applyPayrollActivity(input:PayrollInput,activity:PayrollActivity,deliveryEnabled:boolean,edited:ReadonlySet<keyof PayrollInput>=new Set()):PayrollInput{
 if(!activity.linked)return input;
 const out={...input};
 if(deliveryEnabled&&!edited.has('deliveryTrips')&&activity.deliveryTrips!==null)out.deliveryTrips=activity.deliveryTrips;
 if(!edited.has('lateCount')&&activity.lateCount!==null)out.lateCount=activity.lateCount;
 // Monetary deduction is intentionally owner-entered until an explicit rate is agreed.
 return out;
}

export type PayrollActivityKind='trips'|'attendance';
export const payrollActivityPageSize=25;
type ActivityDetailBase={outletId:string;employeeKey:string;month:string;offset:number;count:number};
export type DeliveryActivityNote={id:string;day:string;number:string;mode:'pickup'|'delivery'|'roundtrip';trips:number;employee:string};
export type AttendanceActivityRow={id:string;day:string;slot:1|2;startedAt:string;employee:string;state:'shift2'|'repeat'|'late'|'on_time'};
export type PayrollActivityDetail=ActivityDetailBase&({kind:'trips';totalTrips:number;rows:DeliveryActivityNote[]}|{kind:'attendance';lateCount:number;rows:AttendanceActivityRow[]});
export function validatePayrollActivityDetail(value:unknown,outletId:string,employeeKey:string,month:string,kind:PayrollActivityKind,offset:number):PayrollActivityDetail{
 const fail=()=>{throw Error('Rincian Data POS belum valid.');};
 if(!value||typeof value!=='object'||Array.isArray(value))return fail();
 const v=value as Record<string,unknown>;
 if(v.outletId!==outletId||v.employeeKey!==employeeKey||v.month!==month||v.kind!==kind||v.offset!==offset||!integer(v.count)||!Array.isArray(v.rows)||v.rows.length!==Math.min(payrollActivityPageSize,Math.max(0,v.count-offset)))return fail();
 const ids=new Set<string>();
 for(const x of v.rows){
  if(!x||typeof x!=='object'||typeof x.id!=='string'||!x.id||ids.has(x.id)||typeof x.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x.day)||!x.day.startsWith(month+'-')||typeof x.employee!=='string'||!x.employee.trim())return fail();
  ids.add(x.id);
  if(kind==='trips'){
   if(typeof x.number!=='string'||!x.number||!['pickup','delivery','roundtrip'].includes(x.mode)||x.trips!==(x.mode==='roundtrip'?2:1))return fail();
  }else if((x.slot!==1&&x.slot!==2)||typeof x.startedAt!=='string'||!Number.isFinite(Date.parse(x.startedAt))||!['shift2','repeat','late','on_time'].includes(x.state)||(x.slot===2)!==(x.state==='shift2'))return fail();
 }
 if(kind==='trips'){
  if(!integer(v.totalTrips)||v.totalTrips<v.count||v.totalTrips>v.count*2||offset===0&&v.count===v.rows.length&&v.rows.reduce((sum,x)=>sum+x.trips,0)!==v.totalTrips)return fail();
 }else if(!integer(v.lateCount)||v.lateCount>v.count||offset===0&&v.count===v.rows.length&&v.rows.filter(x=>x.state==='late').length!==v.lateCount)return fail();
 return v as PayrollActivityDetail;
}
