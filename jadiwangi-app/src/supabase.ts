import {validatePayrollActivity,validatePayrollActivityDetail,type PayrollActivity,type PayrollActivityKind,type PayrollActivityDetail} from './payrollActivity';
import {validateUnifiedPeriod} from './unifiedPeriod';
import {validateArchivePeriod,validateArchiveNoteDetail,type ArchivePeriod,type ArchiveNoteDetail} from './archivePeriod';
import {validateCogsMonth,type CogsMonth} from './cogsProfitability';
import {validateExpensePeriod,validateExpenseNotes,type ExpenseCategoryKey,type ExpensePeriod,type ExpenseNotes,type PatternMonths} from './expensePeriod';
import {validateClosingPage,validateClosingDetail,type ClosingPage,type ClosingDetail} from './closingPeriod';
import {validateCustomerPeriod,validateCustomerNotes,validateCustomerNoteDetail,type CustomerPeriod,type CustomerNotesPage,type CustomerNoteDetail} from './customerPeriod';
import {validateProductPeriod,type ProductPeriod} from './productPeriod';
import {validateFinancePeriod} from './financePeriodValidation';
import {validateArchiveSummary,type ArchiveSummary} from './archiveSummary';
import {validateHistoricalCustomers,type HistoricalCustomerSummary} from './historicalCustomers';
import {validateShiftClosings,type ShiftClosing} from './shiftClosing';
import {validateDailyClosing,type DailyClosing} from './dailyClosing';
import {validateMonthlySummary,type MonthlySummary} from './monthlySummary';
import {jakartaMonth} from './data';
import 'react-native-url-polyfill/auto';
import { Platform, AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Book, MonthRecord, PayrollRecord, ArchiveRecord } from './data';
import type { Profile } from './profiles';
import type { LedgerEntry, LedgerDraft, Outlet } from './finance';
import { jakartaDate } from './finance';
import {validateLedgerChanges,type LedgerChanges} from './ledgerManagement';
import {readAllReportPages,type ReportRow} from './expenseReport';
import {purchaseFingerprint,detergentCycles,type CycleActual} from './detergentCycle';
import type {DetergentStock} from './detergentStock';

export type Connection={endpoint:string;token:string};
type Action={action:'list'}|{action:'saveProfile';profile:Profile;create:boolean}|{action:'savePayroll';payroll:Omit<PayrollRecord,'id'>}|{action:'saveMonth';month:MonthRecord}|{action:'saveSummary';summary:MonthlySummary;create:boolean};
const key='jadiwangi.supabase.connection.v1';
let webConfig:Connection|null=null;
const memory=new Map<string,string>();
const storage={
  getItem:async(k:string)=>Platform.OS==='web'?(memory.get(k)??null):SecureStore.getItemAsync(k),
  setItem:async(k:string,v:string)=>{if(Platform.OS==='web')memory.set(k,v);else await SecureStore.setItemAsync(k,v,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});},
  removeItem:async(k:string)=>{if(Platform.OS==='web')memory.delete(k);else await SecureStore.deleteItemAsync(k);},
};
let client:SupabaseClient|null=null, clientConfig='';
function valid(c:Connection){return /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(c.endpoint)&& /^(sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9_.-]+)$/.test(c.token)&&!c.token.startsWith('sb_secret_');}
function ensure(c:Connection){
  if(!valid(c)) throw Error('Gunakan URL proyek Supabase dan publishable/anon key (jangan service role key).');
  // Reject legacy JWT service_role keys as well. No privileged key is accepted by the client.
  if(c.token.startsWith('eyJ')){
    try {const payload=JSON.parse(globalThis.atob(c.token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(payload.role!=='anon')throw Error();}
    catch{throw Error('Hanya anon key atau publishable key yang boleh digunakan.');}
  }
  const identity=c.endpoint+'|'+c.token;
  if(client&&clientConfig===identity)return client;
  if(client)client.auth.stopAutoRefresh();
  client=createClient(c.endpoint,c.token,{auth:{storage,persistSession:true,autoRefreshToken:Platform.OS!=='web',detectSessionInUrl:false}});
  clientConfig=identity;
  if(Platform.OS!=='web'&&AppState.currentState!=='active')client.auth.stopAutoRefresh();
  return client;
}
if(Platform.OS!=='web')AppState.addEventListener('change',s=>{if(client){if(s==='active')client.auth.startAutoRefresh();else client.auth.stopAutoRefresh();}});
function fail(e:any){if(e)throw Error(e.message||'Supabase belum dapat diakses.');}
export async function loadConnection():Promise<Connection|null>{
  if(Platform.OS==='web')return webConfig;
  const v=await SecureStore.getItemAsync(key);if(!v)return null;
  try{const c=JSON.parse(v);return valid(c)?c:null;}catch{return null;}
}
export async function storeConnection(c:Connection|null){if(Platform.OS==='web'){webConfig=c;return;}if(c)await SecureStore.setItemAsync(key,JSON.stringify(c));else await SecureStore.deleteItemAsync(key);}
export async function signIn(c:Connection,email:string,password:string){const db=ensure(c);const {error}=await db.auth.signInWithPassword({email:email.trim(),password});fail(error);try{await auth(c);}catch(e){await db.auth.signOut({scope:'local'}).catch(()=>{});throw e;}}
export async function signOut(c:Connection){const db=ensure(c);const {error}=await db.auth.signOut({scope:'local'});if(error){await db.auth.signOut({scope:'local'}).catch(()=>{});fail(error);}}
async function auth(c:Connection){const db=ensure(c);const {data,error}=await db.auth.getUser();fail(error);if(!data.user)throw Error('Masuk sebagai Owner terlebih dahulu.');const owner=data.user.id;const approved=await db.from('jw2_owner_access').select('owner_id').eq('owner_id',owner).maybeSingle();fail(approved.error);if(!approved.data)throw Error('Akun ini belum diberi akses Owner Jadiwangi.');return {db,owner};}
export async function listOutlets(c:Connection):Promise<Outlet[]>{const {db,owner}=await auth(c);const {data,error}=await db.from('jw2_outlets').select('id,name').eq('owner_id',owner).order('name');fail(error);return data??[];}
export async function createOutlet(c:Connection,name:string){const {db,owner}=await auth(c);const {error}=await db.from('jw2_outlets').insert({owner_id:owner,name:name.trim()});fail(error);return listOutlets(c);}
const employeeKey=(v:string)=>v.trim().toLowerCase().replace(/\s+/g,' ');
export async function readOrWrite(c:Connection,outlet:string,action:Action):Promise<Book>{
  const {db,owner}=await auth(c);
  if(!outlet)throw Error('Pilih atau buat outlet terlebih dahulu.');
  const scope={owner_id:owner,outlet_id:outlet};
  if(action.action==='saveProfile'){
    const p=action.profile,row={...scope,employee_key:employeeKey(p.name),profile:p,updated_at:new Date().toISOString()};
    const res=action.create?await db.from('jw2_profiles').insert(row):await db.from('jw2_profiles').update({profile:p,updated_at:row.updated_at}).eq('owner_id',owner).eq('outlet_id',outlet).eq('employee_key',row.employee_key).select('id').single();
    fail(res.error);
  }
  if(action.action==='savePayroll'){
    const p=action.payroll;const {error}=await db.from('jw2_payroll').upsert({...scope,employee_key:employeeKey(p.employee),period:p.month,detail:p,updated_at:new Date().toISOString()},{onConflict:'owner_id,outlet_id,employee_key,period'});fail(error);
  }
  if(action.action==='saveMonth'){
    const m=action.month;const {error}=await db.from('jw2_months').upsert({...scope,period:m.month,revenue:m.revenue,payroll_complete:m.payrollComplete,...(m.laundryKg!==undefined?{laundry_kg:m.laundryKg}:{}),...(m.annualRent!==undefined?{annual_rent:m.annualRent}:{}),...(m.productionLaborPct!==undefined?{production_labor_pct:m.productionLaborPct}:{}),...(m.productionUtilityPct!==undefined?{production_utility_pct:m.productionUtilityPct}:{})},{onConflict:'owner_id,outlet_id,period'});fail(error);
  }
  if(action.action==='saveSummary'){
   const h=validateMonthlySummary({...action.summary,source:'manual'},jakartaMonth());
   const details={turnover:h.turnover,received:h.received,total_expenses:h.expenses,annual_rent:h.annualRent,source:'manual',updated_at:new Date().toISOString()};
   const response=action.create?await db.from('jw2_monthly_summary').insert({...scope,period:h.month,...details}):await db.from('jw2_monthly_summary').update(details).eq('owner_id',owner).eq('outlet_id',outlet).eq('period',h.month).select('period').single();
   fail(response.error);
  }
  const [p,g,m,a,l,h]=await Promise.all([
    db.from('jw2_profiles').select('profile').eq('owner_id',owner).eq('outlet_id',outlet).order('employee_key'),
    db.from('jw2_payroll').select('id,detail').eq('owner_id',owner).eq('outlet_id',outlet),
    db.from('jw2_months').select('period,revenue,payroll_complete,laundry_kg,annual_rent,production_labor_pct,production_utility_pct').eq('owner_id',owner).eq('outlet_id',outlet),
    db.from('jw2_archives').select('id,detail').eq('owner_id',owner).eq('outlet_id',outlet),
    db.from('jw2_ledger').select('id,client_id,business_date,kind,category,amount,method,note').eq('owner_id',owner).eq('outlet_id',outlet).eq('business_date',jakartaDate()).order('created_at',{ascending:false}).limit(1000),
    db.from('jw2_monthly_summary').select('period,turnover,received,total_expenses,annual_rent,source').eq('owner_id',owner).eq('outlet_id',outlet).order('period').limit(1000)
  ]);
  for(const res of [p,g,m,a,l,h])fail(res.error);
  // Supabase API defaults to 1000 rows: do not silently report an incomplete day.
  if([p,g,m,a,l,h].some(result=>(result.data?.length??0)>=1000))throw Error('Batas data tercapai; gunakan laporan basis data untuk rekonsiliasi sebelum melanjutkan.');
  return {summaries:(h.data??[]).map(r=>({month:r.period,turnover:Number(r.turnover),received:Number(r.received),expenses:Number(r.total_expenses),annualRent:r.annual_rent===null?null:Number(r.annual_rent),source:r.source as MonthlySummary['source']})),profiles:(p.data??[]).map(r=>r.profile as Profile),payroll:(g.data??[]).map(r=>({...r.detail,id:r.id}) as PayrollRecord),months:(m.data??[]).map(r=>({month:r.period,revenue:r.revenue===null?null:Number(r.revenue),payrollComplete:r.payroll_complete,laundryKg:r.laundry_kg==null?null:Number(r.laundry_kg),annualRent:r.annual_rent==null?null:Number(r.annual_rent),productionLaborPct:r.production_labor_pct==null?null:Number(r.production_labor_pct),productionUtilityPct:r.production_utility_pct==null?null:Number(r.production_utility_pct)})),archives:(a.data??[]).map(r=>({...r.detail,id:r.id}) as ArchiveRecord),ledger:(l.data??[]).map(r=>({...r,amount:Number(r.amount)}) as LedgerEntry)};
}
// Reports fetch the selected date range directly, independently of the dashboard's today's ledger.
export async function listExpenseReport(c:Connection,outletIds:string[],start:string,end:string):Promise<ReportRow[]>{
 if(!outletIds.length)return [];
 const {db,owner}=await auth(c);
 return readAllReportPages<ReportRow>(async(offset,limit)=>{
  const r=await db.from('jw2_ledger').select('id,client_id,business_date,kind,category,amount,method,note,outlet_id',{count:'exact'}).eq('owner_id',owner).eq('kind','expense').in('outlet_id',outletIds).gte('business_date',start).lt('business_date',end).order('business_date',{ascending:false}).order('id',{ascending:false}).range(offset,offset+limit-1);
  fail(r.error);return {rows:(r.data??[]).map(row=>({...row,amount:Number(row.amount)}) as ReportRow),count:r.count};
 });
}
export async function listMonthlyLedger(c:Connection,outletId:string,start:string,end:string):Promise<LedgerEntry[]>{
 if(!outletId)return [];
 const {db,owner}=await auth(c);
 return readAllReportPages<LedgerEntry>(async(offset,limit)=>{
  const r=await db.from('jw2_ledger').select('id,client_id,business_date,kind,category,amount,method,note',{count:'exact'}).eq('owner_id',owner).eq('outlet_id',outletId).gte('business_date',start).lt('business_date',end).order('business_date',{ascending:false}).order('id',{ascending:false}).range(offset,offset+limit-1);
  fail(r.error);return {rows:(r.data??[]).map(row=>({...row,amount:Number(row.amount)}) as LedgerEntry),count:r.count};
 });
}
// Purchase cycles need the previous and next purchase, including dates outside the selected month.
export async function listDetergentLedger(c:Connection,outletId:string):Promise<LedgerEntry[]>{
 if(!outletId)return [];
 const {db,owner}=await auth(c);
 return readAllReportPages<LedgerEntry>(async(offset,limit)=>{
  const r=await db.from('jw2_ledger').select('id,client_id,business_date,kind,category,amount,method,note',{count:'exact'}).eq('owner_id',owner).eq('outlet_id',outletId).eq('kind','expense').or('note.ilike.%deterjen%,note.ilike.%detergen%,category.ilike.%deterjen%,category.ilike.%detergen%').order('business_date',{ascending:true}).order('id',{ascending:true}).range(offset,offset+limit-1);
  fail(r.error);return {rows:(r.data??[]).map(row=>({...row,amount:Number(row.amount)}) as LedgerEntry),count:r.count};
 });
}
export type DetergentActualData={rows:LedgerEntry[];actuals:CycleActual[];stock:DetergentStock|null};
export async function loadDetergentActualData(c:Connection,outletId:string):Promise<DetergentActualData>{
 const {db,owner}=await auth(c);
 const [rows,a,st]=await Promise.all([
  listDetergentLedger(c,outletId),
  db.from('jw2_detergent_cycles').select('start_date,end_date,manual_segments,stock_before_next').eq('owner_id',owner).eq('outlet_id',outletId).order('start_date').limit(1000),
  db.from('jw2_detergent_stock').select('quantity,checked_at,purchase_fingerprint').eq('owner_id',owner).eq('outlet_id',outletId).maybeSingle()
 ]);
 fail(a.error);fail(st.error);if((a.data?.length??0)>=1000)throw Error('Riwayat siklus terlalu besar. Rekonsiliasi data sebelum melanjutkan.');
 return {rows,actuals:(a.data??[]).map(x=>({startDate:x.start_date,endDate:x.end_date,manualSegments:x.manual_segments,stockBeforeNext:Number(x.stock_before_next)})),stock:st.data?{quantity:Number(st.data.quantity),checkedAt:st.data.checked_at,purchaseFingerprint:st.data.purchase_fingerprint}:null};
}
export async function saveDetergentActual(c:Connection,outletId:string,record:CycleActual){
 const {db,owner}=await auth(c);const current=await listDetergentLedger(c,outletId);
 if(!detergentCycles(current).some(x=>x.date===record.startDate&&x.end===record.endDate))throw Error('Tanggal pembelian berubah. Muat ulang siklus sebelum menyimpan.');
 const {error}=await db.from('jw2_detergent_cycles').upsert({owner_id:owner,outlet_id:outletId,start_date:record.startDate,end_date:record.endDate,manual_segments:record.manualSegments,stock_before_next:record.stockBeforeNext,updated_at:new Date().toISOString()},{onConflict:'owner_id,outlet_id,start_date,end_date'});fail(error);
}
export async function saveDetergentStock(c:Connection,outletId:string,quantity:number,fingerprint:string){
 if(!Number.isFinite(quantity)||quantity<0||quantity>10000)throw Error('Jumlah stok tidak valid.');
 const {db,owner}=await auth(c);const current=await listDetergentLedger(c,outletId);
 if(purchaseFingerprint(current)!==fingerprint)throw Error('Ada pembelian baru. Muat ulang daftar pembelian dan hitung stok kembali.');
 const {error}=await db.from('jw2_detergent_stock').upsert({owner_id:owner,outlet_id:outletId,quantity,checked_at:new Date().toISOString(),purchase_fingerprint:fingerprint},{onConflict:'owner_id,outlet_id'});fail(error);
}
export async function saveLedger(c:Connection,outlet:string,draft:LedgerDraft):Promise<LedgerEntry>{
  if(draft.kind==='expense')validateLedgerChanges(draft,jakartaDate());
  const {db,owner}=await auth(c);const row={...draft,owner_id:owner,outlet_id:outlet};
  const {error}=await db.from('jw2_ledger').upsert(row,{onConflict:'owner_id,outlet_id,client_id',ignoreDuplicates:true});fail(error);
  const r=await db.from('jw2_ledger').select('id,client_id,business_date,kind,category,amount,method,note').eq('owner_id',owner).eq('outlet_id',outlet).eq('client_id',draft.client_id).single();fail(r.error);
  if(!r.data||Number(r.data.amount)!==draft.amount||r.data.kind!==draft.kind||r.data.category!==draft.category||r.data.business_date!==draft.business_date||r.data.method!==draft.method||r.data.note!==draft.note)throw Error('ID transaksi sudah digunakan untuk data yang berbeda. Jangan simpan ulang sebelum rekonsiliasi.');
  return {...r.data,amount:Number(r.data.amount)} as LedgerEntry;
}

// Restrict every mutation to the active owner's outlet and compare against the
// row the user reviewed so a second device's changes cannot be overwritten.
const ledgerFields='id,client_id,business_date,kind,category,amount,method,note';
export async function reviseLedger(c:Connection,outletId:string,original:LedgerEntry,change:LedgerChanges|null):Promise<LedgerEntry|null>{
 const {db,owner}=await auth(c);
 const table=db.from('jw2_ledger');
 const mutation=change===null?table.delete():table.update(validateLedgerChanges(change,jakartaDate()));
 const r=await mutation.eq('owner_id',owner).eq('outlet_id',outletId).eq('id',original.id).eq('client_id',original.client_id)
  .eq('business_date',original.business_date).eq('kind',original.kind).eq('category',original.category)
  .eq('amount',original.amount).eq('method',original.method).eq('note',original.note).select(ledgerFields).maybeSingle();
 fail(r.error);
 if(!r.data)throw Error('Transaksi telah berubah atau dihapus. Muat ulang daftar sebelum melanjutkan.');
 return change===null?null:{...r.data,amount:Number(r.data.amount)} as LedgerEntry;
}

// This request is made only after a user explicitly records a clip and chooses to send it.
export async function transcribeExpense(c:Connection, audio:ArrayBuffer, mime:string):Promise<string>{
  if(audio.byteLength>2*1024*1024)throw Error('Rekaman terlalu panjang. Ucapkan maksimal 30 detik.');
  const {db}=await auth(c);
  const {data,error}=await db.functions.invoke('transcribe-expense',{body:audio,headers:{'Content-Type':mime}});
  if(error)throw Error('Pengenalan suara belum tersedia atau koneksi terputus. Gunakan dikte keyboard.');
  if(typeof data?.text!=='string'||!data.text.trim())throw Error('Suara belum terdengar jelas. Coba lagi.');
  return data.text.trim().slice(0,500);
}

// Shared POS reads/writes go through the authenticated outlet-scoped RPC; no duplicate ledger writes.
export async function posOwnerCommand<T=any>(c:Connection,outlet:string,action:string,data:object={}):Promise<T>{
 const {db}=await auth(c);const res=await db.rpc('jwpos_sync',{p_outlet:outlet,p_action:action,p_data:data});fail(res.error);return res.data as T;
}
export async function posOwnerEvidence(c:Connection,path:string):Promise<string>{
 const {db}=await auth(c);const res=await db.storage.from('jwpos-shared-evidence').createSignedUrl(path,300);fail(res.error);if(!res.data?.signedUrl)throw Error('Foto tidak tersedia.');return res.data.signedUrl;
}

export type QrisProof={orderId:string;reference:string;amount:number;confirmedAt:string;expiresAt:string;storagePath:string|null};
export async function posOwnerQrisProof(c:Connection,outlet:string,orderId:string):Promise<QrisProof|null>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_qris_proof',{p_outlet:outlet,p_order:orderId});fail(r.error);
 const v=r.data as QrisProof|null;if(v===null)return null;
 if(!v||v.orderId!==orderId||typeof v.reference!=='string'||!Number.isSafeInteger(v.amount)||v.amount<=0||!Number.isFinite(Date.parse(v.confirmedAt))||!Number.isFinite(Date.parse(v.expiresAt))||(v.storagePath!==null&&(typeof v.storagePath!=='string'||!v.storagePath.startsWith(outlet+'/qris/'))))throw Error('Bukti QRIS belum valid.');
 return v;
}

export async function posOwnerClosingReport(c:Connection,outlet:string,day:string):Promise<DailyClosing|null>{
 const db=ensure(c);const res=await db.rpc('jwpos_owner_closing_report',{p_outlet:outlet,p_day:day});fail(res.error);
 return validateDailyClosing(res.data,outlet,day);
}

export async function posOwnerShiftReports(c:Connection,outlet:string,day:string):Promise<ShiftClosing[]>{
 const db=ensure(c);const res=await db.rpc('jwpos_owner_shift_reports',{p_outlet:outlet,p_day:day});fail(res.error);
 return validateShiftClosings(res.data,outlet,day);
}

export async function posOwnerAdmin(c:Connection,outlet:string,action:string,data:object):Promise<void>{const {db}=await auth(c);const res=await db.rpc('jwpos_admin',{p_outlet:outlet,p_action:action,p_data:data});fail(res.error);}
const posPurgeDay=new Map<string,string>();
export async function posOwnerPurge(c:Connection,outlet:string){const d=jakartaDate();if(posPurgeDay.get(outlet)===d)return;posPurgeDay.set(outlet,d);try{const {db}=await auth(c);const r=await db.functions.invoke('pos-shared-purge',{body:{outletId:outlet}});if(r.error)posPurgeDay.delete(outlet);}catch{posPurgeDay.delete(outlet);}}

// Real-time publishes only an owner-scoped invalidation pulse; figures are fetched securely from one aggregate RPC.
export type PosToday={outletId:string;day:string;checkedAt:string;income:number;turnover:number;transactions:number;pettyBalance:number;kg:number;pcs:number;meters:number;cash:number;qris:number;pettySpent:number};
export async function posOwnerToday(c:Connection,outlet:string):Promise<PosToday>{
 const db=ensure(c);const res=await db.rpc('jwpos_owner_today',{p_outlet:outlet});fail(res.error);
 const x=res.data as PosToday;
 if(!x||x.outletId!==outlet||!/^\d{4}-\d{2}-\d{2}$/.test(x.day)||['income','turnover','transactions','pettyBalance'].some(k=>!Number.isFinite(x[k as keyof PosToday])))throw Error('Ringkasan POS belum valid. Muat ulang.');
 return x;
}
export function watchPosOwnerToday(c:Connection,outlet:string,onChange:()=>void,onStatus:(connected:boolean)=>void){
 const db=ensure(c);
 const channel=db.channel('owner-pos-'+outlet+'-'+Math.random().toString(36).slice(2),{config:{postgres_changes_options:{wait:true}}})
 .on('postgres_changes',{event:'*',schema:'public',table:'jwpos_owner_updates',filter:'outlet_id=eq.'+outlet},()=>onChange())
 .subscribe(status=>{onStatus(status==='SUBSCRIBED');if(status==='SUBSCRIBED')onChange()});
 return ()=>{void db.removeChannel(channel)};
}

export async function posOwnerReport(c:Connection,outlet:string,year:number,month:string,offset=0):Promise<import('./liveReports').PosReport>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_report',{p_outlet:outlet,p_year:year,p_month:month+'-01',p_offset:offset});fail(r.error);
 const v=r.data as import('./liveReports').PosReport;if(!v||v.outletId!==outlet||v.year!==year||v.month!==month)throw Error('Laporan POS belum valid.');return v;
}

export async function posOwnerHistoricalCustomers(c:Connection,outlet:string,start:string,end:string):Promise<HistoricalCustomerSummary>{
 const db=ensure(c);const res=await db.rpc('jwpos_owner_historical_customer_summary',{p_outlet:outlet,p_start:start+'-01',p_end:end+'-01'});fail(res.error);
 return validateHistoricalCustomers(res.data,outlet,start,end);
}

export async function posOwnerArchiveSummary(c:Connection,outlet:string,start:string,end:string):Promise<ArchiveSummary>{
 const db=ensure(c);const res=await db.rpc('jwpos_owner_archive_summary',{p_outlet:outlet,p_start:start,p_end:end});fail(res.error);
 return validateArchiveSummary(res.data,outlet,start,end);
}

export async function posOwnerPeriod(c:Connection,outlet:string,start:string,end:string,offset=0,method:import('./posPeriod').PaymentFilter='all',paymentsOnly=false):Promise<import('./posPeriod').PosPeriod>{
 const db=ensure(c);const args={p_outlet:outlet,p_start:start,p_end:end,p_offset:offset};const r=method==='all'&&!paymentsOnly?await db.rpc('jwpos_owner_period',args):await db.rpc('jwpos_owner_payment_period',{...args,p_method:method});fail(r.error);
 const v=r.data as import('./posPeriod').PosPeriod;
 if(!v||v.outletId!==outlet||v.start!==start||v.end!==end||v.offset!==offset||((method!=='all'||paymentsOnly)&&v.paymentMethod!==method)||!Array.isArray(v.transactions)||!v.financial||!v.counts||Object.values(v.financial).some(n=>!Number.isFinite(n))||Object.values(v.counts).some(n=>!Number.isFinite(n))||(v.financeTransactions!==undefined&&(!Array.isArray(v.financeTransactions)||!Number.isSafeInteger(v.financeTransactionCount)||(v.financeTransactionCount??-1)<0)))throw Error('Laporan periode POS belum valid.');
 return v;
}

// Owner finance has a distinct paid/internal notes endpoint. No changes to Home/transaction RPCs.
export async function posOwnerFinancePeriod(c:Connection,outlet:string,start:string,end:string,offset=0,method:import('./posPeriod').FinancePaymentFilter='all'):Promise<import('./posPeriod').PosPeriod>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_finance_period',{p_outlet:outlet,p_start:start,p_end:end,p_offset:offset,p_method:method});fail(r.error);
 return validateFinancePeriod(r.data,outlet,start,end,offset,method);
}

export async function posOwnerProductPeriod(c:Connection,outlet:string,start:string,end:string):Promise<ProductPeriod>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_product_period',{p_outlet:outlet,p_start:start,p_end:end});fail(r.error);
 return validateProductPeriod(r.data,outlet,start,end);
}
export async function posOwnerCustomerPeriod(c:Connection,outlet:string,start:string,end:string):Promise<CustomerPeriod>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_customer_period',{p_outlet:outlet,p_start:start,p_end:end});fail(r.error);return validateCustomerPeriod(r.data,outlet,start,end);
}
export async function posOwnerCustomerNotes(c:Connection,outlet:string,key:string,start:string,end:string,offset=0):Promise<CustomerNotesPage>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_customer_spending_notes',{p_outlet:outlet,p_key:key,p_start:start,p_end:end,p_offset:offset});fail(r.error);return validateCustomerNotes(r.data,outlet,key,start,end,offset);
}
export async function posOwnerCustomerNoteDetail(c:Connection,outlet:string,key:string,receipt:string,start:string,end:string):Promise<CustomerNoteDetail>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_customer_spending_detail',{p_outlet:outlet,p_key:key,p_receipt:receipt,p_start:start,p_end:end});fail(r.error);return validateCustomerNoteDetail(r.data,outlet,key,receipt);
}
export type PosStaffAccount={userId:string;username:string|null;legacy:boolean;role:'pegawai'|'super_admin';active:boolean};
export async function posOwnerAccounts(c:Connection,outlet:string):Promise<PosStaffAccount[]>{
 const {db}=await auth(c);const res=await db.rpc('jwpos_staff_accounts',{p_outlet:outlet,p_action:'list',p_data:{}});fail(res.error);return res.data as PosStaffAccount[];
}
export async function posOwnerCreateAccount(c:Connection,outlet:string,username:string,password:string,role:'pegawai'|'super_admin',requestId:string):Promise<void>{
 const {db}=await auth(c);const res=await db.functions.invoke('jwpos-staff-account',{body:{outletId:outlet,username,password,role,requestId}});
 if(res.error){
  let code='';try{code=(await res.error.context?.json())?.error??''}catch{}
  throw Error(code==='USERNAME_UNAVAILABLE'?'Username sudah digunakan. Pilih username lain.':code==='FORBIDDEN'?'Hak akses untuk membuat akun tidak tersedia.':code==='INVALID_ACCOUNT'?'Username atau password tidak valid.':'Belum dapat memastikan akun tersimpan. Coba lagi tanpa mengganti username atau password.');
 }
 if(res.data?.ok!==true)throw Error('Belum dapat memastikan akun tersimpan. Coba lagi.');
}
export async function posOwnerSetAccountActive(c:Connection,outlet:string,userId:string,active:boolean):Promise<void>{
 const {db}=await auth(c);const res=await db.rpc('jwpos_staff_accounts',{p_outlet:outlet,p_action:'active',p_data:{userId,active}});fail(res.error);
}

export async function posOwnerResetPassword(c:Connection,outlet:string,userId:string,password:string,requestId:string):Promise<void>{
 const {db}=await auth(c);const res=await db.functions.invoke('jwpos-staff-account',{body:{action:'reset_password',outletId:outlet,userId,password,requestId}});
 if(res.error){
  let code='';try{code=(await res.error.context?.json())?.error??''}catch{}
  throw Error(code==='FORBIDDEN'?'Password hanya dapat diubah Owner akun ini.':code==='INVALID_PASSWORD'?'Gunakan password yang lebih kuat (8–64 karakter).':code==='RESET_PENDING'?'Reset sedang diproses. Coba lagi dengan password yang sama setelah beberapa menit.':'Reset belum dapat dikonfirmasi. Coba lagi tanpa mengganti password baru.');
 }
 if(res.data?.ok!==true)throw Error('Reset belum dapat dikonfirmasi. Coba lagi.');
}

export type ProductionWorker={actorId:string;label:string;employeeKey:string|null;active:boolean;washingKg:number;ironingKg:number;washingPieces:number;jobs:number};
export type ProductionMonth={outletId:string;month:string;workers:ProductionWorker[];unassigned:{washingKg:number;ironingKg:number;washingPieces:number;jobs:number}};
export type ProductionRange=Omit<ProductionMonth,'month'>&{start:string;end:string};
export async function posOwnerProductionRange(c:Connection,outlet:string,start:string,end:string):Promise<ProductionRange>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_production_range',{p_outlet:outlet,p_start:start,p_end:end});fail(r.error);
 const v=r.data as ProductionRange;
 if(!v||v.outletId!==outlet||v.start!==start||v.end!==end||!Array.isArray(v.workers)||!v.unassigned||Object.values(v.unassigned).some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0)||v.workers.some(w=>!w.actorId||typeof w.label!=='string'||[w.washingKg,w.ironingKg,w.washingPieces,w.jobs].some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0)))throw Error('Data pekerjaan POS belum valid.');
 return v;
}
export async function posOwnerProduction(c:Connection,outlet:string,month:string):Promise<ProductionMonth>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_production',{p_outlet:outlet,p_month:month+'-01'});fail(r.error);
 const v=r.data as ProductionMonth;
 if(!v||v.outletId!==outlet||v.month!==month||!Array.isArray(v.workers)||!v.unassigned||Object.values(v.unassigned).some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0)||v.workers.some(w=>!w.actorId||typeof w.label!=='string'||[w.washingKg,w.ironingKg,w.washingPieces,w.jobs].some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0)))throw Error('Data pekerjaan POS belum valid.');
 return v;
}
export async function posOwnerLinkWorker(c:Connection,outlet:string,employee:string,actorId:string){
 const db=ensure(c);const r=await db.rpc('jwpos_link_payroll_worker',{p_outlet:outlet,p_employee_key:employeeKey(employee),p_actor:actorId});fail(r.error);if(r.data?.ok!==true)throw Error('Hubungan akun belum tersimpan.');
}

export async function posOwnerClosingPeriod(c:Connection,outlet:string,start:string,end:string,offset:number):Promise<ClosingPage>{
 const r=await ensure(c).rpc('jwpos_owner_closing_period',{p_outlet:outlet,p_start:start,p_end:end,p_offset:offset});fail(r.error);return validateClosingPage(r.data,outlet,start,end,offset);
}
export async function posOwnerClosingDetail(c:Connection,outlet:string,day:string,shiftId:string|null):Promise<ClosingDetail>{
 const r=await ensure(c).rpc('jwpos_owner_closing_detail',{p_outlet:outlet,p_day:day,p_shift:shiftId});fail(r.error);return validateClosingDetail(r.data,outlet,day,shiftId);
}

export async function ownerExpensePeriod(c:Connection,outlet:string,start:string,end:string,months:PatternMonths):Promise<ExpensePeriod>{
 const {db}=await auth(c);const r=await db.rpc('jw2_expense_report_v2',{p_outlet:outlet,p_start:start,p_end:end,p_months:months});fail(r.error);return validateExpensePeriod(r.data,outlet,start,end,months);
}
export async function ownerExpenseNotes(c:Connection,outlet:string,start:string,end:string,category:ExpenseCategoryKey,offset:number):Promise<ExpenseNotes>{
 const {db}=await auth(c);const r=await db.rpc('jw2_expense_report_notes_v2',{p_outlet:outlet,p_start:start,p_end:end,p_category:category,p_offset:offset});fail(r.error);return validateExpenseNotes(r.data,outlet,start,end,category,offset);
}

export async function ownerCogsMonth(c:Connection,outlet:string,month:string):Promise<CogsMonth>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_cogs_month_v2',{p_outlet:outlet,p_month:month+'-01'});fail(r.error);return validateCogsMonth(r.data,outlet,month,jakartaDate());
}
export async function ownerReviewCogs(c:Connection,outlet:string,month:string,fingerprint:string):Promise<void>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_cogs_review',{p_outlet:outlet,p_month:month+'-01',p_fingerprint:fingerprint});fail(r.error);if(r.data!==true)throw Error('Konfirmasi belum tersimpan.');
}
export async function ownerSetCogsTarget(c:Connection,outlet:string,target:number):Promise<void>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_cogs_target',{p_outlet:outlet,p_target:target});fail(r.error);if(r.data!==true)throw Error('Target belum tersimpan.');
}

export async function ownerArchivePeriod(c:Connection,outlet:string,start:string,end:string,offset:number|null=null):Promise<ArchivePeriod>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_archive_period',{p_outlet:outlet,p_start:start,p_end:end,p_offset:offset});fail(r.error);return validateArchivePeriod(r.data,outlet,start,end,offset);
}
export async function ownerArchiveNoteDetail(c:Connection,outlet:string,start:string,end:string,key:string):Promise<ArchiveNoteDetail>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_archive_note_detail',{p_outlet:outlet,p_start:start,p_end:end,p_key:key});fail(r.error);return validateArchiveNoteDetail(r.data,outlet,key);
}

export async function ownerUnifiedPeriod(c:Connection,outlet:string,start:string,end:string,kind:'finance'|'transactions',method:import('./posPeriod').FinancePaymentFilter,offset:number):Promise<import('./posPeriod').PosPeriod>{
 const db=ensure(c);const r=await db.rpc('jwpos_owner_unified_period',{p_outlet:outlet,p_start:start,p_end:end,p_kind:kind,p_method:method,p_offset:offset});fail(r.error);return validateUnifiedPeriod(r.data,outlet,start,end,kind,method,offset);
}

export async function posOwnerPayrollActivity(c:Connection,outlet:string,employee:string,month:string):Promise<PayrollActivity>{
 const key=employeeKey(employee),r=await ensure(c).rpc('jwpos_owner_payroll_activity',{p_outlet:outlet,p_employee_key:key,p_month:month+'-01'});fail(r.error);return validatePayrollActivity(r.data,outlet,key,month);
}

export async function posOwnerPayrollActivityDetail(c:Connection,outlet:string,employee:string,month:string,kind:PayrollActivityKind,offset:number):Promise<PayrollActivityDetail>{
 const key=employeeKey(employee),r=await ensure(c).rpc('jwpos_owner_payroll_activity_detail',{p_outlet:outlet,p_employee_key:key,p_month:month+'-01',p_kind:kind,p_offset:offset});fail(r.error);return validatePayrollActivityDetail(r.data,outlet,key,month,kind,offset);
}
