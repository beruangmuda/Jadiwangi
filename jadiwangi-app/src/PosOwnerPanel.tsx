import {parseLocalizedNumber} from './numberInput';
import {LocalizedNumberInput} from './LocalizedNumberInput';
import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,AppState,Image,Modal,Pressable,ScrollView,StyleSheet,Text,TextInput,View} from 'react-native';
import {payrollColors as c} from './PayrollScreen';
import {detailColors as d} from './detailTheme';
import {posOwnerCommand,posOwnerEvidence,posOwnerAdmin,posOwnerPurge,posOwnerAccounts,posOwnerCreateAccount,posOwnerSetAccountActive,posOwnerResetPassword,type PosStaffAccount,type Connection} from './supabase';
import type {Outlet} from './finance';
import {validFundAmount,createFundReview,fundPayload,markFundAttempt,mayEditFund,matchesStoredFund,type FundReview} from './pettyFund';
import {waTemplatePreview,type Identity} from './waTemplatePreview';
type Messages=Record<string,unknown>;
type Data={role:string;identity:Identity;messages:Messages;orders:any[];funds:any[];expenses:any[];members:PosStaffAccount[];catalog:any[];audit:any[]};
const pendingFunds=new Map<string,FundReview>();
const currency=(n:number)=>'Rp'+Number(n||0).toLocaleString('id-ID');
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
const localId=()=>{const b=new Uint8Array(16);if(globalThis.crypto?.getRandomValues)globalThis.crypto.getRandomValues(b);else for(let i=0;i<b.length;i++)b[i]=Math.floor(Math.random()*256);b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const t=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return t.slice(0,8)+'-'+t.slice(8,12)+'-'+t.slice(12,16)+'-'+t.slice(16,20)+'-'+t.slice(20)};
function Btn({label,onPress,primary=false,disabled=false}:{label:string;onPress:()=>void;primary?:boolean;disabled?:boolean}){return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button,primary&&s.primary,disabled&&{opacity:.5}]}><Text style={[s.btnText,primary&&{color:'#321C34'}]}>{label}</Text></Pressable>}
function Field({label,value,onChange,numeric=false,multiline=false}:{label:string;value:string;onChange:(v:string)=>void;numeric?:boolean;multiline?:boolean}){const amount=numeric&&!/whatsapp|nomor wa/i.test(label);return <View style={{gap:4}}><Text style={s.muted}>{label}</Text>{amount?<LocalizedNumberInput accessibilityLabel={label} value={value} onChangeText={onChange} style={s.input}/>:<TextInput accessibilityLabel={label} value={value} onChangeText={onChange} keyboardType={numeric?'phone-pad':'default'} multiline={multiline} style={[s.input,multiline&&{minHeight:label.startsWith('Ketentuan')?220:88,textAlignVertical:'top'}]}/>}</View>}
function PasswordField({label,value,onChange,placeholder,disabled=false}:{label:string;value:string;onChange:(v:string)=>void;placeholder:string;disabled?:boolean}){
 const [visible,setVisible]=useState(false);
 useEffect(()=>{if(!value||disabled)setVisible(false)},[value,disabled]);
 useEffect(()=>{const sub=AppState.addEventListener('change',state=>{if(state!=='active')setVisible(false)});return()=>sub.remove()},[]);
 return <View style={{gap:4}}><Text style={s.muted}>{label}</Text><View style={{flexDirection:'row',alignItems:'center',gap:7}}><TextInput accessibilityLabel={label} value={value} secureTextEntry={!visible||disabled} autoCapitalize="none" autoCorrect={false} autoComplete="off" editable={!disabled} placeholder={placeholder} placeholderTextColor={c.muted} onChangeText={onChange} style={[s.input,{flex:1,minWidth:0}]}/><Pressable accessibilityRole="button" accessibilityLabel={(visible?'Sembunyikan ':'Lihat ')+label.toLowerCase()} disabled={disabled} onPress={()=>setVisible(v=>!v)} style={[s.passwordToggle,disabled&&{opacity:.5}]}><Text style={s.passwordToggleText}>{visible?'Sembunyi':'Lihat'}</Text></Pressable></View></View>;
}
function Row({label,value,ownerName=false}:{label:string;value:string;ownerName?:boolean}){return <View style={s.row}><Text style={[s.muted,{flex:1},ownerName&&{color:d.ownerName,fontWeight:'800'}]}>{label}</Text><Text style={[s.label,{textAlign:'right',flexShrink:1}]}>{value}</Text></View>}
export function PosOwnerPanel({connection,outlet,page,detail}:{connection:Connection;outlet:Outlet;page?:'pos'|'transactions';detail?:'messages'|'petty'|'accounts'|'catalog'|'audit'}){
 const fundScope=connection.endpoint+'|'+outlet.id;
 const [open,setOpen]=useState(!!detail||page==='pos'),[section,setSection]=useState<'messages'|'petty'|'accounts'|'orders'|'catalog'|'audit'>(detail??(page==='transactions'?'orders':pendingFunds.has(fundScope)?'petty':'messages'));
 const [data,setData]=useState<Data>(),[identity,setIdentity]=useState<Identity>({}),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[err,setErr]=useState('');
 const [fundReview,setFundReview]=useState<FundReview|null>(()=>pendingFunds.get(fundScope)??null);
 const [amount,setAmount]=useState(()=>pendingFunds.has(fundScope)?String(pendingFunds.get(fundScope)!.amount):'200000'),[username,setUsername]=useState(''),[password,setPassword]=useState(''),[role,setRole]=useState<'pegawai'|'super_admin'>('pegawai'),[photo,setPhoto]=useState(''),[query,setQuery]=useState('');
 const [edit,setEdit]=useState<{action:string;id?:string;code?:string;rowVersion?:number;amount?:string;customer?:string;phone?:string;note?:string;stage?:string;price?:string;reason:string}|null>(null);
 const [resetMember,setResetMember]=useState<PosStaffAccount|null>(null),[newPassword,setNewPassword]=useState(''),[confirmPassword,setConfirmPassword]=useState('');
 const resetRequest=useRef<string|null>(null),accountRequest=useRef<string|null>(null),fundReviewRef=useRef<FundReview|null>(fundReview),alive=useRef(true),writeLock=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 function updateFundReview(review:FundReview|null){
  fundReviewRef.current=review;
  if(review?.attempted)pendingFunds.set(fundScope,review);else pendingFunds.delete(fundScope);
  if(alive.current)setFundReview(review);
 }
 function settleFund(){
  updateFundReview(null);
  if(alive.current){setAmount('');setNotice('Alokasi tersimpan di POS.');}
 }
 async function load(reset=false){setBusy(true);setErr('');try{const result=await posOwnerCommand<Data>(connection,outlet.id,'get');const members=await posOwnerAccounts(connection,outlet.id);if(!alive.current)return;setData({...result,members});const pending=fundReviewRef.current;if(pending?.attempted&&matchesStoredFund(pending,result.funds))settleFund();void posOwnerPurge(connection,outlet.id);if(reset){setIdentity(result.identity)}}catch(e){setErr(errorText(e));}finally{if(alive.current)setBusy(false)}}
 async function command(action:string,args:object,success:string,reset=false){if(busy||writeLock.current)return false;writeLock.current=true;setBusy(true);setNotice('');setErr('');try{await posOwnerCommand(connection,outlet.id,action,args);setNotice(success);await load(reset);return true;}catch(e){setErr(errorText(e));return false;}finally{writeLock.current=false;if(alive.current)setBusy(false)}}
 async function correct(){if(!edit||busy||writeLock.current)return;if(edit.reason.trim().length<3){setErr('Isi alasan koreksi.');return}if([edit.price,edit.amount].some(v=>v!==undefined&&(!Number.isSafeInteger(parseLocalizedNumber(v))||parseLocalizedNumber(v)<0))){setErr('Nominal tidak valid.');return}writeLock.current=true;setBusy(true);setErr('');try{const {action,price,amount,...rest}=edit;await posOwnerAdmin(connection,outlet.id,action,{...rest,...(price!==undefined?{price:parseLocalizedNumber(price)}:{}),...(amount!==undefined?{amount:parseLocalizedNumber(amount)}:{})});setEdit(null);setNotice('Koreksi tersimpan dalam riwayat aktivitas.');await load(false)}catch(e){setErr(errorText(e))}finally{writeLock.current=false;setBusy(false)}}
 function closeReset(){setResetMember(null);setNewPassword('');setConfirmPassword('');resetRequest.current=null;}
 function clearAccount(){setUsername('');setPassword('');accountRequest.current=null;closeReset();}
 function openReset(member:PosStaffAccount){closeReset();setErr('');setNotice('');setResetMember(member);}
 async function resetPassword(){
  if(!resetMember||busy||writeLock.current||data?.role!=='owner'||resetMember.legacy||!resetMember.username)return;
  if(newPassword.length<8||newPassword.length>64||!newPassword.trim()||newPassword!==confirmPassword){setErr('Password baru 8–64 karakter dan konfirmasi harus sama.');return}
  resetRequest.current??=localId();writeLock.current=true;setBusy(true);setErr('');setNotice('');
  try{await posOwnerResetPassword(connection,outlet.id,resetMember.userId,newPassword,resetRequest.current);closeReset();setNotice('Password baru tersimpan. Pegawai dapat masuk dengan password baru. Hak akses tetap sama.');await load(false)}
  catch(e){setErr(errorText(e))}finally{writeLock.current=false;setBusy(false)}
 }
 async function createAccount(){
  if(busy||writeLock.current)return;const normalized=username.trim().toLowerCase();
  if(!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(normalized)||password.length<8||password.length>64||!password.trim()){setErr('Username 3–32 karakter (huruf, angka, _ atau -) dan password minimal 8 karakter.');return}
  accountRequest.current??=localId();writeLock.current=true;setBusy(true);setErr('');setNotice('');
  try{await posOwnerCreateAccount(connection,outlet.id,normalized,password,role,accountRequest.current);clearAccount();setNotice('Akun POS tersimpan. Pegawai dapat masuk dengan username dan password.');await load(false)}
  catch(e){setErr(errorText(e))}finally{writeLock.current=false;setBusy(false)}
 }
 async function toggleAccount(member:PosStaffAccount){
  if(busy||writeLock.current)return;writeLock.current=true;setBusy(true);setErr('');setNotice('');
  try{await posOwnerSetAccountActive(connection,outlet.id,member.userId,!member.active);setNotice('Hak akses diperbarui.');await load(false)}
  catch(e){setErr(errorText(e))}finally{writeLock.current=false;setBusy(false)}
 }
 useEffect(()=>{if(detail||page==='pos')void load(true)},[]);
 function toggle(){if(writeLock.current)return;if(open){clearAccount();setOpen(false);return}setOpen(true);void load(true);}
 function reviewFund(){
  if(busy||writeLock.current||fundReviewRef.current||!data)return;
  try{updateFundReview(createFundReview(amount,outlet.id,outlet.name,balance,localId()));setErr('');setNotice('')}
  catch(e){setErr(errorText(e))}
 }
 function editFund(){
  const review=fundReviewRef.current;
  if(!review||!mayEditFund(review)||busy||writeLock.current)return;
  updateFundReview(null);setErr('');setNotice('');
 }
 async function confirmFund(){
  const review=fundReviewRef.current;
  if(!review||busy||writeLock.current)return;
  // Take the lock synchronously: repeated taps cannot submit while a write is pending.
  writeLock.current=true;updateFundReview(markFundAttempt(review));setBusy(true);setErr('');setNotice('');
  try{
   const response=await posOwnerCommand<{ok:boolean}>(connection,outlet.id,'fund',fundPayload(review,outlet.id));
   if(response?.ok!==true)throw Error('Status penyimpanan belum diketahui.');
   settleFund();if(alive.current)await load(false);
  }catch(e){if(alive.current)setErr(errorText(e)+' Periksa status atau coba simpan ulang; ID alokasi tetap sama agar tidak tercatat dua kali.')}
  finally{writeLock.current=false;if(alive.current)setBusy(false)}
 }
 const balance=(data?.funds??[]).reduce((n,f)=>n+f.amount,0)-(data?.expenses??[]).reduce((n,e)=>n+e.amount,0);
 const menus=[['messages','Format Nota'],['petty','Petty Cash'],['accounts','Akun & Hak Akses'],['orders','Order & Pelanggan'],['catalog','Harga Layanan'],['audit','Riwayat Aktivitas']] as const;
 return <View style={s.card}>{!detail&&page!=='pos'&&<Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={toggle} style={s.row}><View style={{flex:1}}><Text style={s.heading}>{page==='transactions'?'Order & Pelanggan':'Kelola POS'}</Text><Text style={s.muted}>{page==='transactions'?'Koreksi order dan pelanggan':outlet.name+' · Database bersama Jadiwangi Operations'}</Text></View><Text style={{color:'#F6ACD2',fontSize:20}}>{page==='transactions'?(open?'−':'+'):(open?'⌄':'›')}</Text></Pressable>}
 {open&&<>{!detail&&page!=='transactions'&&<View style={s.menu}>{menus.filter(([id])=>!page||id!=='orders').map(([id,label])=><Pressable key={id} onPress={()=>{if(writeLock.current)return;setSection(id);setPhoto('');setQuery('');setEdit(null);if(id!=='accounts'&&!writeLock.current)clearAccount()}} style={[s.tile,section===id&&s.active]}><Text style={s.label}>{label}</Text></Pressable>)}</View>}
 <Btn label={busy?'Memuat…':section==='messages'?'Muat ulang template':'Muat ulang POS'} disabled={busy} onPress={()=>void load(section==='messages')}/>{busy&&!data&&<ActivityIndicator color="#F6ACD2"/>}{!!err&&<Text accessibilityRole="alert" style={{color:c.danger}}>{err}</Text>}{!!notice&&<Text style={{color:c.positive}}>{notice}</Text>}
 {data&&section==='messages'&&<><Text style={s.h2}>Format Nota WhatsApp</Text>
 <View style={[s.block,{backgroundColor:d.fill,borderColor:d.border}]}><Text style={[s.label,{color:d.text}]}>Preview Nota Order</Text><Text style={[s.muted,{color:d.muted}]}>[Kurung] terisi otomatis dari nota.</Text><Text selectable style={{color:d.text,fontSize:14,lineHeight:21}}>{waTemplatePreview(outlet.name,identity).split(/(\*[^*]+\*)/g).map((part,i)=>part.startsWith('*')&&part.endsWith('*')?<Text key={i} style={{fontWeight:'800'}}>{part.slice(1,-1)}</Text>:part)}</Text></View>
 <Text style={s.h2}>Edit Format Nota</Text><Field label="No. WhatsApp outlet" value={identity.phone??''} onChange={phone=>setIdentity(v=>({...v,phone}))} numeric/><Field label="Alamat outlet" value={identity.address??''} onChange={address=>setIdentity(v=>({...v,address}))} multiline/><Field label="Ketentuan laundry (Perhatian)" value={identity.terms??''} onChange={terms=>setIdentity(v=>({...v,terms}))} multiline/><Btn primary label="Simpan Format Nota" disabled={busy} onPress={()=>void command('settings',{identity,messages:data.messages},'Format nota tersimpan.',true)}/></>}
 {data&&section==='petty'&&<><Text style={s.h2}>Petty Cash Outlet</Text><View style={s.block}><Text style={s.muted}>Saldo tersedia</Text><Text style={s.big}>{currency(balance)}</Text><Row label="Dana masuk" value={currency(data.funds.reduce((n,f)=>n+f.amount,0))}/><Row label="Belanja" value={currency(data.expenses.reduce((n,e)=>n+e.amount,0))}/></View>{!fundReview?<><Text style={s.h2}>Tambah dana · 1/2</Text><LocalizedNumberInput accessibilityLabel="Alokasi dana (Rp)" placeholder="Alokasi dana (Rp)" placeholderTextColor={c.muted} value={amount} onChangeText={setAmount} editable={!busy} style={s.input}/><Btn primary label="Lanjut" disabled={busy||!validFundAmount(amount)} onPress={reviewFund}/></>:<View style={s.block}><Text style={s.h2}>Konfirmasi alokasi · 2/2</Text><Row label="Outlet" value={fundReview.outletName}/><Row label="Saldo sebelum alokasi" value={currency(fundReview.balance)}/><Text style={s.muted}>Dana yang ditambahkan</Text><Text style={s.big}>{currency(fundReview.amount)}</Text><Row label="Saldo setelah alokasi" value={currency(fundReview.balance+fundReview.amount)}/><Text style={s.muted}>Berdasarkan saldo saat ditinjau. Saldo aktual diperbarui setelah dana tersimpan.</Text>{fundReview.attempted&&<Text style={s.muted}>Jika status belum diketahui, gunakan konfirmasi ulang pada alokasi yang sama atau Muat ulang POS untuk memeriksa hasil.</Text>}<Btn primary label={busy?'Menyimpan…':'Konfirmasi & Simpan'} disabled={busy} onPress={()=>void confirmFund()}/>{mayEditFund(fundReview)&&<Btn label="Kembali / Ubah" disabled={busy} onPress={editFund}/>}</View>}{data.expenses.slice(0,30).map(e=><View key={e.id} style={s.block}><Row label={e.note} value={currency(e.amount)}/><Text style={s.muted}>{e.date}</Text><Btn label="Koreksi belanja" onPress={()=>setEdit({action:"expense_revision",id:e.id,amount:String(e.amount),note:e.note,reason:""})}/>{e.evidence?.storagePath?<Btn label="Lihat bukti foto" onPress={()=>{void posOwnerEvidence(connection,e.evidence.storagePath).then(setPhoto).catch(e=>setErr(errorText(e)))}}/>:<Text style={s.muted}>Foto tidak tersedia / kedaluwarsa.</Text>}</View>)}{!!photo&&<><Image source={{uri:photo}} resizeMode="contain" style={{width:'100%',height:280}}/><Btn label="Tutup foto" onPress={()=>setPhoto('')}/></>}</>}
 {data&&section==='accounts'&&<><Text style={s.h2}>Akun POS</Text><Text style={s.muted}>Buat username dan password untuk login POS di outlet ini.</Text>
 <View style={{gap:4}}><Text style={s.muted}>Username</Text><TextInput accessibilityLabel="Username" value={username} autoCapitalize="none" autoCorrect={false} editable={!busy} placeholder="contoh: kasir01" placeholderTextColor={c.muted} onChangeText={v=>{setUsername(v);accountRequest.current=null}} style={s.input}/></View>
 <PasswordField label="Password" value={password} disabled={busy} placeholder="Minimal 8 karakter" onChange={v=>{setPassword(v);accountRequest.current=null}}/>
 <Text style={s.muted}>Username 3–32 karakter, huruf/angka/_/- tanpa spasi. Password 8–64 karakter dan tidak dapat dilihat lagi setelah disimpan.</Text>
 <View style={s.row}>{(['pegawai','super_admin'] as const).filter(r=>data.role==='owner'||r==='pegawai').map(r=><Btn key={r} primary={r===role} label={r==='pegawai'?'Pegawai':'Super Admin'} disabled={busy} onPress={()=>{setRole(r);accountRequest.current=null}}/>)}</View>
 {!!username.trim()&&!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(username.trim().toLowerCase())&&<Text style={{color:c.danger}}>Username belum valid (minimal 3 karakter, tanpa spasi).</Text>}{!!password&&(password.length<8||password.length>64||!password.trim())&&<Text style={{color:c.danger}}>Password belum valid (8–64 karakter).</Text>}
 <Btn primary label="Buat Akun POS" disabled={busy||!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(username.trim().toLowerCase())||password.length<8||password.length>64||!password.trim()} onPress={()=>void createAccount()}/>
 <Text style={s.h2}>Daftar akun</Text>{!data.members.length&&<Text style={s.muted}>Belum ada akun pegawai di outlet ini.</Text>}{data.members.map(m=><View style={s.block} key={m.userId}><Text style={s.label}>{m.username??('Akun lama · '+m.userId.slice(-6))}</Text><Row label={m.role==='super_admin'?'Super Admin':'Pegawai'} value={m.active?'Aktif':'Nonaktif'}/><Btn label={m.active?'Nonaktifkan akses':'Aktifkan kembali'} disabled={busy||(data.role==='super_admin'&&m.role==='super_admin')} onPress={()=>void toggleAccount(m)}/>
 {data.role==='owner'&&!m.legacy&&!!m.username&&<Btn label="Lupa Password" disabled={busy} onPress={()=>openReset(m)}/>}
 {resetMember?.userId===m.userId&&<View style={s.block}><Text style={s.h2}>Password baru · {resetMember.username}</Text>
 <Text style={s.muted}>Hak akses tetap sama. Pegawai perlu menggunakan password baru saat masuk kembali.</Text>
 <PasswordField label="Password baru" value={newPassword} disabled={busy} placeholder="Minimal 8 karakter" onChange={v=>{setNewPassword(v);resetRequest.current=null}}/>
 <PasswordField label="Konfirmasi password baru" value={confirmPassword} disabled={busy} placeholder="Ulangi password baru" onChange={setConfirmPassword}/>
 {!!confirmPassword&&newPassword!==confirmPassword&&<Text style={{color:c.danger}}>Konfirmasi password belum sama.</Text>}{!!err&&<Text accessibilityRole="alert" style={{color:c.danger}}>{err}</Text>}
 <Btn primary label="Simpan Password Baru" disabled={busy||newPassword.length<8||newPassword.length>64||!newPassword.trim()||newPassword!==confirmPassword} onPress={()=>void resetPassword()}/>
 <Btn label="Batal" disabled={busy} onPress={closeReset}/></View>}</View>)}</>}

 {data&&section==='orders'&&<>{page!=='transactions'&&<Text style={s.h2}>Order & Pelanggan</Text>}<Field label="Cari pelanggan atau nota" value={query} onChange={setQuery}/>{data.orders.filter(o=>(o.customer+' '+o.number).toLowerCase().includes(query.toLowerCase())).slice(0,100).map(o=><View style={s.block} key={o.id}><Row label={o.customer} ownerName={o.method==='owner_internal'||o.ownerInternal===true} value={(o.method==='owner_internal'||o.ownerInternal===true?'Tarif · ':'')+currency(o.total)}/><Text style={s.muted}>{o.number} · {o.status} · {o.method==='owner_internal'||o.ownerInternal===true?'Lunas · Link Aja':o.payment}</Text><Text style={s.muted}>{o.items.map((i:any)=>i.name+' '+i.actual+' '+i.unit).join(', ')}</Text>{!["CANCELLED","HANDED_OVER"].includes(o.status)&&<><Btn label="Koreksi pelanggan" onPress={()=>setEdit({action:"correct_customer",id:o.id,rowVersion:o.rowVersion,customer:o.customer,phone:o.phone,reason:""})}/><Btn label="Koreksi tahap pengerjaan" onPress={()=>setEdit({action:"correct_stage",id:o.id,rowVersion:o.rowVersion,stage:o.stage??"RECEIVED",reason:""})}/>{o.payment!=="PAID"&&<Btn label="Batalkan order" onPress={()=>setEdit({action:"cancel_order",id:o.id,rowVersion:o.rowVersion,reason:""})}/>}</>}</View>)}{!data.orders.length&&<Text style={s.muted}>Belum ada order asli di outlet ini.</Text>}</>}
 {data&&section==='catalog'&&<><Text style={s.h2}>Harga Layanan · {data.catalog.length} tarif</Text>{data.catalog.map(x=><View key={x.code} style={s.block}><Row label={x.item_name+' · '+x.speed} value={currency(x.unit_price)+'/'+x.unit}/>{x.kind==="service"&&<Btn label="Edit harga" onPress={()=>setEdit({action:"catalog_price",code:x.code,price:String(x.unit_price),reason:""})}/>}</View>)}</>}
 {edit&&<Modal visible transparent animationType="slide" onRequestClose={()=>{if(!busy)setEdit(null)}}><View style={{flex:1,backgroundColor:"#0008",justifyContent:"flex-end"}}><View style={{maxHeight:"90%",backgroundColor:c.surface,borderTopLeftRadius:22,borderTopRightRadius:22,padding:18}}><ScrollView contentContainerStyle={{gap:10,paddingBottom:20}} keyboardShouldPersistTaps="handled"><Text style={s.h2}>Koreksi POS</Text><Text style={s.muted}>Koreksi dicatat dalam audit. Nota yang sudah dibayar tidak dapat dibatalkan tanpa alur refund resmi.</Text>{edit.price!==undefined&&<Field label="Harga baru" value={edit.price} onChange={price=>setEdit(v=>v&&({...v,price}))} numeric/>}{edit.amount!==undefined&&<Field label="Nominal baru" value={edit.amount} onChange={amount=>setEdit(v=>v&&({...v,amount}))} numeric/>}{edit.note!==undefined&&<Field label="Keterangan baru" value={edit.note} onChange={note=>setEdit(v=>v&&({...v,note}))}/>} {edit.customer!==undefined&&<Field label="Nama pelanggan" value={edit.customer} onChange={customer=>setEdit(v=>v&&({...v,customer}))}/>} {edit.phone!==undefined&&<Field label="Nomor WA (62...)" value={edit.phone} onChange={phone=>setEdit(v=>v&&({...v,phone}))} numeric/>}{edit.stage!==undefined&&<View style={s.menu}>{[["RECEIVED","Baru"],["WASHING","Dicuci"],["DRYER","Pengering"],["IRON_QUEUE","Antrian Setrika"],["PACKING","Packing"],["READY","Siap"]].map(([stage,label])=><Btn key={stage} label={label} primary={edit.stage===stage} onPress={()=>setEdit(v=>v&&({...v,stage}))}/>)}</View>}<Field label="Alasan koreksi" value={edit.reason} onChange={reason=>setEdit(v=>v&&({...v,reason}))} multiline/><Btn primary label="Konfirmasi koreksi" disabled={busy||edit.reason.trim().length<3} onPress={()=>void correct()}/><Btn label="Batal" onPress={()=>setEdit(null)} disabled={busy}/></ScrollView></View></View></Modal>}
 {data&&section==='audit'&&<><Text style={s.h2}>Riwayat aktivitas POS</Text>{data.audit.map((a,i)=><Row key={i} label={a.action} value={new Date(a.at).toLocaleString('id-ID')}/>)}{!data.audit.length&&<Text style={s.muted}>Belum ada aktivitas.</Text>}</>}
 </>}</View>
}
const s=StyleSheet.create({passwordToggle:{minHeight:44,minWidth:78,justifyContent:'center',alignItems:'center',paddingHorizontal:8,borderRadius:10,borderWidth:1,borderColor:c.border,backgroundColor:'#251C3A'},passwordToggleText:{fontSize:12,fontWeight:'800',color:'#DDCCFF'},card:{backgroundColor:c.surface,borderWidth:1,borderColor:c.border,borderRadius:18,padding:16,gap:12,maxWidth:700,width:'100%',alignSelf:'center'},heading:{fontSize:20,color:c.text,fontWeight:'800'},h2:{fontSize:18,color:c.text,fontWeight:'800'},muted:{fontSize:12,color:c.muted,lineHeight:18},label:{fontSize:13,color:c.text,fontWeight:'700'},big:{color:'#F6ACD2',fontSize:27,fontWeight:'900'},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},menu:{flexDirection:'row',flexWrap:'wrap',gap:8},tile:{flexGrow:1,flexBasis:'46%',backgroundColor:c.input,borderWidth:1,borderColor:c.border,borderRadius:10,minHeight:48,justifyContent:'center',padding:10},active:{borderColor:'#F6ACD2',backgroundColor:'#322137'},block:{backgroundColor:c.input,borderRadius:12,padding:12,gap:8,borderWidth:1,borderColor:c.border},button:{borderRadius:10,padding:11,minHeight:44,justifyContent:'center',alignItems:'center',backgroundColor:'#251C3A',borderWidth:1,borderColor:'#65518C'},primary:{backgroundColor:'#F6ACD2',borderColor:'#F6ACD2'},btnText:{color:'#DDCCFF',fontWeight:'800',fontSize:13},input:{backgroundColor:c.input,borderWidth:1,borderColor:c.border,borderRadius:10,padding:11,color:c.text,minHeight:44,fontSize:14}});
