import {LocalizedNumberInput} from './src/LocalizedNumberInput';
import {parseLocalizedNumber} from './src/numberInput';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ActivityIndicator,Alert,AppState,Image,Keyboard,KeyboardAvoidingView,Linking,Modal,Platform,Pressable,ScrollView,Share,StatusBar,StyleSheet,Text,TextInput,View,useWindowDimensions} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as ImagePicker from 'expo-image-picker';import * as ImageManipulator from 'expo-image-manipulator';import * as Crypto from 'expo-crypto';import {File,Directory,Paths} from 'expo-file-system';
import {c,radius} from './src/theme';
import {Icon,type IconName} from './src/icon';
import {WorkerClosingSummary} from './src/WorkerClosingSummary';
import {categories,outlets,servicesForOutlet,dettolFor,softenerFor,phoneNumber,customerMessagePermissions,emptyBook,priceItem,nextOrder,nextReceiptNumber,readyStageLabel,requiresDeliveryNotice,cashPayment,activeShift,registeredCustomers,customerNaturalKey,formatCustomerContactName,type RegisteredCustomer,fundBalance,pettySummary,addFund,addExpense,closingState,closeDayPreview,expiry,fmtDate,localDay,millisecondsUntilWibMidnight,rupiah,receiptText,purgePreview,totalOf,selectOrders,dashboardOrders,isExpressOrder,isOverdueOrder,overdueMinutes,isLoyalCustomer,loyaltyFlag,deliveryOptions,deliveryOption,advanceProduction,productionLabels,productionRoute,currentProductionStage,nextProductionStage,stageLabel,deferPayment,selectQrisPreview,confirmQrisPreview,staticQrisDetailsValid,qrisEvidenceReference,confirmStaticQrisPreview,completionReceiptText,isOwnerInternalOrder,isOwnerInternalDraft,finalizeOwnerInternalDraft,paymentMethodLabel,type DeliveryMode,type OrderFilter,type Book,type Order,type Item,type Evidence,type Expense,type Category,type Shift,type Service} from './src/domain';
import {ensureCustomerContact} from './src/phoneContacts';
import {CUSTOMER_SEARCH_DELAY_MS,canCreateCustomer,createCustomerLookupGate,customerLookupKey,customerLookupQuery,exactCustomerPhone,filterDirectoryCustomers,mergeDirectoryCustomers,type DirectoryCustomer} from './src/customerDirectory';
import {validateJpeg,verifyEvidenceCopy} from './src/evidence';
import {evidenceCompressionSteps,evidenceResize,MAX_COMPRESSED_EVIDENCE_BYTES} from './src/evidenceCompression';
import {openWhatsApp,prepareWhatsApp,recordWhatsAppOpened,showReadyNotification,canNotifyViaWhatsApp,canFinishReadyOrder,readyWhatsAppOpened,notifyReadyFromDevice,completeOrderFromDevice,type WhatsAppEvent} from './src/whatsapp';
import {connectedMode,posRestore,posSignIn,posSignOut,posSessionUserId,posBook,posCommand,posUploadExpense,posConfirmStaticQris,posStaticQrisCard,posStartShift,posCloseShift,posCustomerSearch,type LiveOutlet} from './src/live';
import {assertShiftDay,createShiftLifecycle,requiresShift,type OperationalShift,type ShiftGuard} from './src/shiftLifecycle';
const logo=require('./assets/logo.png');const appMetadata:{version:string;android:{versionCode:number};ios:{buildNumber:string}}=require('./app.json').expo;const appVersionLabel='Jadiwangi POS · v'+appMetadata.version+' (build '+(Platform.OS==='ios'?appMetadata.ios.buildNumber:appMetadata.android.versionCode)+')';const KEY='jwpos-preview-book-v1';const tabs=['Beranda','Order','Petty Cash','Closing'] as const;type Tab=typeof tabs[number];const now=()=>new Date().toISOString();const uid=()=>Crypto.randomUUID();const num=(s:string)=>s.trim()?parseLocalizedNumber(s):0;const money=(s:string)=>{const n=num(s);return Number.isSafeInteger(n)?n:NaN};
const CAMERA_DRAFT_KEY='jwpos.expense.camera-draft.v1';
type CameraDraft={scope:string;outletId:string;id:string;note:string;amount:string;at:number};
async function saveCameraDraft(draft:CameraDraft){if(Platform.OS==='android')await SecureStore.setItemAsync(CAMERA_DRAFT_KEY,JSON.stringify(draft));}
async function clearCameraDraft(){if(Platform.OS==='android')await SecureStore.deleteItemAsync(CAMERA_DRAFT_KEY).catch(()=>{});}
async function cameraScope(live:boolean){return live?await posSessionUserId():'preview';}
async function readCameraDraft(live:boolean,choices:typeof outlets):Promise<CameraDraft|undefined>{
 if(Platform.OS!=='android')return;
 const raw=await SecureStore.getItemAsync(CAMERA_DRAFT_KEY);if(!raw)return;
 try{
  const d=JSON.parse(raw) as CameraDraft;
  if(d.scope===await cameraScope(live)&&choices.some(o=>o.id===d.outletId)&&typeof d.id==='string'&&typeof d.note==='string'&&typeof d.amount==='string'&&Number.isFinite(d.at)&&Date.now()>=d.at&&Date.now()-d.at<15*60*1000)return d;
 }catch{}
 await clearCameraDraft();
}
const labels:Record<string,string>={RECEIVED:'Baru',IN_PROGRESS:'Diproses',READY:'Siap diambil',HANDED_OVER:'Selesai',CANCELLED:'Batal',UNPAID:'Belum lunas',PENDING:'QRIS pending',PAID:'Lunas',EXPIRED:'Kedaluwarsa',FAILED:'Gagal'};
function Button({label,onPress,kind='primary',disabled=false}:{label:string;onPress:()=>void;kind?:'primary'|'soft'|'outline'|'danger';disabled?:boolean}){return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({pressed})=>[s.btn,kind==='primary'?{backgroundColor:c.brandDeep}:kind==='soft'?{backgroundColor:c.brandSoft}:kind==='danger'?{backgroundColor:c.redSoft}:{backgroundColor:c.surface,borderColor:c.border,borderWidth:1},(pressed||disabled)&&{opacity:.55}]}><Text style={[s.btnText,{color:kind==='primary'?c.white:kind==='danger'?c.red:c.brandDeep}]}>{label}</Text></Pressable>}
function Label({children}:{children:React.ReactNode}){return <Text style={s.label}>{children}</Text>}
function Field({label,value,onChangeText,placeholder,numeric=false,multiline=false,ownerName=false}:{label:string;value:string;onChangeText:(t:string)=>void;placeholder?:string;numeric?:boolean;multiline?:boolean;ownerName?:boolean}){return <View style={s.fieldWrap}><Label>{label}</Label>{numeric?<LocalizedNumberInput accessibilityLabel={label} style={s.input} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={c.muted}/>:<TextInput accessibilityLabel={label} style={[s.input,multiline&&{height:80,textAlignVertical:'top'},ownerName&&{color:c.ownerName,fontWeight:'800'}]} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={c.muted} multiline={multiline}/>}</View>}
function LoginPasswordField({value,onChange}:{value:string;onChange:(text:string)=>void}){
 const [visible,setVisible]=useState(false);
 useEffect(()=>{if(!value)setVisible(false)},[value]);
 useEffect(()=>{const sub=AppState.addEventListener('change',state=>{if(state!=='active')setVisible(false)});return()=>sub.remove()},[]);
 return <View style={s.fieldWrap}><Label>Password</Label><View style={{flexDirection:'row',alignItems:'center',gap:7}}><TextInput accessibilityLabel="Password" style={[s.input,{flex:1,minWidth:0}]} secureTextEntry={!visible} value={value} onChangeText={onChange} autoCapitalize="none" autoCorrect={false} placeholder="Password" placeholderTextColor={c.muted}/><Pressable accessibilityRole="button" accessibilityLabel={visible?'Sembunyikan password':'Lihat password'} onPress={()=>setVisible(v=>!v)} style={s.passwordToggle}><Text style={s.passwordToggleText}>{visible?'Sembunyi':'Lihat'}</Text></Pressable></View></View>;
}
function AppVersion(){return <Text selectable style={s.footer}>{appVersionLabel}</Text>}
function Card({children,style}:{children:React.ReactNode;style?:object}){return <View style={[s.card,style]}>{children}</View>}
function Pill({text,tone='neutral'}:{text:string;tone?:'neutral'|'good'|'warn'|'bad'}){const color=tone==='good'?c.green:tone==='warn'?c.orange:tone==='bad'?c.red:c.brandDeep;const backgroundColor=tone==='good'?c.greenSoft:tone==='warn'?c.orangeSoft:tone==='bad'?c.redSoft:c.brandSoft;return <View style={[s.pill,{backgroundColor}]}><Text style={[s.pillText,{color}]}>{text}</Text></View>}
function Header({title,subtitle,action}:{title:string;subtitle?:string;action?:React.ReactNode}){return <View style={s.sectionHead}><View style={{flex:1}}><Text style={s.h1}>{title}</Text>{subtitle&&<Text style={s.muted}>{subtitle}</Text>}</View>{action}</View>}
function Metric({label,value,hint}:{label:string;value:string;hint?:string}){return <Card style={{flex:1,minWidth:140}}><Text style={s.muted}>{label}</Text><Text style={s.stat}>{value}</Text>{hint&&<Text style={s.small}>{hint}</Text>}</Card>}
// Android may deliver a camera result through ImagePicker's pending-result API when returning
// from its external camera Activity. Accept one result per attempt, independent of resume ordering.
function Photo({value,onChange,onBusyChange,onPreviewReady,beforeCapture,recover,allowLibrary=false,disabled=false}:{value?:Evidence;onChange:(e:Evidence)=>void;onBusyChange:(busy:boolean)=>void;onPreviewReady:(ready:boolean)=>void;beforeCapture:()=>Promise<void>;recover?:boolean;allowLibrary?:boolean;disabled?:boolean}){
 const [busy,setBusy]=useState(false),[previewError,setPreviewError]=useState(''),[loadedUri,setLoadedUri]=useState(''),[sizeKb,setSizeKb]=useState<number|null>(null);
 const mounted=useRef(true),attempt=useRef(0),inFlight=useRef(false),launched=useRef(false),claimed=useRef(false);
 const busyChange=useRef(onBusyChange),valueChange=useRef(onChange),previewReady=useRef(onPreviewReady);busyChange.current=onBusyChange;valueChange.current=onChange;previewReady.current=onPreviewReady;
 async function finish(id:number){if(id!==attempt.current)return;launched.current=false;if(mounted.current)await clearCameraDraft();if(id!==attempt.current)return;inFlight.current=false;if(mounted.current){setBusy(false);busyChange.current(false);}}
 async function accept(result:ImagePicker.ImagePickerResult|ImagePicker.ImagePickerErrorResult,id:number){
  if(!mounted.current||id!==attempt.current||!inFlight.current||claimed.current)return;
  claimed.current=true;
  try{
   if('code' in result)throw Error(result.message||'Kamera tidak mengembalikan foto.');
   if(result.canceled)return;
   const a=result.assets?.[0];if(!a?.uri)throw Error('Kamera tidak mengembalikan foto.');
   let compressed:ImageManipulator.ImageResult|undefined;
   let compressedSize=0;
   for(const step of evidenceCompressionSteps){
    const resize=evidenceResize(a.width,a.height,step.maxEdge);
    const candidate=await ImageManipulator.manipulateAsync(a.uri,resize?[{resize}]:[],{compress:step.quality,format:ImageManipulator.SaveFormat.JPEG});
    const bytes=Platform.OS==='web'?await(await fetch(candidate.uri)).arrayBuffer():await new File(candidate.uri).arrayBuffer();
    if(bytes.byteLength<=MAX_COMPRESSED_EVIDENCE_BYTES){validateJpeg(bytes);compressed=candidate;compressedSize=bytes.byteLength;break;}
    if(Platform.OS!=='web'&&candidate.uri!==a.uri){try{new File(candidate.uri).delete()}catch{}}
   }
   if(!compressed)throw Error('Foto masih terlalu besar. Ambil ulang dengan struk terlihat jelas dan pencahayaan cukup.');
   let uri=compressed.uri;
   if(Platform.OS!=='web'){
    const dir=new Directory(Paths.document,'pos-preview-evidence');dir.create({idempotent:true,intermediates:true});
    const source=new File(uri),f=new File(dir,uid()+'.jpg');
    await verifyEvidenceCopy(()=>source.copy(f),()=>f.arrayBuffer(),()=>{if(source.uri!==a.uri)source.delete()},()=>{if(f.exists)f.delete()},compressedSize);
    uri=f.uri;
   }
   // Do not mark placeholder or empty/unreadable files as evidence. Use a unique local URI
   // for React Native Image and upload the same checked bytes when saving.
   validateJpeg(Platform.OS==='web'?await(await fetch(uri)).arrayBuffer():await new File(uri).arrayBuffer());
   if(!mounted.current||id!==attempt.current)return;
   const capturedAt=now();setPreviewError('');setLoadedUri('');setSizeKb(Math.ceil(compressedSize/1024));previewReady.current(false);valueChange.current({uri,capturedAt,expiresAt:expiry(capturedAt),verified:true});
  }catch(e){if(mounted.current){setPreviewError('Foto belum dapat disimpan. Coba ambil ulang atau pilih foto dari galeri.');Alert.alert('Foto belum tersedia','Foto belum dapat disimpan. Coba ambil ulang atau pilih foto dari galeri.');}}
  finally{await finish(id);}
 }
 useEffect(()=>{
  mounted.current=true;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const sub=AppState.addEventListener('change',state=>{
   if(state!=='active'||Platform.OS!=='android'||!launched.current||claimed.current)return;
   const id=attempt.current;clearTimeout(timer);
   timer=setTimeout(()=>{if(!mounted.current||id!==attempt.current||!inFlight.current||claimed.current)return;
    void ImagePicker.getPendingResultAsync().then(result=>{if(result)void accept(result,id);}).catch(()=>{/* the regular camera promise can still resolve */});
   },250);
  });
  if(recover&&Platform.OS==='android'){
   const id=++attempt.current;inFlight.current=true;claimed.current=false;setBusy(true);busyChange.current(true);
   void (async()=>{
    for(let i=0;i<8&&mounted.current&&id===attempt.current&&!claimed.current;i++){
     const value=await ImagePicker.getPendingResultAsync().catch(()=>null);
     if(value){await accept(value,id);return;}
     await new Promise<void>(resolve=>setTimeout(resolve,250));
    }
    if(mounted.current&&id===attempt.current&&!claimed.current){await finish(id);setPreviewError('Foto sebelumnya belum dapat dipulihkan. Silakan ambil ulang.');}
   })();
  }
  return()=>{mounted.current=false;clearTimeout(timer);sub.remove();};
 },[]);
 async function capture(fromLibrary=false){
  if(inFlight.current||disabled)return;
  const id=++attempt.current;inFlight.current=true;claimed.current=false;setBusy(true);busyChange.current(true);Keyboard.dismiss();
  try{
   if(Platform.OS==='web'||fromLibrary){await accept(await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:.6}),id);return;}
   // Permission dialog may interrupt the first Android camera launch. Let the host return to
   // foreground before opening the native camera, rather than asking the cashier to tap twice.
   const perm=await ImagePicker.requestCameraPermissionsAsync();if(!perm.granted)throw Error('Izinkan kamera untuk mengambil foto bukti.');
   if(AppState.currentState!=='active')await new Promise<void>(resolve=>{
    let sub:ReturnType<typeof AppState.addEventListener>|undefined;
    const done=()=>{clearTimeout(timeout);sub?.remove();resolve();};
    const timeout=setTimeout(done,1500);sub=AppState.addEventListener('change',state=>{if(state==='active')done();});
    if(AppState.currentState==='active')done();
   });
   await new Promise<void>(resolve=>setTimeout(resolve,150));
   if(!mounted.current||id!==attempt.current)return;
   // Ignore a result left by a previous, unrelated capture before beginning this request.
   if(Platform.OS==='android'){await ImagePicker.getPendingResultAsync().catch(()=>null);await beforeCapture();}
   launched.current=true;
   const result=await ImagePicker.launchCameraAsync({mediaTypes:['images'],quality:.7});
   if(Platform.OS==='android'&&result.canceled&&!claimed.current){
    const pending=await ImagePicker.getPendingResultAsync().catch(()=>null);
    if(pending){await accept(pending,id);return;}
   }
   await accept(result,id);
  }catch(e){
   if(Platform.OS==='android'&&launched.current&&!claimed.current){const pending=await ImagePicker.getPendingResultAsync().catch(()=>null);if(pending){await accept(pending,id);return;}}
   if(!claimed.current){claimed.current=true;if(mounted.current)Alert.alert('Foto belum tersedia',e instanceof Error?e.message:String(e));await finish(id);}
  }
 }
 return <View style={s.photo}>{value?.uri?<Image key={value.uri} source={{uri:value.uri}} resizeMode="contain" style={{height:132,width:'100%',borderRadius:12,backgroundColor:c.white}} onError={()=>{setPreviewError('Pratinjau gagal dimuat. Silakan ambil ulang.');previewReady.current(false)}} onLoad={()=>{setLoadedUri(value.uri);setPreviewError('');previewReady.current(true)}}/>:<Text style={s.muted}>Foto bukti wajib • JPG terkompresi</Text>}
  <Button label={busy?'Memproses foto…':value?.uri?'Ambil ulang foto':Platform.OS==='web'?'Pilih foto bukti':'Ambil foto'} onPress={()=>void capture()} disabled={busy||disabled} kind="outline"/>{allowLibrary&&Platform.OS!=='web'&&<Button label="Pilih foto / screenshot" onPress={()=>void capture(true)} disabled={busy||disabled} kind="outline"/>}
  {previewError?<Text style={{color:c.red}}>{previewError}</Text>:value?.uri?<Text style={s.small}>{loadedUri===value.uri?'Foto bukti siap disimpan.'+(sizeKb===null?'':' · '+sizeKb+' KB'):'Memuat pratinjau foto…'}</Text>:null}</View>;
}
function Dialog({title,children,onClose}:{title:string;children:React.ReactNode;onClose:()=>void}){return <Modal visible transparent animationType="slide" onRequestClose={onClose}><View style={s.overlay}><View style={s.sheet}><View style={s.sectionHead}><Text style={s.h2}>{title}</Text><Pressable accessibilityRole="button" accessibilityLabel="Tutup" onPress={onClose}><Text style={{fontSize:26,color:c.muted}}>×</Text></Pressable></View><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:12,paddingBottom:18}}>{children}</ScrollView></View></View></Modal>}
const filters:readonly {id:OrderFilter;label:string}[]=[{id:'ACTIVE',label:'Aktif'},{id:'RECEIVED',label:'Baru'},{id:'IN_PROGRESS',label:'Proses'},{id:'READY',label:'Siap'},{id:'HANDED_OVER',label:'Selesai'}];
const filterNames:Record<OrderFilter,string>={ACTIVE:'Order',TODAY:'Order Hari Ini',TODAY_ACTIVE:'Order Aktif Hari Ini',INCOME_TODAY:'Pemasukan Hari Ini',PROCESSING:'Sedang Diproses',OVERDUE:'Order Terlambat',RECEIVED:'Order Baru',IN_PROGRESS:'Sedang Diproses',READY:'Siap Diambil/Antar',HANDED_OVER:'Order Selesai'};
function DashboardTile({label,value,hint,icon,alert,onPress}:{label:string;value:number;hint:string;icon:IconName;alert?:boolean;onPress:()=>void}){return <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value}`} onPress={onPress} style={({pressed})=>[s.dashboardTile,alert&&{borderColor:c.red},pressed&&{opacity:.7}]}><View style={s.line}><View style={[s.tileIcon,alert&&{backgroundColor:c.redSoft}]}><Icon name={icon} size={24} color={alert?c.red:c.brandDeep}/></View><Icon name="chevron" size={16} color={alert?c.red:c.muted}/></View><Text style={[s.tileValue,alert&&{color:c.red}]}>{value}</Text><Text style={s.tileLabel}>{label}</Text><Text style={[s.small,{fontSize:10.5,lineHeight:15}]}>{hint}</Text></Pressable>}
function AppShell({live,onLogout}:{live?:LiveOutlet[];onLogout?:()=>void}={}){const {width}=useWindowDimensions();const wide=width>=760;const [tab,setTab]=useState<Tab>('Beranda'),[book,setBook]=useState<Book>(emptyBook),[outletId,setOutletId]=useState(live?.[0]?.id??outlets[0].id),[loading,setLoading]=useState(true),[modal,setModal]=useState<'new'|'expense'|'fund'|'outlet'|null>(null),[selected,setSelected]=useState<string|null>(null),[checkout,setCheckout]=useState<'create'|'pay'|'finish'|null>(null),[filter,setFilter]=useState<OrderFilter>('ACTIVE'),[search,setSearch]=useState(''),[toast,setToast]=useState(''),[clock,setClock]=useState(now()),[restoredExpense,setRestoredExpense]=useState<CameraDraft>();const restoreChecked=useRef(false);
const available=live??outlets;const outlet=available.find(o=>o.id===outletId)!;const role=live?.find(o=>o.id===outletId)?.role;const [liveCatalog,setLiveCatalog]=useState<Service[]>([]),[loadError,setLoadError]=useState('');const remoteLock=useRef(false),readCounter=useRef(0);const completionDrafts=useRef(new Map<string,string>()),readyNoticeDrafts=useRef(new Map<string,string>());const activeRef=useRef(outletId);activeRef.current=outletId;const shiftLifecycle=useRef(createShiftLifecycle({start:posStartShift,close:posCloseShift})).current;const [shiftState,setShiftState]=useState<{outletId:string;value:OperationalShift}>(),[shiftFailure,setShiftFailure]=useState<{outletId:string;day:string;message:string}>();const shift=activeShift(book,outletId);const orders=book.orders.filter(o=>o.outletId===outletId);const expenses=book.expenses.filter(e=>e.outletId===outletId);const today=localDay(clock);const visibleShift=shiftState?.outletId===outletId&&shiftState.value.day===today?shiftState.value:undefined;const visibleShiftFailure=shiftFailure?.outletId===outletId&&shiftFailure.day===today?shiftFailure.message:undefined;const stats=useMemo(()=>dashboardOrders(book,outletId,clock),[book,outletId,clock]);const queue=useMemo(()=>selectOrders(book,outletId,filter,clock,search),[book,outletId,filter,clock,search]);const outletFund=fundBalance(book,outletId);const drafts=(book.checkoutDrafts??[]).filter(o=>o.outletId===outletId),curr=orders.find(o=>o.id===selected)??drafts.find(o=>o.id===selected);
useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>;
  const refreshClock=()=>{clearTimeout(timer);const at=now();setClock(at);timer=setTimeout(refreshClock,Math.min(30000,millisecondsUntilWibMidnight(at)));};
  refreshClock();
  // Android/iOS pause JS timers in the background; refresh immediately on resume.
  const sub=AppState.addEventListener('change',state=>{if(state==='active')refreshClock();});
  return()=>{clearTimeout(timer);sub.remove();};
 },[]);
useEffect(()=>{if(live)return;let alive=true;AsyncStorage.getItem(KEY).then(raw=>{if(!alive||!raw)return;const x=purgePreview(JSON.parse(raw),now());setBook(x.book);if(Platform.OS!=='web')for(const uri of x.uris){try{const f=new File(uri);if(f.exists)f.delete()}catch{}}}).catch(()=>setToast('Data uji tidak dapat dipulihkan.')).finally(()=>{if(alive)setLoading(false)});return()=>{alive=false}},[]);
useEffect(()=>{if(!live&&!loading)AsyncStorage.setItem(KEY,JSON.stringify(book)).catch(()=>setToast('Penyimpanan lokal gagal.'))},[book,loading]);useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),3500);return()=>clearTimeout(t)},[toast]);const notify=(t:string)=>setToast(t);const safe=(fn:()=>void)=>{try{fn()}catch(e){notify(e instanceof Error?e.message:String(e))}};async function readLive(id=outletId){const ticket=++readCounter.current;const data=await posBook(id);if(activeRef.current===id&&ticket===readCounter.current){setBook(data);setLiveCatalog(data.catalog);setLoadError('');}return data}
async function refreshShift(id=outletId,day=today){
 if(!live)return;
 if(activeRef.current===id)setShiftFailure(undefined);
 try{
  const value=await shiftLifecycle.ensure(id,day);
  if(activeRef.current===id&&localDay(now())===day)setShiftState({outletId:id,value});
 }catch(e){if(activeRef.current===id&&localDay(now())===day)setShiftFailure({outletId:id,day,message:e instanceof Error?e.message:String(e)});}
}
async function prepareMutation(id:string,day:string):Promise<ShiftGuard>{
 assertShiftDay(day);if(activeRef.current!==id)throw Error('Outlet berubah. Periksa transaksi kembali.');
 const value=await shiftLifecycle.ensure(id,day,true);
 assertShiftDay(day);if(activeRef.current!==id)throw Error('Outlet berubah. Periksa transaksi kembali.');
 setShiftState({outletId:id,value});setShiftFailure(undefined);
 return {expectedShiftId:value.shiftId,expectedDay:value.day};
}
async function command(action:string,data:object={}){if(remoteLock.current)throw Error('Tunggu sinkronisasi sebelumnya.');remoteLock.current=true;const id=outletId,day=today;try{const guard=requiresShift(action)?await prepareMutation(id,day):undefined;const result=await posCommand(id,action,data,guard);try{await readLive(id)}catch{notify('Data tersimpan, muat ulang untuk menyegarkan tampilan.');}return result;}finally{remoteLock.current=false}}
useEffect(()=>{if(live)void refreshShift(outletId,today);},[outletId,today,!!live]);
useEffect(()=>{if(!live)return;let alive=true;setLoading(true);setBook(emptyBook);setLiveCatalog([]);setLoadError('');readLive(outletId).catch(e=>{if(alive)setLoadError(String(e.message??e))}).finally(()=>{if(alive)setLoading(false)});const reload=()=>{if(!remoteLock.current)readLive(outletId).catch(e=>{if(alive)setToast('Sinkronisasi gagal: '+String(e.message??e))})};const timer=setInterval(reload,30000);const sub=AppState.addEventListener('change',s=>{if(s==='active')reload()});return()=>{alive=false;clearInterval(timer);sub.remove()}},[outletId,!!live]);
useEffect(()=>{
  if(loading||restoreChecked.current)return;restoreChecked.current=true;
  let alive=true;
  void readCameraDraft(!!live,available).then(draft=>{if(alive&&draft){
   if(draft.outletId!==outletId){if(live)setLoading(true);setOutletId(draft.outletId);}
   setRestoredExpense(draft);setTab('Petty Cash');
  }}).catch(()=>{});
  return()=>{alive=false;};
 },[loading]);
 useEffect(()=>{
  if(!loading&&restoredExpense?.outletId===outletId)setModal('expense');
 },[loading,restoredExpense,outletId]);
function finalizePreview(o:Order):Order{
 const at=now();return {...o,isDraft:false,number:nextReceiptNumber(book,outlet,at),createdAt:at,dueAt:new Date(Date.parse(at)+Math.max(...o.items.map(i=>i.minutes))*60000).toISOString()};
}
function acceptFinalized(result:Order){
 if(activeRef.current!==result.outletId)return;
 setBook(b=>({...b,checkoutDrafts:(b.checkoutDrafts??[]).filter(x=>x.id!==result.id),orders:[result,...b.orders.filter(x=>x.id!==result.id)]}));
 if(result.phone&&!book.orders.some(o=>o.phone===result.phone))void ensureCustomerContact(formatCustomerContactName(outlet.name,result.customer),result.phone).catch(()=>{});
}
async function persistStaticQris(o:Order,requestId:string,amount:number,reference:string,checked:boolean,evidence:Evidence){
 if(remoteLock.current)throw Error('Tunggu sinkronisasi sebelumnya.');
 remoteLock.current=true;
 try{
  const result=live?await posConfirmStaticQris(o,requestId,amount,reference,checked,evidence,await prepareMutation(o.outletId,today)):confirmStaticQrisPreview(o,amount,reference,checked,evidence,now());
  if(o.isDraft)acceptFinalized(live?result:finalizePreview(result));else if(activeRef.current===o.outletId)setBook(b=>({...b,orders:b.orders.map(x=>x.id===result.id?{...result,messageSettings:x.messageSettings??result.messageSettings}:x)}));
  notify(live?'QRIS lunas · bukti tersimpan':'Pembayaran QRIS uji tersimpan');
 }catch(e){if(live)void readLive().catch(()=>{});throw e;}finally{remoteLock.current=false}
}
async function persistOwnerInternal(o:Order){
 if(!live)throw Error('Pembayaran internal hanya tersedia pada POS terhubung.');
 try{
  const result=await finalizeOwnerInternalDraft(o,payload=>command('checkout_finalize',payload));
  acceptFinalized(result);notify('Link Aja lunas · order tersimpan');
 }catch(e){void readLive().catch(()=>{});throw e;}
}
function startIroning(o:Order){
 if(!o.id||o.stage!=='IRON_QUEUE'||o.status!=='IN_PROGRESS'||o.ironingWorker)return;
 if(live){void command('start_ironing',{id:o.id,rowVersion:o.rowVersion}).then(result=>{if(result?.id===o.id&&activeRef.current===outletId)setBook(b=>({...b,orders:b.orders.map(x=>x.id===o.id?{...result,messageSettings:x.messageSettings??result.messageSettings}:x)}));notify('Pengerjaan setrika tercatat');}).catch(e=>{notify(String(e.message??e));void readLive().catch(()=>{});});return;}
 setBook(b=>({...b,orders:b.orders.map(x=>x.id===o.id?{...x,ironingWorker:'Pegawai uji',ironingStartedAt:now()}:x)}));
}
async function persistReadyNotice(o:Order){
 if(o.status!=='READY'||!readyWhatsAppOpened(o))throw Error('Pemberitahuan belum dibuka.');
 if(live){const result=await command('order',o);if(result?.id!==o.id||result.status!=='READY'||!readyWhatsAppOpened(result))throw Error('Pemberitahuan belum tersimpan.');if(activeRef.current===outletId)setBook(b=>({...b,orders:b.orders.map(x=>x.id===result.id?{...result,messageSettings:x.messageSettings??result.messageSettings}:x)}));}
 else setBook(b=>({...b,orders:b.orders.map(x=>x.id===o.id?o:x)}));
}
async function persistCompletion(o:Order){if(o.status!=='HANDED_OVER'||o.payment!=='PAID')throw Error('Order harus siap dan lunas.');if(live){const result=await command('order',o);if(result?.id!==o.id||result.status!=='HANDED_OVER'||result.payment!=='PAID')throw Error('Serah terima belum terkonfirmasi. Muat ulang order dan jangan kirim ulang pesan sebelum memeriksa WA.');if(activeRef.current===outletId)setBook(b=>({...b,orders:b.orders.map(x=>x.id===result.id?{...result,messageSettings:x.messageSettings??result.messageSettings}:x)}));}else setBook(b=>({...b,orders:b.orders.map(x=>x.id===o.id?o:x)}));completionDrafts.current.delete(o.id);notify('Order selesai tersimpan.');}
function saveOrder(o:Order){
 if(o.isDraft){
  if(isOwnerInternalOrder(o)){notify('Gunakan Link Aja untuk nota ini.');return;}
  const mode=o.payment==='PAID'&&o.method==='cash'?'cash':o.paymentDeferred?'deferred':null;
  if(!mode){notify('Selesaikan pilihan pembayaran draft.');return}
  if(live){void command('checkout_finalize',{id:o.id,rowVersion:o.rowVersion,mode,cashReceived:o.cashReceived}).then(result=>{if(result?.id!==o.id||result.isDraft)throw Error('Pesanan belum terkonfirmasi.');acceptFinalized(result);notify('Order berhasil dibuat');}).catch(e=>{notify(String(e.message??e));void readLive().catch(()=>{})});}
  else{acceptFinalized(finalizePreview(o));notify('Order uji berhasil dibuat');}return;
 }
 if(live){void command('order',o).then(result=>{if(activeRef.current===outletId&&result?.id)setBook(b=>({...b,orders:b.orders.map(x=>x.id===result.id?{...result,messageSettings:x.messageSettings??result.messageSettings}:x)}));notify('Order tersimpan di Supabase')}).catch(e=>{notify(String(e.message??e));void readLive().catch(()=>{})});return;}
 setBook(b=>({...b,orders:b.orders.map(x=>x.id===o.id?o:x)}));
}function openTab(t:Tab){setCheckout(null);setSelected(null);setTab(t);if(t==='Order'){setFilter('ACTIVE');setSearch('')}}function drill(f:OrderFilter){setCheckout(null);setSelected(null);setSearch('');setFilter(f);setTab('Order')}
if(loadError&&live)return <SafeAreaView style={s.loading}><Text style={s.h2}>Data outlet tidak dapat dimuat.</Text><Text style={s.muted}>{loadError}</Text><Button label="Muat ulang" onPress={()=>{setLoading(true);readLive().catch(e=>setLoadError(String(e.message??e))).finally(()=>setLoading(false))}}/><Button label="Keluar" kind="outline" onPress={()=>onLogout?.()}/></SafeAreaView>;
if(live&&!visibleShift&&visibleShiftFailure)return <SafeAreaView style={s.loading}><Text style={s.h2}>Shift belum siap.</Text><Text style={s.muted}>{visibleShiftFailure}</Text><Button label="Muat ulang" onPress={()=>void refreshShift()}/><Button label="Keluar" kind="outline" onPress={()=>onLogout?.()}/></SafeAreaView>;
if(loading||(live&&!visibleShift))return <View style={s.loading}><Image source={logo} style={{width:100,height:100,borderRadius:25}}/><ActivityIndicator color={c.brand}/></View>;
return <SafeAreaView style={s.root} edges={['top','bottom']}><StatusBar barStyle="dark-content"/><View style={s.top}><Image source={logo} style={s.logo}/><View style={{flex:1}}><Text style={s.brand}>Jadiwangi POS</Text><Text style={s.small}>Kasir & operasional</Text></View><Pressable accessibilityRole="button" onPress={()=>setModal('outlet')} style={s.outlet}><View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:6}}><View style={{flexShrink:1}}><Text style={{color:c.brandDeep,fontWeight:'800',fontSize:13}}>{outlet.name}</Text><Text style={s.tiny}>Outlet aktif</Text></View><Icon name="chevron" size={14}/></View></Pressable></View><View style={s.banner}><Text style={s.bannerText}>{live?'Terhubung Supabase':'Versi uji lokal · sinkronisasi belum aktif'}</Text></View><View style={{flex:1}}><ScrollView style={{flex:1}} contentContainerStyle={[s.content,wide&&{padding:24,maxWidth:1260,width:'100%',alignSelf:'center'}]} keyboardShouldPersistTaps="handled">
{tab==='Beranda'&&<><Header title="Beranda" subtitle={new Intl.DateTimeFormat('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'}).format(new Date(clock))}/><View style={s.dashboardGrid}><DashboardTile label="Order Aktif Hari Ini" value={stats.todayActive} hint="Belum selesai" icon="order" onPress={()=>drill('TODAY_ACTIVE')}/><DashboardTile label="Sedang Diproses" value={stats.processing} hint="Dalam antrean proses" icon="washer" onPress={()=>drill('PROCESSING')}/></View><View style={s.dashboardGrid}><DashboardTile label="Siap Diambil/Antar" value={stats.ready} hint="Menunggu serah terima" icon="ready" onPress={()=>drill('READY')}/><DashboardTile label="Order Terlambat" value={stats.overdue} hint="Melewati waktu selesai" icon="clock" alert={stats.overdue>0} onPress={()=>drill('OVERDUE')}/></View><AppVersion/></>}
{tab==='Order'&&(!curr?<><Header title={filterNames[filter]} subtitle={`Antrean pesanan · ${outlet.name}`}/><TextInput accessibilityLabel="Cari order" placeholder="Cari nama, no. nota atau WhatsApp" value={search} onChangeText={setSearch} style={s.input} placeholderTextColor={c.muted}/><View style={s.orderFilters}>{filters.map(f=><Pressable key={f.id} accessibilityRole="button" accessibilityState={{selected:filter===f.id}} onPress={()=>setFilter(f.id)} style={[s.filter,s.filterCompact,filter===f.id&&{backgroundColor:c.brandDeep,borderColor:c.brandDeep}]}><Text style={{fontSize:12,fontWeight:'700',color:filter===f.id?c.white:c.muted}}>{f.label}</Text></Pressable>)}</View>{!filters.some(f=>f.id===filter)&&<View style={s.line}><Pill text={filterNames[filter]} tone={filter==='OVERDUE'?'bad':'neutral'}/><Pressable onPress={()=>setFilter('ACTIVE')}><Text style={s.link}>Reset filter</Text></Pressable></View>}{filter==='ACTIVE'&&drafts.length>0&&<Card style={{backgroundColor:c.brandSoft}}><Text style={s.h2}>Draft pembayaran · {drafts.length}</Text>{drafts.map(d=><Pressable accessibilityRole="button" key={d.id} onPress={()=>{setSelected(d.id);setCheckout('create')}} style={s.line}><View style={{flex:1}}><CustomerName name={d.customer} loyal={isLoyalCustomer(book,d.phone,d)} ownerInternal={isOwnerInternalOrder(d)}/><Text style={s.small}>Lanjutkan pembayaran</Text></View><Text style={s.h2}>{rupiah(d.total)}</Text><Icon name="chevron" size={16}/></Pressable>)}</Card>}<View style={s.line}><Text style={s.h2}>{queue.length} {filter==='INCOME_TODAY'?'pembayaran':'order'}</Text><Text style={s.link}>{filter==='INCOME_TODAY'?'Terbaru dahulu':filter==='HANDED_OVER'?'Selesai terbaru':'Express · terbaru'}</Text></View>{queue.map(o=><OrderRow key={o.id} order={o} loyal={isLoyalCustomer(book,o.phone,o)} at={clock} onPress={()=>{setCheckout(null);setSelected(o.id)}}/>)}{queue.length===0&&<Card><Text style={s.empty}>{orders.length===0?'Belum ada order di outlet ini.':'Tidak ada order sesuai filter.'}</Text></Card>}</>:<OrderDetail key={curr.id} order={curr} outlet={outlet} shift={shift} loyal={isLoyalCustomer(book,curr.phone,curr)} at={clock} checkout={checkout} onCheckout={setCheckout} onBack={()=>{setCheckout(null);setSelected(null)}} onSave={o=>{saveOrder(o);if(!live)notify('Order diperbarui')}} onComplete={persistCompletion} onReadyNotice={persistReadyNotice} readyNoticeDrafts={readyNoticeDrafts.current} onStartIroning={startIroning} onStaticQris={persistStaticQris} onOwnerInternal={persistOwnerInternal} completionDrafts={completionDrafts.current} safe={safe} live={!!live}/>)}
{tab==='Petty Cash'&&<PettyCashPanel book={book} outlet={outlet} onBelanja={()=>{setRestoredExpense(undefined);setModal('expense')}} onFund={()=>setModal('fund')} canFund={!live||role==='owner'||role==='super_admin'} live={!!live}/>}
{tab==='Closing'&&<DailyClosingPanel book={book} outletId={outletId} clock={clock} live={!!live} liveShift={visibleShift} worker={book.currentWorker} onLogout={live?()=>{if(remoteLock.current){notify('Tunggu sinkronisasi selesai.');return;}onLogout?.();}:undefined} onClose={async()=>{try{const at=now();if(localDay(at)!==today){setClock(at);throw Error('Hari sudah berganti. Periksa rekap hari ini sebelum closing.');}if(live){
 if(remoteLock.current)throw Error('Tunggu sinkronisasi sebelumnya.');
 if(!visibleShift||visibleShift.closedAt)throw Error('Tidak ada shift aktif untuk closing.');
 remoteLock.current=true;try{const closed=await shiftLifecycle.end(outletId,today,visibleShift.shiftId);if(activeRef.current===outletId&&localDay(now())===today)setShiftState({outletId,value:closed});await readLive(outletId).catch(()=>notify('Closing tersimpan. Muat ulang data.'));notify('Closing shift tersimpan. Jadiwangi App dapat membaca rekap ini.');return;}finally{remoteLock.current=false;}
 }const updated=closeDayPreview(book,outletId,at);await AsyncStorage.setItem(KEY,JSON.stringify(updated));setBook(updated);notify('Closing uji tersimpan lokal; belum terkirim ke Owner')}catch(e){notify(e instanceof Error?e.message:'Penyimpanan closing gagal')}}}/>}

</ScrollView></View><View style={s.bottom}><View style={s.bottomInner}>{[tabs[0],tabs[1],'CREATE',tabs[2],tabs[3]].map((t,i)=>t==='CREATE'?<Pressable key={t} accessibilityRole="button" accessibilityLabel="Buat Order Baru" onPress={()=>setModal('new')} style={s.createNav}><View style={s.createCircle}><Icon name="plus" size={27} color={c.white}/></View><Text style={s.createLabel}>Buat Order</Text></Pressable>:<Pressable key={t} accessibilityRole="tab" accessibilityState={{selected:tab===t}} onPress={()=>openTab(t as Tab)} style={s.nav}><View style={[s.navIconWrap,tab===t&&{backgroundColor:c.brandSoft}]}><Icon name={(['home','order','plus','wallet','clock'] as const)[i]} size={22} color={tab===t?c.brandDeep:c.muted}/></View><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={[s.navText,tab===t&&{color:c.brandDeep,fontWeight:'800'}]}>{t}</Text></Pressable>)}</View></View>{toast!==''&&<View style={s.toast}><Text style={{fontWeight:'700',color:c.white}}>{toast}</Text></View>}
{modal==='outlet'&&<Dialog title={live?"Pilih outlet":"Pilih outlet uji"} onClose={()=>setModal(null)}>{available.map(o=><Button key={o.id} label={o.name+(o.id===outletId?' ✓':'')} kind={o.id===outletId?'soft':'outline'} onPress={()=>{if(live&&remoteLock.current){notify('Tunggu sinkronisasi selesai.');return;}setOutletId(o.id);setCheckout(null);setSelected(null);setSearch('');setFilter('ACTIVE');setModal(null)}}/>)}{live&&<><Button label="Muat ulang data" onPress={()=>{setModal(null);void readLive().then(()=>notify("Data diperbarui")).catch(e=>notify(String(e.message??e)))}}/><Button label="Keluar akun" kind="outline" onPress={()=>{if(remoteLock.current){notify('Tunggu sinkronisasi selesai.');return;}onLogout?.();}}/></>}<AppVersion/></Dialog>}
{modal==='new'&&<NewOrder outlet={outlet} live={!!live} servicesOverride={live?liveCatalog:undefined} previous={book.orders} close={()=>setModal(null)} onSubmit={async(name,phone,consent,items,note,delivery,marketingConsent,requestId)=>{
 let order={...nextOrder(book,outlet,name,phone,consent,items,note,requestId,now(),delivery),marketingConsent,isDraft:true,number:'Draft pembayaran'};
 if(live){order=await command('checkout_prepare',order);if(order.isDraft)setBook(b=>({...b,checkoutDrafts:[order,...(b.checkoutDrafts??[]).filter(x=>x.id!==order.id)]}));else acceptFinalized(order);}
 else{const updated={...book,checkoutDrafts:[order,...(book.checkoutDrafts??[]).filter(x=>x.id!==order.id)]};await AsyncStorage.setItem(KEY,JSON.stringify(updated));setBook(updated);}
 setModal(null);setTab('Order');setFilter('ACTIVE');setSearch('');setSelected(order.id);setCheckout('create');notify(order.isDraft?'Lanjutkan pembayaran':'Order sudah tersimpan');
 }}/>}

{modal==='expense'&&<ExpenseForm close={()=>{setRestoredExpense(undefined);setModal(null)}} balance={outletFund} outletId={outletId} live={!!live} recovered={restoredExpense} onSubmit={async(note,amount,evidence,requestId)=>{if(live){if(remoteLock.current)throw Error("Tunggu sinkronisasi.");remoteLock.current=true;try{await posUploadExpense(requestId,outletId,amount,note,evidence,await prepareMutation(outletId,today));await readLive().catch(()=>notify("Belanja tersimpan; muat ulang data."));setRestoredExpense(undefined);setModal(null);notify("Belanja tersimpan di Supabase");return;}finally{remoteLock.current=false}}const at=now();const updated=addExpense(book,{id:requestId,outletId,category:'Petty Cash',amount,note,createdAt:at,date:localDay(at),evidence,status:'SUBMITTED'},at);await AsyncStorage.setItem(KEY,JSON.stringify(updated));setBook(updated);setRestoredExpense(undefined);setModal(null);notify('Belanja uji tersimpan')}}/>}
{modal==='fund'&&<AmountForm title={live?"Alokasi kas kecil":"Alokasi kas kecil (simulasi Owner)"} label="Nominal alokasi" initialValue="200000" close={()=>setModal(null)} onSubmit={(a,_note,requestId)=>safe(()=>{if(!Number.isSafeInteger(a)||a<=0)throw Error('Nominal tidak valid');if(live){void command("fund",{id:requestId,amount:a}).then(()=>{setModal(null);notify("Saldo petty cash bertambah")}).catch(e=>notify(String(e.message??e)));return;}setBook(b=>addFund(b,{id:uid(),outletId,amount:a,source:'external',at:now()}));setModal(null);notify('Saldo uji bertambah')})}/>}

</SafeAreaView>}
function LoyalCrown(){return <Text accessibilityLabel="Pelanggan loyal, total pembayaran lebih dari Rp10 juta" style={{fontSize:18,color:c.gold}}>♛</Text>}
function CustomerName({name,loyal,ownerInternal=false}:{name:string;loyal:boolean;ownerInternal?:boolean}){return <View style={{flexDirection:'row',alignItems:'center',gap:4,flexShrink:1}}><Text numberOfLines={1} style={[s.h2,{fontSize:16,flexShrink:1},ownerInternal&&{color:c.ownerName}]}>{name}</Text>{loyal&&!ownerInternal&&<LoyalCrown/>}</View>}
function DailyClosingPanel({book,outletId,clock,onClose,live,liveShift,worker,onLogout}:{live?:boolean;liveShift?:OperationalShift;book:Book;outletId:string;clock:string;onClose:()=>Promise<void>;worker?:string;onLogout?:()=>void}){
 const [saving,setSaving]=useState(false),savingLock=useRef(false);
 const {totals,saved,unchanged}=closingState(book,outletId,clock);
 const quantity=(n:number)=>n.toLocaleString('id-ID',{maximumFractionDigits:3});
 const date=new Intl.DateTimeFormat('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'}).format(new Date(clock));
 return <>
 <Text style={s.h1}>Closing Hari Ini</Text>{worker&&<Text style={s.small}>Pegawai aktif: {worker}</Text>}<View style={[s.line,{flexWrap:'wrap',gap:8}]}><Text style={s.muted}>{date}</Text><Pill text={live?(liveShift?.closedAt?'Shift selesai':'Shift aktif'):unchanged?'Tersimpan (uji)':saved?'Perlu closing ulang':'Belum closing'} tone={live?(liveShift?.closedAt?'good':'neutral'):unchanged?'good':'warn'}/></View>{live&&liveShift&&<Text style={s.small}>Mulai {fmtDate(liveShift.startedAt)} WIB{liveShift.closedAt?' · Selesai '+fmtDate(liveShift.closedAt)+' WIB':''}</Text>}{live&&<Text style={s.small}>Rekap outlet hari ini</Text>}
 <View style={[s.incomeHero,{flexDirection:'row',alignItems:'center',justifyContent:'space-between',minHeight:96,gap:12}]}><View style={s.heroIcon}><Icon name="order" color={c.white}/></View><Text style={{flex:1,color:c.white,fontSize:19,fontWeight:'800'}}>Jumlah{String.fromCharCode(10)}Transaksi</Text><Text style={{color:c.white,fontSize:44,fontWeight:'900'}}>{totals.transactions}</Text></View>
 <View style={s.dashboardGrid}>
 <Card style={{flex:1,minWidth:0}}><View style={s.tileIcon}><Icon name="washer"/></View><Text style={s.stat}>{quantity(totals.kg)} kg</Text><Text style={s.label}>Jumlah Kiloan</Text></Card>
 <Card style={{flex:1,minWidth:0}}><View style={s.tileIcon}><Icon name="ready"/></View><Text style={s.stat}>{quantity(totals.pcs)} pcs</Text><Text style={s.label}>Jumlah Satuan</Text>{totals.meters>0&&<Text style={s.small}>{quantity(totals.meters)} m (karpet/gorden)</Text>}</Card>
 </View>
 <Card style={{minHeight:96,flexDirection:'row',alignItems:'center',gap:12}}><View style={s.tileIcon}><Icon name="wallet"/></View><Text style={[s.label,{flex:1}]}>Sisa{String.fromCharCode(10)}Petty Cash</Text><Text adjustsFontSizeToFit numberOfLines={1} style={{color:c.brandDeep,fontWeight:'900',fontSize:27,maxWidth:'55%'}}>{rupiah(totals.pettyBalance)}</Text></Card>
 {live&&worker&&<WorkerClosingSummary key={outletId+'|'+worker} outletId={outletId} day={localDay(clock)}/>}
 <Button label={saving?'Menyimpan…':live?(liveShift?.closedAt?'Closing shift tersimpan':'Closing Hari Ini'):unchanged?'Closing tersimpan (uji)':saved?'Closing Hari Ini (perbarui)':'Closing Hari Ini'} disabled={(live?(!liveShift||!!liveShift.closedAt):unchanged)||saving} onPress={async()=>{if(savingLock.current)return;savingLock.current=true;setSaving(true);try{await onClose()}finally{savingLock.current=false;setSaving(false)}}}/>
 {!live&&<Text style={[s.small,{textAlign:'center'}]}>{unchanged?'Tersimpan lokal • belum tersinkron ke Jadiwangi App':'Rekap uji lokal • sinkronisasi Owner belum aktif'}</Text>}{onLogout&&<Button label="Log Out / Ganti Pegawai" onPress={onLogout} disabled={saving} kind="outline"/>}<AppVersion/>
 </>;
}
function OrderRow({order:o,onPress,loyal,at}:{order:Order;onPress:()=>void;loyal:boolean;at:string}){const express=isExpressOrder(o),late=isOverdueOrder(o,at);const quantities=o.items.map(i=>`${i.billable} ${i.unit}`).join(' + ');const payLabel=o.payment==='PAID'?(o.method==='owner_internal'?'Lunas · Link Aja':'Lunas'):o.payment==='PENDING'?'QRIS pending':'Belum lunas';return <Pressable accessibilityRole="button" accessibilityLabel={`${o.customer}, ${o.number}, ${payLabel}${express?', Express':''}${late?', Terlambat':''}${loyal?', pelanggan loyal':''}`} onPress={onPress} style={({pressed})=>[s.queueCard,express&&s.expressCard,late&&!express&&{borderColor:c.red},pressed&&{opacity:.68}]}><View style={{flexDirection:'row',gap:10}}><View style={{flex:1,minWidth:0,gap:7}}><CustomerName name={o.customer} loyal={loyal} ownerInternal={isOwnerInternalOrder(o)}/><Text style={s.small} numberOfLines={2}>{o.number} · {quantities}</Text><Text style={[s.small,late&&{color:c.red,fontWeight:'800'}]}>{late?`Terlambat ${overdueMinutes(o,at)} menit · Janji ${fmtDate(o.dueAt)}`:`Janji selesai ${fmtDate(o.dueAt)} WIB`}</Text></View><View style={{alignItems:'flex-end',gap:7,maxWidth:'42%'}}><Text style={s.h2}>{rupiah(o.total)}</Text><View style={{alignSelf:'flex-end'}}><Pill text={payLabel} tone={o.payment==='PAID'?'good':'warn'}/></View></View></View><View style={s.line}><View style={{flex:1,flexDirection:'row',flexWrap:'wrap',gap:7}}>{express?<View style={s.expressBadge}><Text style={s.expressBadgeText}>⚡ EXPRESS</Text></View>:<Pill text={o.items.map(i=>i.name).join(', ')}/>}<Pill text={stageLabel(o)} tone={o.status==='READY'||o.status==='HANDED_OVER'?'good':'neutral'}/>{o.stage&&workerForStep(o,o.stage)&&<Pill text={workerForStep(o,o.stage)!}/>}</View><Icon name="chevron" color={c.muted} size={18}/></View></Pressable>}
type PremiumSelection={service:Service;qty:string;dettol:boolean;softener:boolean};
type KiloSelection=PremiumSelection & {actual:string};
const catalogKey=(x:Service)=>x.group+'|'+x.item;
function AddonCheck({label,checked,onPress}:{label:string;checked:boolean;onPress:()=>void}){return <Pressable accessibilityRole="checkbox" accessibilityState={{checked}} onPress={onPress} style={s.addonCheck}><View style={[s.checkSquare,checked&&{backgroundColor:c.brandDeep,borderColor:c.brandDeep}]}>{checked&&<Text style={{color:c.white,fontWeight:'900',fontSize:13}}>✓</Text>}</View><Text style={s.small}>{label}</Text></Pressable>}
function NewOrder({outlet,live,servicesOverride,previous,close,onSubmit}:{outlet:typeof outlets[number];live?:boolean;servicesOverride?:Service[];previous:Order[];close:()=>void;onSubmit:(name:string,phone:string,consent:boolean,items:Item[],note:string,delivery:DeliveryMode,marketingConsent:boolean,requestId:string)=>Promise<void>}){
 const requestId=useRef(uid());const catalog=servicesOverride??servicesForOutlet(outlet.id), kilo=catalog.filter(x=>x.group==='Kiloan'),premium=catalog.filter(x=>x.group!=='Kiloan');
 const [step,setStep]=useState<1|2>(1),[name,setName]=useState(''),[phone,setPhone]=useState(''),[kind,setKind]=useState<'Kiloan'|'Premium'>('Kiloan'),[query,setQuery]=useState(''),[kiloSelected,setKiloSelected]=useState<Record<string,KiloSelection>>({}),[selected,setSelected]=useState<Record<string,PremiumSelection>>({}),[note,setNote]=useState(''),[showNote,setShowNote]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[delivery,setDelivery]=useState<DeliveryMode>('none'),[deliveryDraft,setDeliveryDraft]=useState<DeliveryMode>('none'),[showDelivery,setShowDelivery]=useState(false);
 const [customer,setCustomer]=useState<RegisteredCustomer|null>(null),[newCustomer,setNewCustomer]=useState(false),[discardOpen,setDiscardOpen]=useState(false);
 const names=[...new Set(kilo.map(x=>x.item))];
 const history=useMemo(()=>registeredCustomers(previous,outlet.id,outlet.name),[previous,outlet.id,outlet.name]);
 const lookup=step===1&&!customer?customerLookupQuery(name,phone,newCustomer):undefined;
 const lookupKey=lookup?customerLookupKey(outlet.id,lookup):'';
 const [lookupState,setLookupState]=useState<{key:string;status:'loading'|'success'|'error';entries:DirectoryCustomer[]}>(),[lookupRetry,setLookupRetry]=useState(0);
 const lookupGate=useRef(createCustomerLookupGate()).current;
 useEffect(()=>{
  const ticket=lookupGate.begin();
  if(!live||!lookup){setLookupState(undefined);return()=>lookupGate.cancel();}
  setLookupState({key:lookupKey,status:'loading',entries:[]});
  const timer=setTimeout(()=>{void posCustomerSearch(outlet.id,lookup).then(entries=>{
   if(lookupGate.current(ticket))setLookupState({key:lookupKey,status:'success',entries});
  }).catch(()=>{if(lookupGate.current(ticket))setLookupState({key:lookupKey,status:'error',entries:[]});});},CUSTOMER_SEARCH_DELAY_MS);
  return()=>{clearTimeout(timer);lookupGate.cancel();};
 },[!!live,lookupKey,lookupRetry]);
 const result=lookupState?.key===lookupKey?lookupState:undefined;
 const lookupPending=!!live&&!!lookup&&(!result||result.status==='loading');
 const lookupFailed=!!live&&!!lookup&&result?.status==='error';
 const merged=useMemo(()=>mergeDirectoryCustomers(history,result?.status==='success'?result.entries:[],outlet.name),[history,result,outlet.name]);
 const allMatches=!customer&&lookup?filterDirectoryCustomers(merged,lookup):[];
 const matches=lookup?.kind==='name'?allMatches.slice(0,25):allMatches;
 const norm=exactCustomerPhone(phone);
 const known=norm?merged.filter(x=>x.phone===norm):[];
 const exactLookupSucceeded=lookup?.kind==='phone'&&lookup.value===norm&&result?.status==='success';
 const newAllowed=canCreateCustomer(!!live,norm,known,exactLookupSucceeded);
 const chooseCustomer=(entry:RegisteredCustomer)=>{setName(entry.name);setPhone(entry.phone);setCustomer(entry);setNewCustomer(false);setError('')};
 const editCustomerName=(value:string)=>{setName(value);if(customer){setPhone('')}setCustomer(null);setNewCustomer(false);setError('')};
 const backStep=()=>{setStep(1);setError('')};
 const requestClose=()=>{if(busy)return;if(name.trim()||phone.trim()||Object.keys(kiloSelected).length||Object.keys(selected).length||note.trim()||delivery!=='none'){setDiscardOpen(true)}else close()};
 const hardwareBack=()=>{if(busy)return;if(discardOpen){setDiscardOpen(false);return}if(showDelivery){setShowDelivery(false);return}if(step===2){backStep();return}requestClose()};

 const kiloItems:Item[]=[];let invalidDraft=false;
 for(const v of Object.values(kiloSelected)){try{kiloItems.push(priceItem(v.service,num(v.actual),v.dettol,v.softener))}catch{invalidDraft=true}}
 const premiumItems:Item[]=[];let invalidPremium=false;
 for(const v of Object.values(selected)){try{premiumItems.push(priceItem(v.service,num(v.qty),v.dettol,v.softener))}catch{invalidPremium=true}}
 const withDraft=[...kiloItems,...premiumItems];
 function toggleKilo(service:Service){setKiloSelected(old=>{const next={...old};if(next[service.id])delete next[service.id];else next[service.id]={service,qty:'',actual:'',dettol:false,softener:false};return next})}
 function patchKilo(key:string,patch:Partial<KiloSelection>){setKiloSelected(old=>old[key]?({...old,[key]:{...old[key],...patch}}):old)}
 function removeItem(item:Item){if(item.unit==='kg'){setKiloSelected(old=>{const next={...old};delete next[item.serviceId];return next})}else{setSelected(old=>Object.fromEntries(Object.entries(old).filter(([,v])=>v.service.id!==item.serviceId)))}}
 function togglePremium(base:Service){const key=catalogKey(base);setSelected(old=>{const next={...old};if(next[key])delete next[key];else next[key]={service:base,qty:base.unit==='m'?'':'1',dettol:false,softener:false};return next})}
 function patchPremium(key:string,patch:Partial<PremiumSelection>){setSelected(old=>({...old,[key]:{...old[key],...patch}}))}
 function continueOrder(){try{
  const normalizedName=formatCustomerContactName(outlet.name,name);
  if(!normalizedName||!customer&&/^[+\d().\s-]+$/.test(name.trim()))throw Error('Masukkan nama pelanggan.');
  if(!norm)throw Error('Masukkan nomor WhatsApp pelanggan yang valid.');
  if(!customer&&known.length)throw Error('Nomor ini sudah terdaftar. Pilih pelanggan yang sesuai dahulu.');
  if(!customer&&!newAllowed)throw Error('Pencarian nomor belum berhasil. Coba lagi sebelum menambahkan pelanggan.');
  setName(normalizedName);setPhone(norm);setError('');setStep(2);
 }catch(e){setError((e as Error).message)}}
 async function submit(){if(busy)return;setBusy(true);try{if(!withDraft.length||invalidDraft||invalidPremium)throw Error('Lengkapi layanan dan jumlah.');const permissions=customerMessagePermissions(previous,outlet.id,phone);await onSubmit(name,phone,permissions.consent,withDraft,note,delivery,permissions.marketingConsent,requestId.current)}catch(e){setError((e as Error).message);setBusy(false)}}
 const groups=[...new Set(premium.map(x=>x.group))];
 return <Modal visible animationType="slide" onRequestClose={hardwareBack}><SafeAreaView style={s.wizard} edges={['top','bottom']}>
 <View style={s.wizardHeader}><Pressable accessibilityRole="button" accessibilityLabel={step===2?'Kembali ke data pelanggan':'Kembali dari Buat Order'} disabled={busy} onPress={step===2?backStep:requestClose} style={{paddingRight:12,minHeight:44,justifyContent:'center'}}><View style={{transform:[{rotate:'180deg'}]}}><Icon name="chevron" size={23}/></View></Pressable><View style={{flex:1}}><Text style={s.h1}>Buat Order</Text><Text style={s.small}>{outlet.name} · {catalog.length?'Daftar harga resmi':'Tarif belum tersedia'}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Tutup" disabled={busy} onPress={requestClose} style={{padding:10}}><Icon name="close" size={22}/></Pressable></View>
 <ScrollView key={step} keyboardShouldPersistTaps="handled" style={{flex:1}} contentContainerStyle={s.wizardContent}>
 <View style={s.steps}><Pressable disabled={busy||step===1} onPress={backStep} style={{flex:1}}><Text style={[s.label,{color:step===1?c.brandDeep:c.muted}]}>{step===2?'✓':'1.'}  Pelanggan</Text></Pressable><Text style={s.small}>—</Text><Text style={[s.label,{flex:1,textAlign:'right',color:step===2?c.brandDeep:c.muted}]}>2. Layanan laundry</Text></View>
 {step===1?<><Text style={s.h1}>Data pelanggan</Text>
 <Field label="Nama pelanggan" value={name} ownerName={customer?.ownerInternal===true} onChangeText={editCustomerName} placeholder="Ketik nama atau nomor WhatsApp"/>
 {customer?<Card style={{backgroundColor:c.greenSoft,borderColor:c.green}}><View style={s.line}><Icon name="check" size={20} color={c.green}/><View style={{flex:1,gap:4}}><View style={{flexDirection:'row',alignItems:'center',gap:4}}><Text style={{fontWeight:'800',color:c.green}}>Pelanggan terdaftar</Text>{customer&&loyaltyFlag(customer)===true&&<LoyalCrown/>}</View><Text style={s.small}>WhatsApp +{customer.phone}</Text></View><Pressable accessibilityRole="button" onPress={()=>{setCustomer(null);setPhone('');setError('')}}><Text style={s.link}>Ubah</Text></Pressable></View></Card>:<>
 {lookupPending&&<View style={{flexDirection:'row',alignItems:'center',gap:8}}><ActivityIndicator size="small" color={c.brandDeep}/><Text style={s.small}>Mencari pelanggan terdaftar…</Text></View>}
 {lookupFailed&&<Card><Text style={{color:c.red,fontWeight:'700'}}>Pencarian pelanggan belum berhasil.</Text><Text style={s.small}>Periksa koneksi dan coba lagi. Hasil ini bukan berarti pelanggan belum terdaftar.</Text><Button label="Coba lagi" kind="outline" onPress={()=>{setLookupState({key:lookupKey,status:'loading',entries:[]});setLookupRetry(n=>n+1)}}/></Card>}
 {matches.length>0&&<Card><Text style={s.label}>{lookup?.kind==='phone'?'Nomor sudah terdaftar':'Pilih pelanggan terdaftar'}</Text>{matches.map(o=><Pressable key={customerNaturalKey(o.name,o.phone)} accessibilityRole="button" accessibilityLabel={o.name+', WhatsApp akhir '+o.phone.slice(-4)} style={[s.filter,s.line,{minHeight:48}]} onPress={()=>chooseCustomer(o)}><View style={{flex:1,gap:3}}><View style={{flexDirection:'row',alignItems:'center',gap:4}}><Text style={[s.label,{flexShrink:1},o.ownerInternal===true&&{color:c.ownerName,fontWeight:'800'}]}>{o.name}</Text>{loyaltyFlag(o)===true&&<LoyalCrown/>}</View><Text style={s.small}>WA •••• {o.phone.slice(-4)}</Text></View><Icon name="chevron" size={16}/></Pressable>)}{allMatches.length>matches.length&&<Text style={s.small}>Perjelas nama untuk melihat hasil lainnya.</Text>}{lookup?.kind==='name'&&<Button label="+ Pelanggan baru" kind="outline" onPress={()=>{setNewCustomer(true);setPhone('');setError('')}}/>}</Card>}
 {(!matches.length||newCustomer||lookup?.kind==='phone')&&<View style={s.fieldWrap}><Label>Nomor WhatsApp</Label><TextInput accessibilityLabel="Nomor WhatsApp" keyboardType="phone-pad" style={s.input} value={phone} onChangeText={v=>{setPhone(v);setError('')}} placeholder="08…" placeholderTextColor={c.muted}/></View>}
 {newAllowed&&<Card style={{backgroundColor:c.brandSoft}}><Text style={{fontWeight:'800',color:c.brandDeep}}>Pelanggan baru</Text><Text style={s.small}>Kontak HP dibuat setelah order disimpan jika izin kontak diberikan.</Text></Card>}
 </>}


 {error&&<Text style={{color:c.red}}>{error}</Text>}<Button label="Lanjut ke layanan ›" disabled={!catalog.length||(!customer&&(matches.length>0||!!norm&&!newAllowed))} onPress={continueOrder}/>
 </>:<>
 <Card><View style={s.line}><View style={{flex:1}}><CustomerName name={name} loyal={!!customer&&loyaltyFlag(customer)===true} ownerInternal={customer?.ownerInternal===true}/><Text style={s.small}>{phone}</Text></View><Pressable disabled={busy} onPress={backStep}><Text style={s.link}>Ubah</Text></Pressable></View></Card>
 <Label>Kategori layanan</Label><View style={s.dashboardGrid}>{(['Kiloan','Premium'] as const).map(k=>{const count=k==='Kiloan'?Object.keys(kiloSelected).length:Object.keys(selected).length;const color=kind===k?c.white:c.muted;return <Pressable key={k} accessibilityRole="button" accessibilityLabel={k==='Premium'?'Satuan Premium Care':'Kiloan'} accessibilityState={{selected:kind===k}} onPress={()=>{setKind(k);setError('')}} style={[s.wizardCategory,{minHeight:70,minWidth:0,paddingHorizontal:6,gap:1},kind===k&&{backgroundColor:c.brandDeep,borderColor:c.brandDeep}]}><Text style={[s.label,{textAlign:'center',color}]}>{k==='Premium'?'Satuan':'Kiloan'}</Text>{k==='Premium'&&<Text style={[s.small,{textAlign:'center',color,fontWeight:'600'}]}>Premium Care</Text>}{count>0&&<Text style={[s.small,{color}]}>{count} dipilih</Text>}</Pressable>})}</View>
 {Object.keys(kiloSelected).length+Object.keys(selected).length>0&&<Card><Text style={s.h2}>Layanan dipilih</Text>{withDraft.map(x=><View key={x.serviceId} style={s.item}><View style={{flex:1,minWidth:0}}><Text style={s.label}>{x.name}{x.dettol?' + Dettol':''}{x.softener?' + Softener':''}</Text><Text style={s.small}>{x.billable.toLocaleString('id-ID',{maximumFractionDigits:6})} {x.unit}</Text></View><Text style={s.label}>{rupiah(x.subtotal)}</Text><Pressable accessibilityLabel={'Hapus '+x.name} onPress={()=>removeItem(x)} style={{minHeight:42,minWidth:28,alignItems:'center',justifyContent:'center'}}><Text style={{color:c.red,fontSize:23}}>×</Text></Pressable></View>)}{(invalidDraft||invalidPremium)&&<Text style={[s.small,{color:c.red}]}>Lengkapi jumlah layanan yang dipilih.</Text>}</Card>}
 {kind==='Kiloan'?<>
 <Label>Jenis layanan</Label>{names.map(n=><Card key={n}><Text style={s.h2}>{n}</Text>{kilo.filter(x=>x.item===n).map(service=>{const v=kiloSelected[service.id],addon=dettolFor(service),soft=softenerFor(service);let draft:Item|undefined;try{if(v)draft=priceItem(service,num(v.actual),v.dettol,v.softener)}catch{}return <View key={service.id} style={{gap:8}}><Pressable accessibilityRole="checkbox" accessibilityLabel={service.name} accessibilityState={{checked:!!v}} onPress={()=>toggleKilo(service)} style={[s.line,{minHeight:44}]}><View style={{flex:1,flexDirection:'row',alignItems:'center',gap:10}}><View style={[s.checkSquare,v&&{backgroundColor:c.brandDeep,borderColor:c.brandDeep}]}>{v&&<Text style={{color:c.white,fontWeight:'900'}}>✓</Text>}</View><Text style={s.label}>{service.speed==='express'?'Express · 6 jam':'Regular · 2 hari'}</Text></View><Text style={s.label}>{rupiah(service.price)}/kg</Text></Pressable>
 {v&&<><View style={s.weightCard}><Text style={[s.h2,{color:c.brandDeep}]}>Jumlah (kg)</Text><View style={{flexDirection:'row',alignItems:'center',justifyContent:'center'}}><LocalizedNumberInput decimal accessibilityLabel={'Jumlah kilogram '+service.name} style={s.weightInput} value={v.qty} onChangeText={text=>patchKilo(service.id,{qty:text,actual:text})} placeholder="0" placeholderTextColor={c.muted} onBlur={()=>{if(draft&&draft.actual<draft.billable)patchKilo(service.id,{qty:String(draft.billable).replace('.',',')})}}/><Text style={s.muted}>kg</Text></View><Text style={[s.small,{textAlign:'center'}]}>Minimum order 5 kg</Text></View><View style={s.wrap}>{addon&&<AddonCheck label={'Dettol +'+rupiah(addon.price)+'/kg'} checked={v.dettol} onPress={()=>patchKilo(service.id,{dettol:!v.dettol})}/ >}{soft&&<AddonCheck label={'Softener +'+rupiah(soft.price)+'/kg'} checked={v.softener} onPress={()=>patchKilo(service.id,{softener:!v.softener})}/ >}</View></>}
 </View>})}</Card>)}
 </>:<>
 <TextInput accessibilityLabel="Cari jenis barang" placeholder="Cari jenis barang" placeholderTextColor={c.muted} value={query} onChangeText={setQuery} style={s.input}/>
 {groups.map(g=>{const bases=premium.filter(x=>x.group===g&&x.speed!=='express'&&(x.item+' '+g).toLowerCase().includes(query.toLowerCase()));if(!bases.length)return null;return <View key={g} style={{gap:8}}><Text style={[s.h2,{color:c.brandDeep}]}>{g}</Text><Card>{bases.map(b=>{const key=catalogKey(b),v=selected[key],variants=premium.filter(x=>catalogKey(x)===key),ds=v?dettolFor(v.service):undefined,ss=v?softenerFor(v.service):undefined;let subtotal:number|undefined;try{if(v)subtotal=priceItem(v.service,num(v.qty),v.dettol,v.softener).subtotal}catch{}return <View key={key} style={{gap:7,borderBottomWidth:1,borderColor:c.border,paddingBottom:8}}><Pressable accessibilityRole="checkbox" accessibilityState={{checked:!!v}} onPress={()=>togglePremium(b)} style={[s.line,{minHeight:42}]}><View style={{flex:1,flexDirection:'row',alignItems:'center',gap:10}}><View style={[s.checkSquare,v&&{backgroundColor:c.brandDeep,borderColor:c.brandDeep}]}>{v&&<Text style={{color:c.white,fontWeight:'900'}}>✓</Text>}</View><Text style={s.label}>{b.item}</Text></View><Text style={s.label}>{rupiah(subtotal??b.price)}{!v&&b.unit==='m'?'/m':''}</Text></Pressable>
 {v&&<View style={{backgroundColor:c.brandSoft,padding:12,borderRadius:12,gap:10}}><View style={s.wrap}>{variants.map(x=><Pressable accessibilityRole="button" accessibilityState={{selected:v.service.id===x.id}} key={x.id} style={[s.filter,v.service.id===x.id&&{backgroundColor:c.brandDeep,borderColor:c.brandDeep}]} onPress={()=>patchPremium(key,{service:x})}><Text style={[s.small,{color:v.service.id===x.id?c.white:c.text,fontWeight:'700'}]}>{x.speed==='express'?'Express · 6 jam':x.speed==='regular'?'Regular · 2 hari':x.minutes/1440+' hari'} · {rupiah(x.price)}</Text></Pressable>)}</View>
 <View style={s.line}><Text style={s.label}>Jumlah ({b.unit})</Text><View style={s.wrap}>{b.unit==='pcs'&&<Pressable accessibilityLabel="Kurangi jumlah" style={s.filter} onPress={()=>patchPremium(key,{qty:String(Math.max(1,(num(v.qty)||1)-1))})}><Text style={s.h2}>−</Text></Pressable>}<LocalizedNumberInput decimal={b.unit!=='pcs'} accessibilityLabel={b.item+' jumlah'} style={[s.input,{width:100,textAlign:'center',fontSize:17,fontWeight:'800'}]} value={v.qty} onChangeText={qty=>patchPremium(key,{qty})}/>{b.unit==='pcs'&&<Pressable accessibilityLabel="Tambah jumlah" style={s.filter} onPress={()=>patchPremium(key,{qty:String((num(v.qty)||0)+1)})}><Text style={s.h2}>＋</Text></Pressable>}</View></View>
 <View style={s.wrap}>{ds&&<AddonCheck label={'Dettol +'+rupiah(ds.price)} checked={v.dettol} onPress={()=>patchPremium(key,{dettol:!v.dettol})}/ >}{ss&&<AddonCheck label={'Softener +'+rupiah(ss.price)} checked={v.softener} onPress={()=>patchPremium(key,{softener:!v.softener})}/>}</View></View>}</View>})}</Card></View>})}
 </>}
 <Pressable accessibilityRole="button" onPress={()=>{setDeliveryDraft(delivery);setShowDelivery(true)}} style={[s.card,s.line]}><View style={{flex:1}}><Text style={s.h2}>Ongkir</Text><Text style={s.small}>{deliveryOption(delivery).label}</Text></View><Text style={s.link}>{rupiah(deliveryOption(delivery).fee)}  ›</Text></Pressable>
 <Pressable onPress={()=>setShowNote(!showNote)}><Text style={s.link}>{showNote?'−':'＋'} Catatan order (opsional)</Text></Pressable>{showNote&&<Field label="Catatan order" value={note} onChangeText={setNote} multiline/>}
 {error&&<Text style={{color:c.red,fontWeight:'700'}}>{error}</Text>}
 </>}
 </ScrollView>
 {step===2&&<View style={s.wizardFooter}><View style={s.line}><Text style={s.label}>{withDraft.length} jenis · Total tagihan</Text><Text style={s.stat}>{rupiah(totalOf(withDraft)+deliveryOption(delivery).fee)}</Text></View><View style={s.dashboardGrid}><View style={{flex:1}}><Button label="Kembali" kind="outline" disabled={busy} onPress={backStep}/></View><View style={{flex:2}}><Button label={busy?'Menyimpan…':'Buat Order'} disabled={busy||!withDraft.length||invalidPremium||invalidDraft} onPress={submit}/></View></View></View>}
 {showDelivery&&<View style={s.deliveryOverlay}><View style={s.deliverySheet}><View style={s.line}><Text style={s.h1}>Ongkir</Text><Pressable onPress={()=>setShowDelivery(false)} accessibilityLabel="Tutup ongkir"><Text style={s.h2}>×</Text></Pressable></View><Text style={s.muted}>Khusus jarak kurang dari 5 km</Text>
 {deliveryOptions.map(option=><Pressable accessibilityRole="radio" accessibilityState={{checked:deliveryDraft===option.id}} key={option.id} onPress={()=>setDeliveryDraft(option.id)} style={[s.card,s.line,deliveryDraft===option.id&&{borderColor:c.brandDeep,backgroundColor:c.brandSoft}]}><Text style={s.label}>{deliveryDraft===option.id?'◉':'○'}  {option.label}</Text><Text style={s.h2}>{rupiah(option.fee)}</Text></Pressable>)}
 <View style={s.line}><Text style={s.label}>Ongkir</Text><Text style={s.stat}>{rupiah(deliveryOption(deliveryDraft).fee)}</Text></View><Button label="Pakai Ongkir" onPress={()=>{setDelivery(deliveryDraft);setShowDelivery(false)}}/></View></View>}
 {discardOpen&&<View style={s.deliveryOverlay}><View style={s.deliverySheet}><Text style={s.h1}>Keluar dari Buat Order?</Text><Text style={s.muted}>Order belum disimpan. Isian akan hilang jika kamu membatalkan draft ini.</Text><Button label="Lanjutkan Order" onPress={()=>setDiscardOpen(false)}/><Button label="Batalkan Draft" kind="danger" onPress={close}/></View></View>}
 </SafeAreaView></Modal>
}

function workerForStep(order:Order,stage:import('./src/domain').ProductionStage){
 if(stage==='IRON_QUEUE'&&order.ironingWorker)return order.ironingWorker;
 return [...(order.stageHistory??[])].reverse().find(x=>x.stage===stage)?.worker;
}
function ProgressTimeline({order}:{order:Order}){
 const route=productionRoute(order),current=currentProductionStage(order),step=current?route.indexOf(current):-1;
 return <View style={{gap:6}}>{route.map((stage,i)=>{
 const done=i<step||order.status==='HANDED_OVER'||(stage==='READY'&&order.status==='READY'),active=i===step&&!done,worker=workerForStep(order,stage);
 return <View key={stage} style={[s.stageLine,active&&{backgroundColor:c.brandSoft},done&&stage==='READY'&&{backgroundColor:c.greenSoft}]}><View style={[s.stageDot,done&&{backgroundColor:c.green,borderColor:c.green},active&&{backgroundColor:c.brandDeep,borderColor:c.brandDeep}]}>{done?<Text style={{color:c.white,fontWeight:'900'}}>✓</Text>:active?<Text style={{color:c.white}}>●</Text>:null}</View><View style={{flex:1,minWidth:0,gap:2}}><Text style={[s.label,{color:active?c.brandDeep:done?c.text:c.muted}]}>{stage==='READY'?readyStageLabel(order):stage==='IRON_QUEUE'&&order.ironingWorker?'Setrika':productionLabels[stage]}</Text>{worker&&<Text style={s.small}>Oleh {worker}</Text>}</View>{done&&stage!=='READY'?<Text style={{fontSize:11,color:c.green}}>Selesai</Text>:active?<Text style={{fontSize:11,fontWeight:'800',color:c.brandDeep}}>{stage==='IRON_QUEUE'&&!order.ironingWorker?'Menunggu':'Sedang proses'}</Text>:null}</View>})}</View>
}
type CheckoutPurpose='create'|'pay'|'finish';
type StaticQrisSubmit=(o:Order,requestId:string,amount:number,reference:string,checked:boolean,evidence:Evidence)=>Promise<void>;
type OwnerInternalSubmit=(o:Order)=>Promise<void>;
function StaticQrisForm({order:o,close,onSubmit,live}:{order:Order;close:()=>void;onSubmit:StaticQrisSubmit;live?:boolean}){
 const [evidence,setEvidence]=useState<Evidence>(),[ready,setReady]=useState(false),[photoBusy,setPhotoBusy]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const lock=useRef(false),request=useRef(uid());
 const [showCode,setShowCode]=useState(false),[codeUri,setCodeUri]=useState<string|null>(null),[codeLoading,setCodeLoading]=useState(false),[codeError,setCodeError]=useState('');
 const codeAttempt=useRef(0);
 async function viewCode(){const attempt=++codeAttempt.current;setShowCode(true);setCodeUri(null);setCodeLoading(true);setCodeError('');Keyboard.dismiss();try{if(!live){setCodeError('Tidak ada QRIS asli pada versi uji lokal.');return}const uri=await posStaticQrisCard(o.outletId);if(attempt===codeAttempt.current){setCodeUri(uri);if(!uri)setCodeError('QRIS digital belum tersedia untuk outlet ini. Gunakan kartu QRIS outlet.');}}catch{if(attempt===codeAttempt.current)setCodeError('QRIS tidak dapat dimuat. Gunakan kartu QRIS outlet.')}finally{if(attempt===codeAttempt.current)setCodeLoading(false)}}
 function hideCode(){codeAttempt.current++;setShowCode(false);setCodeUri(null);setCodeLoading(false)}
 useEffect(()=>{void viewCode();return()=>{codeAttempt.current++}},[]);
 const valid=ready&&!photoBusy&&!busy&&staticQrisDetailsValid(o,o.total,qrisEvidenceReference(request.current),true,evidence);
 function changePhoto(e:Evidence){if(evidence?.uri&&Platform.OS!=='web'&&evidence.uri.includes('/pos-preview-evidence/'))try{new File(evidence.uri).delete()}catch{};request.current=uid();setEvidence(e);setReady(false);setError('');}
 function closeForm(){if(busy||photoBusy)return;if(evidence?.uri&&Platform.OS!=='web'&&evidence.uri.includes('/pos-preview-evidence/'))try{new File(evidence.uri).delete()}catch{};close();}
 async function submit(){if(!valid||!evidence||lock.current)return;lock.current=true;setBusy(true);setError('');Keyboard.dismiss();
  try{await onSubmit(o,request.current,o.total,qrisEvidenceReference(request.current),true,evidence);close();}
  catch(e){const msg=e instanceof Error?e.message:String(e);if(msg.includes('QRIS_LOCAL_PHOTO_MISSING'))setReady(false);setError(msg.includes('QRIS_LOCAL_PHOTO_MISSING')?'Foto tidak tersedia di HP. Ambil ulang foto.':msg.includes('QRIS_REFERENCE_USED')?'Bukti sudah digunakan untuk nota lain.':msg.includes('QRIS_AMOUNT_MISMATCH')?'Nominal tidak sesuai tagihan.':msg.includes('QRIS_PHOTO_REQUIRED')?'Bukti belum tersimpan. Ambil ulang foto.':'Belum dapat memastikan pembayaran tersimpan. Muat ulang nota sebelum mengulang.');}
  finally{setBusy(false);lock.current=false;}
 }
 return <Modal visible animationType="slide" onRequestClose={showCode?hideCode:closeForm}><SafeAreaView style={s.root} edges={['top','bottom']}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}>
 <View style={s.wizardHeader}><Pressable disabled={busy||photoBusy} accessibilityRole="button" accessibilityLabel={showCode?'Tutup QRIS':'Kembali ke pilihan pembayaran'} onPress={showCode?hideCode:closeForm} style={{minHeight:44,justifyContent:'center',paddingRight:12}}><View style={{transform:[{rotate:'180deg'}]}}><Icon name="chevron" size={23}/></View></Pressable><View style={{flex:1}}><Text style={s.h1}>QRIS</Text><Text style={s.small}>{o.number}</Text></View></View>
 {showCode?<View style={{flex:1,padding:16,alignItems:'center',gap:12,backgroundColor:c.white}}><Text style={[s.label,{color:c.brandDeep}]}>Nominal yang harus dibayar</Text><Text style={[s.stat,{fontSize:30,color:c.brandDeep}]}>{rupiah(o.total)}</Text>{codeLoading?<ActivityIndicator color={c.brandDeep}/>:codeUri&&!codeError?<Image accessibilityLabel="QRIS Static outlet" resizeMode="contain" source={{uri:codeUri}} style={{flex:1,width:'100%',maxWidth:480,backgroundColor:c.white}} onError={()=>setCodeError('Gambar tidak dapat ditampilkan. Gunakan kartu QRIS outlet.')}/>:<Text style={s.muted}>{codeError}</Text>}<Text style={[s.small,{textAlign:'center'}]}>Scan QRIS sesuai nominal tagihan.</Text><Button label="Konfirmasi Pembayaran" onPress={hideCode}/></View>:<>
 <ScrollView style={{flex:1}} keyboardShouldPersistTaps="handled" contentContainerStyle={s.wizardContent}><Card><Text style={s.label}>Total tagihan</Text><Text style={[s.stat,{color:c.brandDeep}]}>{rupiah(o.total)}</Text><Button label="Tampilkan QRIS" kind="outline" disabled={busy||photoBusy} onPress={()=>void viewCode()}/><Text style={s.small}>Cek transaksi di aplikasi merchant sebelum menekan Konfirmasi Lunas.</Text>
 <Text style={s.label}>Foto bukti pembayaran</Text><Photo value={evidence} onChange={changePhoto} onBusyChange={setPhotoBusy} onPreviewReady={setReady} beforeCapture={async()=>{}} allowLibrary disabled={busy}/>

 {!!error&&<Text accessibilityRole="alert" style={{color:c.red}}>{error}</Text>}</Card></ScrollView>
 <View style={s.wizardFooter}><Button label={busy?'Menyimpan…':'Konfirmasi Lunas'} disabled={!valid} onPress={()=>void submit()}/></View></>}
 </KeyboardAvoidingView></SafeAreaView></Modal>
}
function PaymentCheckout({order:o,purpose,shift,onSave,onFinish,onStaticQris,onOwnerInternal,safe,live,finishBusy=false,finishRetry=false}:{finishBusy?:boolean;finishRetry?:boolean;live?:boolean;order:Order;purpose:CheckoutPurpose;shift?:Shift;onSave:(o:Order)=>void;onFinish:()=>void;onStaticQris:StaticQrisSubmit;onOwnerInternal:OwnerInternalSubmit;safe:(fn:()=>void)=>void}){
 const [cash,setCash]=useState(''),[choice,setChoice]=useState<'choose'|'cash'|'qris'>('choose');
 const [internalBusy,setInternalBusy]=useState(false),[internalError,setInternalError]=useState('');
 const internalLock=useRef(false);
 async function submitInternal(){
  if(internalLock.current||!isOwnerInternalDraft(o)||!live)return;
  internalLock.current=true;setInternalBusy(true);setInternalError('');
  try{await onOwnerInternal(o);}
  catch(e){const msg=e instanceof Error?e.message:String(e);setInternalError(/FORBIDDEN|NOT_ELIGIBLE|INVALID_OWNER_INTERNAL/i.test(msg)?'Link Aja tidak tersedia untuk pelanggan ini. Muat ulang nota.':'Pembayaran Link Aja belum terkonfirmasi. Muat ulang nota, lalu coba lagi.');internalLock.current=false;setInternalBusy(false);}
 }
 if(isOwnerInternalDraft(o))return <Card><Text style={s.h2}>Pembayaran</Text><Button label={internalBusy?'Menyimpan…':'Link Aja'} disabled={internalBusy||!live} onPress={()=>void submitInternal()}/>{!!internalError&&<Text accessibilityRole="alert" style={{color:c.red}}>{internalError}</Text>}</Card>;
 if(choice==='qris'&&o.payment!=='PAID')return <StaticQrisForm order={o} close={()=>setChoice('choose')} onSubmit={onStaticQris} live={live}/>;
 if(o.payment==='PAID')return <Card><Text style={s.h2}>Pembayaran</Text><View style={[s.checkoutChoice,{backgroundColor:c.greenSoft,borderColor:c.green}]}><View style={{flex:1}}><Text style={{fontWeight:'900',color:c.green}}>✓ Lunas{paymentMethodLabel(o.method)?' · '+paymentMethodLabel(o.method):''}</Text><Text style={s.small}>{o.method==='owner_internal'?'Pembayaran internal · tanpa uang masuk':live?"Pembayaran tercatat":"Pembayaran tercatat (uji)"}</Text></View><Text style={[s.h2,{color:c.green}]}>{rupiah(o.total)}</Text></View>{purpose==='finish'&&<Button label={finishBusy?'Menyelesaikan…':finishRetry?'Simpan Order Selesai':'Selesaikan Order'} disabled={finishBusy} onPress={onFinish}/>}</Card>;
 if(purpose==='create'&&o.paymentDeferred&&o.payment!=='PENDING')return <Card><Text style={s.h2}>Pembayaran</Text><View style={[s.checkoutChoice,{backgroundColor:c.orangeSoft,borderColor:c.orange}]}><View style={{flex:1}}><Text style={{fontWeight:'800',color:c.orange}}>Bayar saat pengambilan</Text><Text style={s.small}>Belum lunas</Text></View><Text style={[s.h2,{color:c.orange}]}>{rupiah(o.total)}</Text></View></Card>;
 if(o.payment==='PENDING'&&live)return <Card><Text style={s.h2}>QRIS menunggu pembayaran</Text><Text style={s.muted}>Pembayaran melalui gateway belum dikonfirmasi.</Text></Card>;
 if(o.payment==='PENDING')return <Card><Text style={s.h2}>QRIS</Text><Pill text="QRIS menunggu pembayaran (uji)" tone="warn"/><Text style={s.muted}>QRIS asli belum diaktifkan. Tidak ada QR pembayaran nyata.</Text><Text style={s.stat}>{rupiah(o.total)}</Text><Button label="Simulasi QRIS berhasil" onPress={()=>safe(()=>onSave(confirmQrisPreview(o,now())))}/><Button label="Simulasi QRIS kedaluwarsa" kind="outline" onPress={()=>{onSave({...o,payment:'EXPIRED',method:null});setChoice('choose')}}/></Card>;
 if(choice==='cash')return <Modal visible animationType="slide" onRequestClose={()=>{Keyboard.dismiss();setChoice('choose')}}><SafeAreaView style={s.root} edges={['top','bottom']}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined}><View style={s.wizardHeader}><Pressable accessibilityRole="button" accessibilityLabel="Kembali ke pilihan pembayaran" style={{minHeight:44,justifyContent:'center',paddingRight:12}} onPress={()=>{Keyboard.dismiss();setChoice('choose')}}><View style={{transform:[{rotate:'180deg'}]}}><Icon name="chevron" size={23}/></View></Pressable><Text style={s.h1}>Bayar tunai</Text></View><ScrollView style={{flex:1}} keyboardShouldPersistTaps="handled" contentContainerStyle={s.wizardContent}><Card><Text style={s.label}>Total tagihan</Text><Text style={[s.stat,{color:c.brandDeep}]}>{rupiah(o.total)}</Text><Field label="Uang diterima (tunai)" value={cash} onChangeText={setCash} numeric placeholder={o.total.toLocaleString('id-ID')}/><Text style={s.muted}>Kembalian: {rupiah(Math.max(0,(money(cash)||0)-o.total))}</Text>{!!cash&&(!Number.isSafeInteger(money(cash))||money(cash)<o.total)&&<Text accessibilityRole="alert" style={{color:c.red}}>Uang diterima belum cukup.</Text>}<Button label="Konfirmasi tunai" disabled={!cash||!Number.isSafeInteger(money(cash))||money(cash)<o.total} onPress={()=>safe(()=>{const paid=cashPayment(o,money(cash),shift,now());Keyboard.dismiss();setChoice('choose');onSave(paid)})}/><Button label="Kembali" kind="outline" onPress={()=>{Keyboard.dismiss();setChoice('choose')}}/></Card></ScrollView></KeyboardAvoidingView></SafeAreaView></Modal>;
 return <Card><Text style={s.h2}>Pembayaran</Text>{purpose==='finish'&&<Text style={s.label}>Selesaikan pembayaran dahulu</Text>}<Pressable accessibilityRole="button" style={[s.checkoutChoice,{backgroundColor:c.brandDeep,borderColor:c.brandDeep,minHeight:64}]} onPress={()=>setChoice('qris')}><Icon name="qris" color={c.white}/><Text style={{flex:1,color:c.white,fontSize:16,fontWeight:'900'}}>QRIS</Text><Text style={{color:c.white,fontSize:22}}>›</Text></Pressable><Pressable accessibilityRole="button" style={[s.checkoutChoice,{borderColor:c.brandDeep,backgroundColor:c.white}]} onPress={()=>setChoice('cash')}><Icon name="wallet"/><Text style={{flex:1,color:c.brandDeep,fontWeight:'800',fontSize:15}}>Bayar tunai</Text><Icon name="chevron" size={16}/></Pressable>{purpose==='create'&&o.status==='RECEIVED'&&<Pressable accessibilityRole="button" style={{minHeight:44,justifyContent:'center',alignItems:'center'}} onPress={()=>safe(()=>onSave(deferPayment(o)))}><Text style={[s.label,{color:c.muted}]}>Bayar saat pengambilan</Text></Pressable>}</Card>
}
function ReceiptAction({order:o,outlet,event,onSave,live,readyDrafts}:{live?:boolean;order:Order;outlet:typeof outlets[number];event:WhatsAppEvent;onSave:(o:Order)=>void|Promise<void>;readyDrafts?:Map<string,string>;safe?:(fn:()=>void)=>void}){
 const [preview,setPreview]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const compactPickup=event==='ready'&&!requiresDeliveryNotice(o);
 const launchLock=useRef(false);const pendingReady=event==='ready'&&!!readyDrafts?.has(o.id);
 const label=event==='completion'?'Kirim Nota & Terima Kasih via WA':event==='ready'?'Kirim WA '+readyStageLabel(o):event==='followup'?'Kirim Pesan Terima Kasih via WA':'Kirim Nota via WhatsApp';
 const settings={ownerPhone:process.env.EXPO_PUBLIC_OWNER_FEEDBACK_WHATSAPP,...o.messageSettings};
 const draft=()=>prepareWhatsApp(o,outlet,event,settings);
 async function launch(){
  if(launchLock.current)return;launchLock.current=true;setBusy(true);setError('');
  try{
   if(event==='ready'&&readyDrafts)await notifyReadyFromDevice(o,outlet,Platform.OS,url=>Linking.openURL(url),async saved=>{await onSave(saved)},readyDrafts,now(),settings);
   else{await openWhatsApp(o,outlet,event,Platform.OS,url=>Linking.openURL(url),settings);await onSave(recordWhatsAppOpened(o,event,now()));}
   setPreview('');
  }
  catch(e){setError(event==='ready'&&readyDrafts?.has(o.id)?'Pemberitahuan belum tersimpan. Coba simpan ulang.':e instanceof Error&&/izin|nomor|order|outlet|pembayaran/i.test(e.message)?e.message:'WhatsApp tidak dapat dibuka. Pastikan WA/WA Business terpasang dan akun outlet aktif.');}
  finally{launchLock.current=false;setBusy(false)}
 }
 return <Card>{!compactPickup&&<><Text style={s.h2}>{event==='completion'?'Kirim nota penyelesaian':event==='ready'?readyStageLabel(o):event==='followup'?'Pesan terima kasih':'Kirim nota pelanggan'}</Text><Text style={s.small}>WhatsApp {o.phone||'Belum tersedia'}</Text></>}
 <Pressable accessibilityRole="button" disabled={busy||!o.consent||!o.phone} style={[s.checkoutChoice,{backgroundColor:c.green,borderColor:c.green,opacity:busy||!o.consent||!o.phone?0.5:1}]} onPress={launch}><Text style={{flex:1,color:c.white,fontWeight:'900',fontSize:14,textAlign:'center'}}>{busy?'Memproses…':pendingReady?'Simpan Pemberitahuan':label}</Text></Pressable>
 {!compactPickup&&<>{event!=='ready'&&<Text style={s.small}>{live?"Pastikan penerima dan akun WA outlet benar. Tekan Kirim di WhatsApp.":"Data order uji. Periksa penerima, isi pesan dan akun WA outlet sebelum menekan Kirim di WhatsApp."}</Text>}
 <Button label={preview?'Tutup pratinjau':'Lihat pesan'} kind="outline" disabled={busy||!o.consent||!o.phone} onPress={()=>{if(preview){setPreview('');return}try{setPreview(draft().text);setError('')}catch(e){setError(e instanceof Error?e.message:String(e))}}}/>
 {!!preview&&<View style={[s.photo,s.detailSurface]}><Text selectable style={{color:c.text,lineHeight:21}}>{preview}</Text></View>}</>}
 {!!error&&<Text style={{color:c.red}}>{error}</Text>}
 {!o.consent&&<Text style={s.small}>Izin WhatsApp pelanggan belum diberikan.</Text>}</Card>
}
function OrderDetail({order:o,outlet,shift,loyal,at,checkout,onCheckout,onBack,onSave,onComplete,onReadyNotice,readyNoticeDrafts,onStartIroning,onStaticQris,onOwnerInternal,completionDrafts,safe,live}:{live?:boolean;order:Order;outlet:typeof outlets[number];shift?:Shift;loyal:boolean;at:string;checkout:CheckoutPurpose|null;onCheckout:(p:CheckoutPurpose|null)=>void;onBack:()=>void;onSave:(o:Order)=>void;onComplete:(o:Order)=>Promise<void>;onReadyNotice:(o:Order)=>Promise<void>;readyNoticeDrafts:Map<string,string>;onStartIroning:(o:Order)=>void;onStaticQris:StaticQrisSubmit;onOwnerInternal:OwnerInternalSubmit;completionDrafts:Map<string,string>;safe:(fn:()=>void)=>void}){
 const [showReceipt,setShowReceipt]=useState(false);
 const [finishBusy,setFinishBusy]=useState(false),[finishError,setFinishError]=useState('');
 const finishLock=useRef(false);
 const settings={ownerPhone:process.env.EXPO_PUBLIC_OWNER_FEEDBACK_WHATSAPP,...o.messageSettings};
 const next=nextProductionStage(o),complete=o.status==='HANDED_OVER',showCheckout=(!!checkout||!!o.isDraft)&&!complete;
 const finishing=finishBusy||completionDrafts.has(o.id)||checkout==='finish';
 async function finish(){
  if(finishLock.current||!canFinishReadyOrder(o))return;
  if(o.payment!=='PAID'){onCheckout('finish');return}
  finishLock.current=true;setFinishBusy(true);setFinishError('');
  try{await completeOrderFromDevice(o,outlet,Platform.OS,url=>Linking.openURL(url),onComplete,completionDrafts,now(),settings);onCheckout(null);onBack();}
  catch(e){setFinishError(completionDrafts.has(o.id)?'Order belum tersimpan. Tekan Simpan Order Selesai untuk mencoba lagi tanpa membuka WhatsApp ulang.':(e instanceof Error?e.message:'Order belum selesai. Periksa WhatsApp atau koneksi, lalu coba lagi.'));}
  finally{finishLock.current=false;setFinishBusy(false)}
 }
 return <><Pressable disabled={finishBusy} onPress={onBack}><Text style={s.link}>‹ Kembali ke daftar order</Text></Pressable><Header title={o.isDraft?"Pembayaran":"Detail Order"} subtitle={o.number}/>
 {checkout==='create'&&!o.isDraft&&<View style={{padding:10,borderRadius:10,backgroundColor:c.greenSoft}}><Text style={{color:c.green,fontWeight:'800'}}>✓ Order berhasil dibuat</Text></View>}
 <Card><View style={s.line}><View style={{flex:1,gap:5}}><CustomerName name={o.customer} loyal={loyal} ownerInternal={isOwnerInternalOrder(o)}/><Text style={s.small}>WhatsApp {o.phone||'Belum tersedia'}</Text></View>{!o.isDraft&&<Button label={showReceipt?'Tutup nota':'Nota'} kind="soft" onPress={()=>setShowReceipt(!showReceipt)}/>}</View></Card>
 {!o.isDraft&&<View style={s.wrap}>{isExpressOrder(o)&&<View style={s.expressBadge}><Text style={s.expressBadgeText}>⚡ EXPRESS</Text></View>}{isOverdueOrder(o,at)&&<Pill text={`Terlambat ${overdueMinutes(o,at)} menit`} tone="bad"/>}<Pill text={stageLabel(o)} tone={o.status==='READY'||complete?'good':'neutral'}/><Pill text={o.payment==='PAID'&&o.method==='owner_internal'?'Lunas · Link Aja':labels[o.payment]} tone={o.payment==='PAID'?'good':'warn'}/></View>}
 <Card style={s.detailSurface}><Text style={s.h2}>Detail laundry</Text><View style={s.detailDivider}/>{o.items.map((i,j)=><View style={[s.line,j<o.items.length-1&&s.detailItemRow]} key={j}><View style={{flex:1}}><Text style={s.h2}>{i.name}{i.dettol?' + Dettol':''}{i.softener?' + Softener':''}</Text><Text style={s.small}>{i.billable.toLocaleString('id-ID',{maximumFractionDigits:6})} {i.unit}</Text></View><Text style={s.h2}>{rupiah(i.subtotal)}</Text></View>)}{(o.shippingFee??0)>0&&<View style={s.line}><Text style={s.label}>Ongkir · {deliveryOption(o.deliveryMode).label}</Text><Text style={s.h2}>{rupiah(o.shippingFee!)}</Text></View>}{!o.isDraft&&<Text style={s.muted}>Janji selesai: {fmtDate(o.dueAt)} WIB</Text>}<View style={s.detailDivider}/><View style={s.line}><Text style={s.label}>Total tagihan</Text><Text style={s.stat}>{rupiah(o.total)}</Text></View>{showReceipt&&<View style={[s.photo,s.detailSurface]}><Text selectable style={{color:c.text,lineHeight:22}}>{complete?completionReceiptText(o,outlet):receiptText(o,outlet)}</Text></View>}</Card>
 {complete?<><Card style={{backgroundColor:c.greenSoft}}><Text style={[s.h1,{color:c.green}]}>✓ Order selesai</Text><Text style={s.label}>Pakaian sudah diserahkan</Text>{o.handedAt&&<Text style={s.small}>{fmtDate(o.handedAt)} WIB</Text>}</Card>{o.consent&&o.phone&&!o.notices.some(n=>(n.event==='completion'||n.event==='followup')&&n.state==='opened')&&<ReceiptAction live={live} order={o} outlet={outlet} event="completion" onSave={onSave} safe={safe}/>}<Button label="Kembali ke daftar order" kind="outline" onPress={onBack}/></>:showCheckout?<><PaymentCheckout live={live} key={checkout} order={o} purpose={checkout??'create'} shift={shift} onSave={onSave} onFinish={()=>void finish()} finishBusy={finishBusy} finishRetry={completionDrafts.has(o.id)} onStaticQris={onStaticQris} onOwnerInternal={onOwnerInternal} safe={safe}/>{!o.isDraft&&checkout!=='finish'&&(o.payment==='PAID'||(checkout==='create'&&o.paymentDeferred&&o.payment!=='PENDING'))&&<><ReceiptAction live={live} order={o} outlet={outlet} event="receipt" onSave={onSave} safe={safe}/><Button label="Kembali ke daftar order" kind="outline" onPress={onBack}/></>}</>:<>
 {o.payment!=='PAID'&&o.status!=='READY'&&<Button label="Pembayaran" kind="outline" onPress={()=>onCheckout(o.status==='RECEIVED'&&!o.paymentDeferred?'create':'pay')}/>}
 <Card style={s.detailSurface}><View style={s.line}><Text style={s.h2}>Proses pengerjaan</Text><Pill text={stageLabel(o)} tone={o.status==='READY'?'good':'neutral'}/></View><View style={s.detailDivider}/><ProgressTimeline order={o}/>
 {o.stage==='IRON_QUEUE'&&!o.ironingWorker?<Button label="Mulai Setrika" onPress={()=>onStartIroning(o)}/>:next==='READY'?<Button label={readyStageLabel(o)} onPress={()=>safe(()=>onSave(advanceProduction(o,now())))}/>:next?<Button label={o.stage==='IRON_QUEUE'&&o.ironingWorker?'Selesai Setrika · Packing':o.status==='RECEIVED'?'Mulai '+productionLabels[next]:'Lanjut ke '+productionLabels[next]} onPress={()=>safe(()=>onSave(advanceProduction(o,now())))}/>:canFinishReadyOrder(o)?<Button label={finishBusy?'Menyelesaikan…':completionDrafts.has(o.id)?'Simpan Order Selesai':canNotifyViaWhatsApp(o)?'Selesaikan Order':'Selesaikan tanpa WA'} disabled={finishBusy} onPress={()=>void finish()}/>:null}
 {o.evidence&&(o.evidence.uri?<Image source={{uri:o.evidence.uri}} style={s.evidence}/>:<Text style={s.small}>Foto sudah dihapus (retensi 2 bulan)</Text>)}</Card>
 {showReadyNotification(o,finishing)&&<ReceiptAction live={live} order={o} outlet={outlet} event="ready" onSave={onReadyNotice} readyDrafts={readyNoticeDrafts} safe={safe}/>}
 {showReceipt&&!finishing&&(o.payment==='PAID'||o.paymentDeferred&&o.payment!=='PENDING')&&o.status!=='CANCELLED'&&<ReceiptAction live={live} order={o} outlet={outlet} event="receipt" onSave={onSave} safe={safe}/>}
 </>}
 {!!finishError&&<Text accessibilityRole="alert" style={{color:c.red}}>{finishError}</Text>}
 </>
}
function PettyCashPanel({book,outlet,onBelanja,onFund,canFund,live}:{canFund?:boolean;live?:boolean;book:Book;outlet:typeof outlets[number];onBelanja:()=>void;onFund:()=>void}){
 const summary=pettySummary(book,outlet.id),[selectedExpense,setSelectedExpense]=useState<Expense|undefined>();
 return <><Header title="Petty Cash" subtitle={'Kas kecil outlet · '+outlet.name}/>
 <View style={s.incomeHero}><View style={s.line}><Text style={s.incomeLabel}>Sisa saldo</Text><View style={s.heroIcon}><Icon name="wallet" color={c.white}/></View></View><Text style={[s.incomeValue,{fontSize:36}]}>{rupiah(summary.balance)}</Text><View style={s.incomeDivider}/><View style={s.dashboardGrid}><View style={{flex:1,gap:4}}><Text style={s.heroSub}>Dana diterima</Text><Text style={s.omzetValue}>{rupiah(summary.received)}</Text></View><View style={{flex:1,gap:4}}><Text style={s.heroSub}>Total digunakan</Text><Text style={s.omzetValue}>{rupiah(summary.spent)}</Text></View></View></View>
 <Button label="+ Catat Belanja" onPress={onBelanja} disabled={summary.balance<=0}/>
 <Header title="Riwayat belanja" subtitle="Transaksi kas kecil"/>
 {summary.entries.length===0?<Card><Text style={s.empty}>Belum ada dana atau belanja yang tercatat.</Text></Card>:summary.entries.map(entry=>entry.kind==='expense'?<Pressable key={'e-'+entry.id} accessibilityRole="button" onPress={()=>setSelectedExpense(entry.expense)} style={[s.card,s.line]}><View style={{flex:1,gap:5}}><Text style={s.h2}>{entry.expense.note}</Text><Text style={s.small}>{fmtDate(entry.at)} · {entry.expense.evidence.uri?'Foto bukti':'Foto kedaluwarsa'}</Text></View><Text style={[s.h2,{color:c.red}]}>−{rupiah(entry.amount)}</Text><Icon name="chevron" color={c.muted} size={16}/></Pressable>:<Card key={'f-'+entry.id}><View style={s.line}><View style={{flex:1}}><Text style={[s.h2,{color:c.green}]}>Dana masuk dari Owner</Text><Text style={s.small}>{fmtDate(entry.at)}</Text></View><Text style={[s.h2,{color:c.green}]}>+{rupiah(entry.amount)}</Text></View></Card>)}
 {canFund&&<Pressable accessibilityRole="button" style={{alignItems:'center',padding:8}} onPress={onFund}><Text style={[s.small,{color:c.brandDeep}]}>{live?"Alokasi dana Owner":"Simulasi alokasi dana Owner (uji)"}</Text></Pressable>}
 {selectedExpense&&<Dialog title="Detail belanja" onClose={()=>setSelectedExpense(undefined)}><Card style={s.detailSurface}><Text style={s.h2}>{selectedExpense.note}</Text><Text style={s.stat}>{rupiah(selectedExpense.amount)}</Text><Text style={s.small}>{fmtDate(selectedExpense.createdAt)} WIB</Text>{selectedExpense.evidence.uri?<Image source={{uri:selectedExpense.evidence.uri}} resizeMode="contain" style={{height:280,width:'100%',borderRadius:12,backgroundColor:c.surface}}/>:<Text style={s.small}>Foto sudah dihapus (retensi 2 bulan)</Text>}</Card></Dialog>}
 </>
}
function ExpenseForm({close,balance,onSubmit,outletId,live,recovered}:{close:()=>void;balance:number;outletId:string;live:boolean;recovered?:CameraDraft;onSubmit:(note:string,amount:number,evidence:Evidence,requestId:string)=>Promise<void>}){
 const [note,setNote]=useState(recovered?.note??''),[amount,setAmount]=useState(recovered?.amount??''),[evidence,setEvidence]=useState<Evidence>(),[photoBusy,setPhotoBusy]=useState(false),[previewReady,setPreviewReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const value=money(amount),valid=!!note.trim()&&Number.isSafeInteger(value)&&value>0&&value<=balance&&!!evidence?.verified&&!!evidence.uri&&!photoBusy&&previewReady;
 const expenseRequestId=useRef(recovered?.id??uid()),submitLock=useRef(false);
 async function beforeCapture(){const scope=await cameraScope(live);if(!scope)throw Error('Sesi tidak tersedia. Masuk kembali sebelum mengambil foto.');await saveCameraDraft({scope,outletId,id:expenseRequestId.current,note,amount,at:Date.now()});}
async function submit(){if(!valid||!evidence||submitLock.current)return;submitLock.current=true;setBusy(true);try{await onSubmit(note,value,evidence,expenseRequestId.current)}catch(e){submitLock.current=false;setError((e as Error).message);setBusy(false)}}
 return <Modal visible animationType="slide" onRequestClose={busy||photoBusy?()=>{}:close}><SafeAreaView style={s.wizard} edges={['top','bottom']}>
 <View style={s.wizardHeader}><View style={{flex:1}}><Text style={s.h1}>Catat Belanja</Text><Text style={s.small}>Petty Cash</Text></View><Pressable disabled={busy||photoBusy} onPress={close} accessibilityLabel="Tutup"><Text style={[s.h1,{color:c.brandDeep}]}>×</Text></Pressable></View>
 <ScrollView keyboardShouldPersistTaps="handled" style={{flex:1}} contentContainerStyle={s.wizardContent}>
 <Card style={{backgroundColor:c.brandSoft}}><View style={s.line}><Text style={[s.label,{color:c.brandDeep}]}>Saldo tersedia</Text><Text style={[s.stat,{color:c.brandDeep}]}>{rupiah(balance)}</Text></View></Card>
 <Field label="Digunakan untuk apa?" value={note} onChangeText={setNote} placeholder="Contoh: Beli galon, gas, iuran kebersihan"/>
 <Label>Nominal belanja</Label><View style={[s.weightCard,s.line]}><Text style={s.stat}>Rp</Text><LocalizedNumberInput accessibilityLabel="Nominal belanja" value={amount} onChangeText={setAmount} placeholder="0" placeholderTextColor={c.muted} style={[s.weightInput,{flex:1,textAlign:'right',fontSize:34,color:c.brandDeep}]}/></View>
 <View style={s.wrap}><Text style={s.h2}>Foto bukti</Text><Pill text="Wajib" tone="bad"/></View><Photo value={evidence} onChange={setEvidence} onBusyChange={setPhotoBusy} onPreviewReady={setPreviewReady} beforeCapture={beforeCapture} recover={!!recovered}/><Text style={s.small}>Struk, nota, atau foto barang.</Text>
 {value>balance&&<Text style={{color:c.red}}>Nominal melebihi saldo petty cash.</Text>}{error&&<Text style={{color:c.red}}>{error}</Text>}
 </ScrollView><View style={s.wizardFooter}><View style={s.line}><Text style={[s.label,{flex:1}]}>Sisa saldo setelah belanja</Text><Text style={[s.stat,value>balance&&{color:c.red}]}>{rupiah(balance-value)}</Text></View><Button label={busy?'Menyimpan…':'Simpan Belanja'} disabled={!valid||busy} onPress={submit}/></View></SafeAreaView></Modal>
}
function AmountForm({title,label,extra,reason=false,initialValue='',close,onSubmit}:{title:string;label:string;extra?:string;reason?:boolean;initialValue?:string;close:()=>void;onSubmit:(amount:number,note:string,requestId:string)=>void}){const requestId=useRef(uid());const [value,setValue]=useState(initialValue),[note,setNote]=useState('');return <Dialog title={title} onClose={close}>{extra&&<Text style={s.muted}>{extra}</Text>}<Field label={label} value={value} onChangeText={setValue} numeric placeholder="0"/>{reason&&<Field label="Alasan selisih (wajib bila berbeda)" value={note} onChangeText={setNote} multiline/>}<Button label="Simpan" disabled={!value.trim()} onPress={()=>onSubmit(money(value),note,requestId.current)}/></Dialog>}
function ConnectedRoot(){
 const [options,setOptions]=useState<LiveOutlet[]>([]),[loading,setLoading]=useState(true),[username,setUsername]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState('');
 useEffect(()=>{posRestore().then(setOptions).catch(e=>setError(String(e.message??e))).finally(()=>setLoading(false))},[]);
 async function login(){setLoading(true);setError('');try{setOptions(await posSignIn(username,password));setPassword('')}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setLoading(false)}}
 async function logout(){try{await posSignOut()}finally{setOptions([]);setPassword('')}}
 if(loading)return <SafeAreaView style={s.loading}><ActivityIndicator color={c.brandDeep}/><Text style={s.muted}>Menghubungkan ke Jadiwangi Operations…</Text></SafeAreaView>;
 if(options.length)return <AppShell live={options} onLogout={()=>void logout()}/>;
 return <SafeAreaView style={s.root}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:24,gap:16,flexGrow:1,justifyContent:'center',maxWidth:480,width:'100%',alignSelf:'center'}}><Image source={logo} style={{width:90,height:90,borderRadius:20,alignSelf:'center'}}/><Text style={s.h1}>Masuk Jadiwangi POS</Text><Text style={s.muted}>Akun terdaftar di Jadiwangi Operations. Akses sesuai outlet yang diberikan Owner.</Text><View style={s.fieldWrap}><Label>Username</Label><TextInput accessibilityLabel="Username" style={s.input} value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="Username akun POS" placeholderTextColor={c.muted}/></View><LoginPasswordField value={password} onChange={setPassword}/>{!!error&&<Text style={{color:c.red}}>{error}</Text>}<Button label="Masuk" disabled={!username.trim()||!password} onPress={()=>void login()}/><AppVersion/></ScrollView></SafeAreaView>
}
export default function App(){return <SafeAreaProvider>{connectedMode?<ConnectedRoot/>:<AppShell/>}</SafeAreaProvider>}
const s=StyleSheet.create({detailSurface:{backgroundColor:c.detailBg,borderColor:c.detailBorder},detailDivider:{height:StyleSheet.hairlineWidth,backgroundColor:c.detailDivider},detailItemRow:{borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:c.detailDivider,paddingBottom:10},passwordToggle:{minHeight:46,minWidth:82,paddingHorizontal:8,borderWidth:1,borderColor:c.border,borderRadius:12,backgroundColor:c.brandSoft,justifyContent:'center',alignItems:'center'},passwordToggleText:{fontSize:12,fontWeight:'800',color:c.brandDeep},deliveryOverlay:{position:'absolute',top:0,bottom:0,left:0,right:0,backgroundColor:'#251B3066',justifyContent:'flex-end'},deliverySheet:{backgroundColor:c.surface,borderTopLeftRadius:24,borderTopRightRadius:24,padding:18,gap:12,paddingBottom:30},checkoutChoice:{borderWidth:1,borderColor:c.border,borderRadius:13,padding:14,flexDirection:'row',alignItems:'center',gap:10,minHeight:48},stageLine:{flexDirection:'row',alignItems:'center',gap:12,minHeight:43,paddingHorizontal:9,paddingVertical:8,borderRadius:10},stageDot:{width:24,height:24,borderRadius:12,borderWidth:1.5,borderColor:c.border,backgroundColor:c.white,justifyContent:'center',alignItems:'center'},wizard:{flex:1,backgroundColor:c.bg},wizardHeader:{padding:18,flexDirection:'row',alignItems:'center',backgroundColor:c.surface,borderBottomWidth:1,borderColor:c.border},wizardContent:{padding:18,gap:14,maxWidth:620,width:'100%',alignSelf:'center'},steps:{flexDirection:'row',alignItems:'center',padding:12,borderRadius:12,borderWidth:1,borderColor:c.border,backgroundColor:c.surface},wizardCategory:{flex:1,minHeight:46,borderWidth:1,borderColor:c.border,borderRadius:12,backgroundColor:c.surface,padding:12,gap:5,alignItems:'center',justifyContent:'center'},weightCard:{padding:15,gap:5,borderWidth:2,borderColor:c.brandDeep,borderRadius:18,backgroundColor:c.surface},weightInput:{fontSize:44,fontWeight:'900',color:c.text,textAlign:'center',minWidth:130,maxWidth:240,padding:8},addonCheck:{flexDirection:'row',alignItems:'center',gap:7,minHeight:40,paddingHorizontal:2},checkSquare:{width:20,height:20,borderRadius:4,borderColor:c.muted,borderWidth:1.5,alignItems:'center',justifyContent:'center',backgroundColor:c.surface},wizardFooter:{backgroundColor:c.surface,borderTopWidth:1,borderColor:c.border,padding:16,gap:10,maxWidth:620,width:'100%',alignSelf:'center'},incomeHero:{borderRadius:22,backgroundColor:c.brandDeep,padding:19,gap:13},heroIcon:{width:44,height:44,borderRadius:14,backgroundColor:c.brand,alignItems:'center',justifyContent:'center'},incomeLabel:{color:c.white,fontWeight:'800',fontSize:15},incomeValue:{fontSize:30,fontWeight:'900',color:c.white,letterSpacing:-.7},incomeDivider:{height:1,backgroundColor:c.brand},omzetValue:{fontSize:18,fontWeight:'800',color:c.white},dashboardGrid:{flexDirection:'row',gap:12},dashboardTile:{flex:1,minWidth:0,borderRadius:17,borderWidth:1,borderColor:c.border,backgroundColor:c.surface,padding:13,gap:7,minHeight:152},tileIcon:{width:40,height:40,borderRadius:12,backgroundColor:c.brandSoft,alignItems:'center',justifyContent:'center'},tileValue:{fontSize:31,fontWeight:'800',color:c.text,fontVariant:['tabular-nums']},tileLabel:{fontSize:12.5,fontWeight:'800',color:c.text},orderFilters:{flexDirection:'row',gap:6,flexWrap:'wrap'},filterCompact:{flexGrow:1,alignItems:'center',paddingHorizontal:8,paddingVertical:10,minHeight:42},queueCard:{backgroundColor:c.surface,borderWidth:1,borderColor:c.border,borderRadius:16,padding:14,gap:12},expressCard:{backgroundColor:c.expressSoft,borderColor:c.expressBorder,borderLeftWidth:4,borderLeftColor:c.gold},expressBadge:{backgroundColor:c.expressBadge,paddingHorizontal:10,paddingVertical:6,borderRadius:10},expressBadgeText:{fontSize:11,fontWeight:'900',color:c.expressText},bottomInner:{width:'100%',maxWidth:760,alignSelf:'center',flexDirection:'row',alignItems:'flex-end'},navIconWrap:{width:44,height:31,borderRadius:14,overflow:'hidden',alignItems:'center',justifyContent:'center'},createNav:{flex:1,minWidth:0,alignItems:'center',paddingHorizontal:0,gap:4,marginTop:-23},createCircle:{width:60,height:60,borderRadius:32,backgroundColor:c.brandDeep,borderWidth:5,borderColor:c.brandSoft,alignItems:'center',justifyContent:'center'},createPlus:{fontSize:36,lineHeight:42,color:c.white,fontWeight:'900'},createLabel:{fontSize:10.5,color:c.brandDeep,fontWeight:'800',marginBottom:4,textAlign:'center'},root:{flex:1,backgroundColor:c.bg},loading:{flex:1,justifyContent:'center',alignItems:'center',gap:20,backgroundColor:c.bg},top:{paddingHorizontal:16,paddingVertical:10,flexDirection:'row',alignItems:'center',gap:10,backgroundColor:c.surface,borderBottomWidth:1,borderColor:c.border},logo:{width:46,height:46,borderRadius:12},brand:{fontSize:17,fontWeight:'800',color:c.text},outlet:{backgroundColor:c.brandSoft,paddingHorizontal:10,paddingVertical:8,borderRadius:12,minWidth:94,maxWidth:126},tiny:{fontSize:10,color:c.muted},banner:{backgroundColor:c.bg,paddingHorizontal:12,paddingTop:5,paddingBottom:0},bannerText:{fontSize:9.5,fontWeight:'600',color:c.muted,textAlign:'center'},content:{padding:18,paddingBottom:24,gap:12},sectionHead:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},h1:{fontWeight:'800',fontSize:28,color:c.text,letterSpacing:-.7},h2:{fontSize:15,fontWeight:'800',color:c.text},muted:{fontSize:13,color:c.muted,lineHeight:20},small:{fontSize:12,color:c.muted,lineHeight:17},label:{fontSize:13,color:c.text,fontWeight:'700'},stat:{fontSize:22,fontWeight:'900',color:c.text,letterSpacing:-.6},card:{borderRadius:radius.md,backgroundColor:c.surface,borderWidth:1,borderColor:c.border,padding:15,gap:12},hero:{flexDirection:'row',alignItems:'center',gap:15,backgroundColor:c.brandDeep,borderRadius:radius.lg,padding:20},heroLabel:{fontSize:11,color:'#F2D9FA',fontWeight:'800',letterSpacing:1.4},heroTitle:{fontSize:24,fontWeight:'900',color:c.white,letterSpacing:-.7},heroSub:{fontSize:12,lineHeight:18,color:'#F2D9FA'},btn:{paddingHorizontal:15,paddingVertical:13,borderRadius:12,alignItems:'center',justifyContent:'center',minHeight:44},btnText:{fontSize:13,fontWeight:'800',textAlign:'center'},metricRow:{flexDirection:'row',gap:10,flexWrap:'wrap'},pill:{alignSelf:'flex-start',paddingHorizontal:9,paddingVertical:5,borderRadius:99},pillText:{fontSize:11,fontWeight:'800'},orderRow:{flexDirection:'row',gap:12,paddingVertical:8,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:c.border},link:{fontSize:13,fontWeight:'800',color:c.brandDeep},empty:{color:c.muted,fontSize:14,textAlign:'center',paddingVertical:24},input:{borderWidth:1,borderColor:c.border,borderRadius:12,paddingHorizontal:14,paddingVertical:12,minHeight:46,backgroundColor:c.surface,color:c.text,fontSize:15},fieldWrap:{gap:6},filter:{borderWidth:1,borderColor:c.border,backgroundColor:c.surface,borderRadius:12,paddingHorizontal:11,paddingVertical:9},wrap:{flexDirection:'row',flexWrap:'wrap',gap:8},line:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},item:{flexDirection:'row',alignItems:'center',gap:10,padding:10,borderWidth:1,borderColor:c.border,borderRadius:12},photo:{borderWidth:1,borderColor:c.border,borderRadius:12,padding:12,gap:10,backgroundColor:c.bg},evidence:{height:128,width:'100%',borderRadius:12},bottom:{backgroundColor:c.surface,borderTopWidth:1,borderColor:c.border,paddingTop:10,paddingBottom:5,paddingHorizontal:3},nav:{flex:1,minWidth:0,alignItems:'center',gap:5,paddingVertical:4,paddingHorizontal:0},navIcon:{fontSize:23,color:c.muted,fontWeight:'800'},navText:{fontSize:10.5,color:c.muted,fontWeight:'600',width:'100%',textAlign:'center'},rail:{width:152,gap:8,borderRightWidth:1,borderColor:c.border,backgroundColor:c.surface,padding:12},navWide:{flexDirection:'row',alignItems:'center',gap:10,padding:12,borderRadius:12},footer:{fontSize:11,color:c.muted,textAlign:'center',paddingVertical:14},overlay:{flex:1,backgroundColor:'rgba(37,27,48,0.45)',justifyContent:'flex-end',alignItems:'center'},sheet:{backgroundColor:c.bg,borderTopLeftRadius:26,borderTopRightRadius:26,padding:18,gap:12,maxHeight:'94%',width:'100%',maxWidth:620},toast:{position:'absolute',bottom:81,left:18,right:18,padding:12,backgroundColor:c.text,borderRadius:12,alignItems:'center'}});
