import {localDay} from './domain.ts';
export type ShiftSlot=1|2;
export type OperationalShift={shiftId:string;day:string;startedAt:string;closedAt?:string;slot?:ShiftSlot|null};
export const shiftSchedule=(slot:ShiftSlot)=>slot===1?'07.00–15.00':'14.00–21.00';
export type ShiftGuard={expectedShiftId:string;expectedDay:string};
export const shiftMutationActions=['checkout_prepare','checkout_finalize','order','qris_static','create','start_ironing','expense'] as const;
export function requiresShift(action:string){return (shiftMutationActions as readonly string[]).includes(action)}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function timestamp(v:unknown):v is string{return typeof v==='string'&&Number.isFinite(Date.parse(v))}
export function validateShiftMetadata(value:unknown,expectedDay:string,closed=false,expectedId?:string):OperationalShift{
 const v=value as Partial<OperationalShift>|null;
 if(!v||typeof v.shiftId!=='string'||!uuid.test(v.shiftId)||v.day!==expectedDay||!timestamp(v.startedAt)||localDay(v.startedAt)!==expectedDay||(expectedId!==undefined&&v.shiftId!==expectedId))throw Error('Data shift tidak sesuai outlet/hari kerja. Muat ulang.');
 if(closed){if(!timestamp(v.closedAt)||Date.parse(v.closedAt)<Date.parse(v.startedAt))throw Error('Closing shift belum terkonfirmasi. Coba simpan ulang.');}
 else if(v.closedAt!=null)throw Error('Shift aktif tidak tersedia. Muat ulang.');
 if(v.slot!==undefined&&v.slot!==null&&v.slot!==1&&v.slot!==2)throw Error('Pilihan shift tidak valid.');
 // Whitelist metadata: employee client never retains owner-only payment or report values.
 return {shiftId:v.shiftId,day:v.day,startedAt:v.startedAt,...(v.slot!==undefined?{slot:v.slot}:{}),...(closed?{closedAt:v.closedAt}:{} )};
}
export function assertShiftDay(day:string,at:string|Date=new Date()){
 if(localDay(at)!==day)throw Error('Hari sudah berganti. Periksa kembali transaksi hari ini.');
}
export function guardedMutationData(action:string,data:object,guard?:ShiftGuard,at:string|Date=new Date()){
 if(!requiresShift(action))return data;
 if(!guard||!uuid.test(guard.expectedShiftId))throw Error('Shift belum siap. Muat ulang sebelum transaksi.');
 assertShiftDay(guard.expectedDay,at);
 return {...data,expectedShiftId:guard.expectedShiftId,expectedDay:guard.expectedDay};
}
type Dependencies={start:(outlet:string,day:string)=>Promise<OperationalShift>;close:(outlet:string,shiftId:string,day:string)=>Promise<OperationalShift>;clock?:()=>Date};
export function createShiftLifecycle({start,close,clock=()=>new Date()}:Dependencies){
 const known=new Map<string,OperationalShift>(),starting=new Map<string,Promise<OperationalShift>>(),closing=new Map<string,Promise<OperationalShift>>();
 const key=(outlet:string,day:string)=>outlet+'|'+day;
 const current=(outlet:string,day:string)=>known.get(key(outlet,day));
 function adopt(outlet:string,day:string,value:OperationalShift){assertShiftDay(day,clock());const k=key(outlet,day);if(starting.has(k)||closing.has(k))throw Error('Tunggu proses shift selesai.');const valid=validateShiftMetadata(value,day);known.set(k,valid);return valid;}
 function active(outlet:string,day:string){assertShiftDay(day,clock());const value=current(outlet,day);if(!value||value.closedAt||!value.slot)throw Error('Pilih shift aktif di menu Closing.');return value;}
 async function ensure(outlet:string,day:string,mutation=false){
  assertShiftDay(day,clock());const k=key(outlet,day),saved=known.get(k);
  // A normal foreground refresh must never create an empty shift after closing.
  if(saved&&!mutation)return saved;
  if(closing.has(k))throw Error('Tunggu closing shift selesai.');
  const pending=starting.get(k);if(pending)return pending;
  const run=(async()=>{const value=validateShiftMetadata(await start(outlet,day),day);assertShiftDay(day,clock());known.set(k,value);return value;})();
  starting.set(k,run);try{return await run}finally{if(starting.get(k)===run)starting.delete(k);}
 }
 async function end(outlet:string,day:string,shiftId:string){
  assertShiftDay(day,clock());const k=key(outlet,day),saved=known.get(k);
  if(!saved||saved.shiftId!==shiftId)throw Error('Shift berubah. Periksa kembali sebelum closing.');
  if(saved.closedAt)return saved;
  if(starting.has(k))throw Error('Tunggu shift siap.');
  const pending=closing.get(k);if(pending)return pending;
  const run=(async()=>{const value=validateShiftMetadata(await close(outlet,shiftId,day),day,true,shiftId);const closed={...value,...(saved.slot!==undefined?{slot:saved.slot}:{})};known.set(k,closed);return closed;})();
  closing.set(k,run);try{return await run}finally{if(closing.get(k)===run)closing.delete(k);}
 }
 return {current,ensure,end,adopt,active};
}
