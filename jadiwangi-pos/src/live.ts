import 'react-native-url-polyfill/auto';
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import {AppState,Platform} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {File} from 'expo-file-system';
import {validateJpeg} from './evidence';
import {validateDirectoryResults,type CustomerLookupQuery,type DirectoryCustomer} from './customerDirectory';
import {guardedMutationData,validateShiftMetadata,type ShiftGuard,type OperationalShift,type ShiftSlot} from './shiftLifecycle';
import {validateMyProduction,type MyProduction} from './myProduction';
import {MAX_COMPRESSED_EVIDENCE_BYTES} from './evidenceCompression';
import {normalizeQrisReference,staticQrisDetailsValid,type Book,type Order,type Outlet,type Service,type Evidence,type ReceiptIdentity,type MessageSettings} from './domain';
export type LiveOutlet=Outlet&{role:'owner'|'super_admin'|'pegawai'};
export type LiveBook=Book&{role:LiveOutlet['role'];identity:ReceiptIdentity;messages:MessageSettings;catalog:Service[]};
export const connectedMode=process.env.EXPO_PUBLIC_POS_MODE==='live';
const url=process.env.EXPO_PUBLIC_SUPABASE_URL||'https://lfjlrjfkfyuylrcgzckc.supabase.co';
const publicKey=process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY||'sb_publishable_ccGCbIrX5SkDFJeu3MNBkg_xWfQeIhz';
const mem=new Map<string,string>();
const storage={getItem:(key:string)=>Platform.OS==='web'?Promise.resolve(mem.get(key)??null):SecureStore.getItemAsync(key),setItem:async(key:string,value:string)=>{if(Platform.OS==='web')mem.set(key,value);else await SecureStore.setItemAsync(key,value,{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY})},removeItem:async(key:string)=>{if(Platform.OS==='web')mem.delete(key);else await SecureStore.deleteItemAsync(key)}};
let client:SupabaseClient|undefined;
function db(){if(!client){if(!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(publicKey))throw Error('Gunakan publishable key Supabase.');client=createClient(url,publicKey,{auth:{storage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:'jadiwangi.pos.auth.v1'}});if(Platform.OS!=='web')AppState.addEventListener('change',s=>{if(s==='active')client?.auth.startAutoRefresh();else client?.auth.stopAutoRefresh()});}return client}
function fail(error:any){if(error)throw Error(error.message||'Koneksi Supabase gagal.')}
// The original QRIS card is fetched only for a signed-in outlet. Keep it in
// memory, not the public repository or a persistent device file.
const qrisCards=new Map<string,{uri:string|null;at:number}>();
const qrisPending=new Map<string,Promise<string|null>>();
let qrisGeneration=0;
function clearQrisCards(){qrisGeneration++;qrisCards.clear();qrisPending.clear();}
export async function posStaticQrisCard(outletId:string):Promise<string|null>{
 const saved=qrisCards.get(outletId);if(saved&&Date.now()-saved.at<300000)return saved.uri;
 const inFlight=qrisPending.get(outletId);if(inFlight)return inFlight;
 const generation=qrisGeneration;
 const run=(async()=>{const r=await db().rpc('jwpos_static_qris_display',{p_outlet:outletId});fail(r.error);if(generation!==qrisGeneration)throw Error('Sesi outlet berubah.');
 const v=r.data as {outletId:string;mimeType:string;base64:string}|null;
 if(v!==null&&(!v||v.outletId!==outletId||v.mimeType!=='image/jpeg'||typeof v.base64!=='string'||v.base64.length>550000||!/^\/9j\/[A-Za-z0-9+/=]+$/.test(v.base64)))throw Error('Gambar QRIS outlet tidak valid.');
 const uri=v===null?null:'data:image/jpeg;base64,'+v.base64;qrisCards.set(outletId,{uri,at:Date.now()});return uri;
 })();qrisPending.set(outletId,run);
 try{return await run;}finally{if(qrisPending.get(outletId)===run)qrisPending.delete(outletId)}
}
export async function posSignIn(username:string,password:string){
 clearQrisCards();const login=username.trim().toLowerCase();const email=login.includes('@')?login:/^[a-z0-9][a-z0-9_-]{2,31}$/.test(login)?login+'@pos.jadiwangi.invalid':'';
 if(!email||!password)throw Error('Username atau password tidak valid.');
 const {error}=await db().auth.signInWithPassword({email,password});if(error)throw Error('Username atau password salah, atau koneksi gagal.');try{const list=await posOutlets();if(!list.length)throw Error('Belum ada akses outlet POS. Hubungi Owner.');return list}catch(e){await db().auth.signOut({scope:'local'});throw e}}
export async function posRestore(){const {data,error}=await db().auth.getSession();fail(error);if(!data.session)return [];return posOutlets()}
export async function posSessionUserId(){const {data,error}=await db().auth.getSession();fail(error);return data.session?.user.id??null;}
export async function posSignOut(){clearQrisCards();const {error}=await db().auth.signOut({scope:'local'});fail(error);}
export async function posCommand<T=any>(outletId:string|null,action:string,data:object={},guard?:ShiftGuard):Promise<T>{const payload=guardedMutationData(action,data,guard);const r=await db().rpc('jwpos_sync',{p_outlet:outletId,p_action:action,p_data:payload});fail(r.error);return r.data as T;}
export async function posStartShift(outletId:string,expectedDay:string):Promise<OperationalShift>{const r=await db().rpc('jwpos_shift_start',{p_outlet:outletId});fail(r.error);return validateShiftMetadata(r.data,expectedDay);}
export async function posCloseShift(outletId:string,shiftId:string,expectedDay:string):Promise<OperationalShift>{const r=await db().rpc('jwpos_shift_close',{p_outlet:outletId,p_shift:shiftId,p_expected_day:expectedDay});fail(r.error);return validateShiftMetadata(r.data,expectedDay,true,shiftId);}
export async function posCustomerSearch(outletId:string,query:CustomerLookupQuery):Promise<DirectoryCustomer[]>{
 const r=await db().rpc('jwpos_customer_search',{p_outlet:outletId,p_query:query.value});fail(r.error);return validateDirectoryResults(r.data,query);
}
export async function posOutlets():Promise<LiveOutlet[]>{const rows=await posCommand<{id:string;name:string;role:LiveOutlet['role']}[]>(null,'outlets');return rows.map(o=>({...o,code:({pulomas:'JWPUL',kalimulya:'JWKAL',ujungberung:'JWUBE'} as Record<string,string>)[o.name.toLowerCase().replace(/\s/g,'')]??'JW'}))}
const purged=new Map<string,string>();
function purgeDaily(id:string){const d=new Date().toISOString().slice(0,10);if(purged.get(id)===d)return;purged.set(id,d);void db().functions.invoke("pos-shared-purge",{body:{outletId:id}}).then(r=>{if(r.error)purged.delete(id)}).catch(()=>purged.delete(id));}
export async function posBook(id:string):Promise<LiveBook>{
 const data=await posCommand<any>(id,'get_with_drafts');purgeDaily(id);void posStaticQrisCard(id).catch(()=>{});
 const catalog:Service[]=data.catalog.filter((x:any)=>x.kind==='service').map((x:any)=>({id:x.code,name:(['Bed Cover','Selimut'].includes(x.category)?x.category+' ':'')+x.item_name+(x.speed==='express'?' · Express 6 Jam':x.speed==='regular'?' · Regular':''),item:x.item_name,group:x.category,unit:x.unit,price:Number(x.unit_price),min:Number(x.minimum_quantity??0),minutes:x.turnaround_minutes,speed:x.speed}));
 const expenses=await Promise.all(data.expenses.map(async (e:any)=>{const path=e.evidence?.storagePath;if(path){const signed=await db().storage.from('jwpos-shared-evidence').createSignedUrl(path,600);return {...e,evidence:{...e.evidence,uri:signed.data?.signedUrl??''}};}return e}));
 return {...data,catalog,expenses,checkoutDrafts:(data.checkoutDrafts??[]).map((o:Order)=>({...o,messageSettings:data.messages??{}})),orders:data.orders.map((o:Order)=>({...o,messageSettings:data.messages??{}}))};
}
export async function posMyProduction(outletId:string):Promise<MyProduction>{
 const r=await db().rpc('jwpos_my_production',{p_outlet:outletId});fail(r.error);
 return validateMyProduction(r.data,outletId);
}
export async function posUploadExpense(id:string,outletId:string,amount:number,note:string,evidence:Evidence,guard:ShiftGuard){
 guardedMutationData('expense',{},guard);
 if(!evidence.verified||!evidence.uri)throw Error('Foto bukti wajib.');
 const bytes=Platform.OS==='web'?await (await fetch(evidence.uri)).arrayBuffer():await new File(evidence.uri).arrayBuffer();
 validateJpeg(bytes);if(bytes.byteLength>MAX_COMPRESSED_EVIDENCE_BYTES)throw Error('Foto bukti terlalu besar. Ambil ulang foto agar dikompres menjadi maksimal 400 KB.');
 const path=outletId+'/'+id+'.jpg';const r=await db().storage.from('jwpos-shared-evidence').upload(path,bytes,{contentType:'image/jpeg',upsert:false});
 if(r.error&&!/already exists|duplicate/i.test(r.error.message))fail(r.error);
 const result=await posCommand(outletId,'expense',{id,amount,note},guard);
 // Remove only our app-owned temporary photo after the server acknowledges the expense.
 if(Platform.OS!=='web'&&evidence.uri.includes('/pos-preview-evidence/')){try{new File(evidence.uri).delete()}catch{}}
 return result;
}

export async function posConfirmStaticQris(order:Order,requestId:string,amount:number,reference:string,checked:boolean,evidence:Evidence,guard:ShiftGuard){
 guardedMutationData('qris_static',{},guard);
 if(!staticQrisDetailsValid(order,amount,reference,checked,evidence))throw Error('Periksa nominal, referensi dan bukti QRIS terlebih dahulu.');
 let bytes:ArrayBuffer;try{bytes=Platform.OS==='web'?await (await fetch(evidence.uri)).arrayBuffer():await new File(evidence.uri).arrayBuffer()}catch{throw Error('QRIS_LOCAL_PHOTO_MISSING')}
 validateJpeg(bytes);if(bytes.byteLength>MAX_COMPRESSED_EVIDENCE_BYTES)throw Error('Foto bukti terlalu besar. Ambil ulang hingga maksimal 400 KB.');
 const path=order.outletId+'/qris/'+requestId+'.jpg';
 const upload=await db().storage.from('jwpos-shared-evidence').upload(path,bytes,{contentType:'image/jpeg',upsert:false});
 if(upload.error&&!/already exists|duplicate/i.test(upload.error.message))fail(upload.error);
 const result=await posCommand<Order>(order.outletId,order.isDraft?'checkout_finalize':'qris_static',{id:order.id,rowVersion:order.rowVersion,mode:'qris_static',requestId,amount,reference:normalizeQrisReference(reference),checked},guard);
 if(result?.id!==order.id||result.payment!=='PAID'||result.method!=='qris'||result.paymentSource!=='qris_static')throw Error('Pembayaran belum dikonfirmasi. Muat ulang nota.');
 if(Platform.OS!=='web'&&evidence.uri.includes('/pos-preview-evidence/'))try{new File(evidence.uri).delete()}catch{}
 return result;
}

// Null slot is a read/resume; a new session requires an explicit employee choice.
export async function posSelectShift(outletId:string,expectedDay:string,slot:ShiftSlot|null):Promise<OperationalShift|null>{
 const r=await db().rpc('jwpos_shift_select',{p_outlet:outletId,p_slot:slot,p_expected_day:expectedDay});fail(r.error);
 if(r.data===null&&slot===null)return null;
 const value=validateShiftMetadata(r.data,expectedDay);
 if(slot!==null&&value.slot!==slot)throw Error('Pilihan shift belum terkonfirmasi.');
 return value;
}
