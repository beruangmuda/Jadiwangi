import {useJakartaDay} from './src/useJakartaDay';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {ActivityIndicator,BackHandler,Image,Platform,useWindowDimensions,Pressable,ScrollView,StatusBar,StyleSheet,Text,TextInput,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import {Employees} from './src/Employees';
import {newProfile,type Profile} from './src/profiles';
import {PayrollScreen,type PayrollEntry,payrollColors as c} from './src/PayrollScreen';
import {emptyBook,exampleBook,jakartaMonth,toPayrollRecord,type Book,type MonthRecord} from './src/data';
import {Dashboard} from './src/Dashboard';
import {PosRealtimeSummary} from './src/PosRealtimeSummary';
import type {ReportGroup} from './src/reportGroups';
import {GroupedReports} from './src/GroupedReports';
import {ManageTransactions} from './src/ManageTransactions';
import {PosOwnerPanel} from './src/PosOwnerPanel';
import {ManageMonthlySummary} from './src/ManageMonthlySummary';
import type {MonthlySummary} from './src/monthlySummary';
import {replaceLedgerRow,type LedgerChanges} from './src/ledgerManagement';
import {FilterDropdown} from './src/FilterDropdown';
import {defaultConnection,transcriptionEnabled} from './src/projectConfig';
import {exampleLedger,jakartaDate,type LedgerDraft,type LedgerEntry,type Outlet} from './src/finance';
import {loadConnection,storeConnection,signIn,signOut,listOutlets,createOutlet,readOrWrite,saveLedger,reviseLedger,transcribeExpense,listMonthlyLedger,type Connection,type ProductionWorker} from './src/supabase';
const appMetadata: {version:string;android:{versionCode:number};ios:{buildNumber:string}}=require('./app.json').expo;
const tabs=['Beranda','Gaji','Laporan','Setelan'] as const;
type Tab=typeof tabs[number];
const settingPages=[{id:'pos',title:'Kelola POS',icon:'POS'},{id:'outlet',title:'Kelola Outlet',icon:'OUT'},{id:'transactions',title:'Kelola Transaksi',icon:'TRX'},{id:'employees',title:'Kelola Pegawai',icon:'PGW'}] as const;
const posSettingPages=[{id:'pos-messages',title:'Format Nota & Pesan WA',icon:'WA'},{id:'pos-petty',title:'Petty Cash',icon:'PC'},{id:'pos-catalog',title:'Harga Layanan',icon:'HRG'}] as const;
const employeeSettingPages=[{id:'employee-profile',title:'Edit Pegawai',icon:'PGW'},{id:'employee-accounts',title:'Akun & Hak Akses Pegawai',icon:'AKN'}] as const;
const auditSettingPage={id:'transaction-audit',title:'Riwayat Aktivitas POS',icon:'LOG'} as const;
const allSettingPages=[...settingPages,...posSettingPages,...employeeSettingPages,auditSettingPage] as const;
type SettingPage=typeof allSettingPages[number]['id'];
function settingsParent(page:SettingPage):SettingPage|null{
 if(page==='pos-messages'||page==='pos-petty'||page==='pos-catalog')return 'pos';
 if(page==='employee-profile'||page==='employee-accounts')return 'employees';
 if(page==='transaction-audit')return 'transactions';
 return null;
}
function settingsTitle(page:SettingPage|null){return page===null?'Setelan':allSettingPages.find(p=>p.id===page)?.title??'Setelan';}
function SettingsMenuRow({page,onPress}:{page:typeof allSettingPages[number];onPress:()=>void}){return <Pressable accessibilityRole="button" accessibilityLabel={page.title} style={[s.card,s.settingTrigger,{padding:14}]} onPress={onPress}><View style={s.settingIcon}><Text style={s.settingIconText}>{page.icon}</Text></View><Text style={[s.settingTitle,{flex:1,fontSize:17}]}>{page.title}</Text><Text style={s.settingArrow}>›</Text></Pressable>}
const livePilot=!!defaultConnection.endpoint&&!!defaultConnection.token;

const demoOutlets:Outlet[]=[{id:'demo',name:'Pulomas · contoh'},{id:'demo-depok',name:'Kalimulya · contoh'},{id:'demo-bandung',name:'Ujungberung · contoh'}];
function msg(e:unknown){return e instanceof Error?e.message:'Terjadi kesalahan. Coba lagi.'}
function Btn({label,action,primary=false,disabled=false}:{label:string;action:()=>void;primary?:boolean;disabled?:boolean}){return <Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={[s.button,primary&&s.primary,disabled&&s.disabled]}><Text style={[s.buttonText,primary&&{color:'#170d2d'}]}>{label}</Text></Pressable>}
function makeDemo():Book{const book=exampleBook(Number(jakartaMonth().slice(0,4)));return {...book,profiles:[{...newProfile(),name:'Karyawan A',position:'Produksi',baseSalary:540000,allowance:100000}],ledger:exampleLedger()};}
function makeDemoBooks():Record<string,Book>{
 const first=jakartaDate().slice(0,7)+'-01';
 const samples=[{outlet:0,category:'Pewangi',amount:250000,method:'transfer' as const,note:'Contoh pembelian bahan'},{outlet:0,category:'Kertas Print',amount:100000,method:'cash' as const,note:'Contoh pembelian kertas'},{outlet:0,category:'Petty Cash',amount:200000,method:'cash' as const,note:'Contoh kas kecil'},{outlet:1,category:'Listrik PLN',amount:175000,method:'qris' as const,note:'Contoh pembayaran listrik'},{outlet:2,category:'Plastik & Hanger',amount:50000,method:'other' as const,note:'Contoh pembelian plastik'}];
 return Object.fromEntries(demoOutlets.map((o,i)=>{const book=i===0?makeDemo():{...emptyBook,ledger:[]};return [o.id,{...book,ledger:[...(book.ledger??[]),...samples.filter(x=>x.outlet===i).map((x,j)=>({id:'history-'+i+'-'+j,client_id:'history-'+i+'-'+j,business_date:first,kind:'expense' as const,amount:x.amount,category:x.category,method:x.method,note:x.note}))]}];}));
}
export default function App(){return <SafeAreaProvider><Main/></SafeAreaProvider>}
function Main(){
const width=useWindowDimensions().width,desktop=Platform.OS==='web'&&width>=1100;
const businessDay=useJakartaDay(),attemptedDay=useRef(businessDay);
const [settingsPage,setSettingsPage]=useState<SettingPage|null>(null);
const [voiceBusy,setVoiceBusy]=useState(false),[outletOpen,setOutletOpen]=useState(false);
const [tab,setTab]=useState<Tab>(livePilot?'Setelan':'Beranda'),[book,setBook]=useState<Book>(emptyBook),[demoBooks,setDemoBooks]=useState<Record<string,Book>>(()=>livePilot?{}:makeDemoBooks()),[demoOutletId,setDemoOutletId]=useState(demoOutlets[0].id);
const [connection,setConnection]=useState<Connection|null>(null),[field,setField]=useState<Connection>(defaultConnection),[email,setEmail]=useState(''),[password,setPassword]=useState('');
const [outlets,setOutlets]=useState<Outlet[]>([]),[outlet,setOutlet]=useState<Outlet|undefined>(),[outletName,setOutletName]=useState('');
const [demo,setDemo]=useState(false),[initializing,setInitializing]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[updated,setUpdated]=useState('');
const [month,setMonth]=useState(jakartaMonth),[year,setYear]=useState(Number(jakartaMonth().slice(0,4))),[employee,selectEmployee]=useState('');
const [payrollImport,setPayrollImport]=useState<{outletId:string;employee:string;month:string;worker:ProductionWorker}|null>(null);
const scrollRef=useRef<React.ComponentRef<typeof ScrollView>>(null);
const [reportPage,setReportPage]=useState<ReportGroup|null>(null);
const scrollY=useRef(0),reportListY=useRef(0),pendingReportScroll=useRef<number|null>(null);
const navigateSettings=useCallback((page:SettingPage|null)=>{setSettingsPage(page);setNotice('');requestAnimationFrame(()=>scrollRef.current?.scrollTo({y:0,animated:false}));},[]);
useEffect(()=>{if(tab!=='Setelan'||!settingsPage||Platform.OS!=='android')return;const sub=BackHandler.addEventListener('hardwareBackPress',()=>{if(!busy)navigateSettings(settingsParent(settingsPage));return true});return()=>sub.remove()},[tab,settingsPage,busy,navigateSettings]);
const navigateReport=useCallback((page:ReportGroup|null)=>{
 if(page){reportListY.current=scrollY.current;pendingReportScroll.current=0;}
 else pendingReportScroll.current=reportListY.current;
 setReportPage(page);
},[]);
useEffect(()=>{if(tab!=='Laporan'||pendingReportScroll.current===null)return;
 const target=pendingReportScroll.current;
 const frame=requestAnimationFrame(()=>{scrollRef.current?.scrollTo({y:target,animated:false});pendingReportScroll.current=null;});
 return()=>cancelAnimationFrame(frame);
},[reportPage,tab]);
const lock=useRef(false),cache=useRef(new Map<string,Book>());
function apply(id:string,res:Book){cache.current.set(id,res);setBook(res);setUpdated(new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'}).format(new Date())+' WIB');}
async function loadOutlet(config:Connection,o:Outlet){setOutlet(o);setBook(cache.current.get(o.id)??emptyBook);selectEmployee('');const res=await readOrWrite(config,o.id,{action:'list'});apply(o.id,res);}
useEffect(()=>{let live=true;(async()=>{try{const cfg=await loadConnection();if(!live)return;if(!cfg||livePilot&&(cfg.endpoint!==defaultConnection.endpoint||cfg.token!==defaultConnection.token)){if(cfg&&livePilot)await storeConnection(null);if(live){setDemo(!livePilot);setTab(livePilot?'Setelan':'Beranda');}return;}setField(cfg);const options=await listOutlets(cfg);if(!live)return;setConnection(cfg);setOutlets(options);setDemo(false);setTab('Beranda');if(options[0])await loadOutlet(cfg,options[0]);}catch(e){if(live){setConnection(null);setTab('Setelan');setError('Masuk ulang untuk membuka database. '+msg(e));setDemo(false);}}finally{if(live)setInitializing(false);}})();return()=>{live=false}},[]);
async function operate(fn:()=>Promise<void>){if(lock.current)throw Error('Tunggu proses sebelumnya.');lock.current=true;setBusy(true);setError('');setNotice('');try{await fn()}catch(e){setError(msg(e));throw e;}finally{lock.current=false;setBusy(false)}}
function run(fn:()=>Promise<void>){void operate(fn).catch(()=>{});}
function connect(){run(async()=>{if(connection)throw Error('Keluar dari akun aktif terlebih dahulu.');const cfg=livePilot?defaultConnection:{endpoint:field.endpoint.trim().replace(/\/$/,''),token:field.token.trim()};await signIn(cfg,email,password);const options=await listOutlets(cfg);await storeConnection(cfg);cache.current.clear();setConnection(cfg);setSettingsPage(null);setOutlets(options);setBook(emptyBook);setDemo(false);setPassword('');setUpdated('');selectEmployee('');setTab('Beranda');if(options[0]){await loadOutlet(cfg,options[0]);}else{setOutlet(undefined);}setNotice('');});}
function logout(){run(async()=>{try{if(connection)await signOut(connection);}finally{await storeConnection(null);cache.current.clear();setConnection(null);setSettingsPage(null);setBook(emptyBook);setOutlets([]);setOutlet(undefined);setUpdated('');setDemo(false);setPassword('');setNotice('Koneksi dilepas.');if(livePilot)setTab('Setelan');}});}
function refresh(){if(connection&&outlet)run(async()=>{apply(outlet.id,await readOrWrite(connection,outlet.id,{action:'list'}));setNotice('Data diperbarui.');});}
// Refresh only after day rollover, preserving current tab and potential in-flight edit.
useEffect(()=>{if(!connection||!outlet||busy||attemptedDay.current===businessDay)return;attemptedDay.current=businessDay;run(async()=>{apply(outlet.id,await readOrWrite(connection,outlet.id,{action:'list'}));});},[businessDay,busy,connection?.endpoint,outlet?.id]);
function switchOutlet(o:Outlet){if(demo){setDemoOutletId(o.id);selectEmployee('');return;}if(connection&&o.id!==outlet?.id)run(async()=>{await loadOutlet(connection,o);});}
function addOutlet(){if(connection&&outletName.trim())run(async()=>{const options=await createOutlet(connection,outletName);setOutlets(options);const created=options.find(o=>o.name===outletName.trim());setOutletName('');if(created)await loadOutlet(connection,created);setNotice('Outlet ditambahkan.');});}
const ready=!!connection&&!!outlet&&cache.current.has(outlet.id), visible=demo?demoBooks[demoOutletId]:book, activeOutlet=demo?demoOutlets.find(o=>o.id===demoOutletId):outlet;
const profiles=visible.profiles??[],profile=profiles.find(p=>p.name===employee)??profiles[0];
const normalizedEmployee=(name:string)=>name.trim().toLowerCase().replace(/\s+/g,' ');
const savedRecord=profile?visible.payroll.find(row=>row.month===month&&normalizedEmployee(row.employee)===normalizedEmployee(profile.name)):undefined;
async function saveProfile(p:Profile,create:boolean){if(!ready||!connection||!outlet||demo)throw Error('Hubungkan Supabase dan pilih outlet.');await operate(async()=>{apply(outlet.id,await readOrWrite(connection,outlet.id,{action:'saveProfile',profile:p,create}));setNotice('Profil tersimpan.');});}
async function savePayroll(entry:PayrollEntry){if(!ready||!connection||!outlet||demo)throw Error('Hubungkan Supabase dan pilih outlet.');await operate(async()=>{apply(outlet.id,await readOrWrite(connection,outlet.id,{action:'savePayroll',payroll:toPayrollRecord(entry)}));setMonth(entry.month);setYear(Number(entry.month.slice(0,4)));setNotice('Slip gaji tersimpan.');});}
async function saveMonth(record:MonthRecord){if(!ready||!connection||!outlet||demo)throw Error('Hubungkan Supabase dan pilih outlet.');await operate(async()=>{apply(outlet.id,await readOrWrite(connection,outlet.id,{action:'saveMonth',month:record}));setNotice('Data laporan bulanan tersimpan.');});}
async function saveHistoricalSummary(summary:MonthlySummary,create:boolean){
 if(!activeOutlet)throw Error('Pilih outlet aktif.');
 if(demo){const id=activeOutlet.id;setDemoBooks(old=>({...old,[id]:{...old[id],summaries:[...(old[id].summaries??[]).filter(r=>r.month!==summary.month),summary]}}));return;}
 if(!ready||!connection||!outlet)throw Error('Hubungkan Supabase dan pilih outlet.');
 await operate(async()=>{apply(outlet.id,await readOrWrite(connection,outlet.id,{action:'saveSummary',summary,create}));setNotice('Ringkasan bulanan tersimpan.');});
}
async function saveTransaction(draft:LedgerDraft,targetId:string){
 if(draft.kind!=='expense')throw Error('Pemasukan dicatat otomatis oleh Jadiwangi POS.');
 const target=(demo?demoOutlets:outlets).find(o=>o.id===targetId);if(!target)throw Error('Pilih outlet yang terdaftar.');
 if(demo){setDemoBooks(old=>{const current=old[target.id]??emptyBook;return {...old,[target.id]:{...current,ledger:[{...draft,id:draft.client_id},...(current.ledger??[]).filter(r=>r.client_id!==draft.client_id)]}}});return;}
 if(!connection)throw Error('Hubungkan Supabase.');await operate(async()=>{const row=await saveLedger(connection,target.id,draft);if(target.id===outlet?.id){const current=cache.current.get(target.id)??book;apply(target.id,{...current,ledger:[row,...(current.ledger??[]).filter(r=>r.id!==row.id)]});}else{cache.current.delete(target.id);}setNotice('Transaksi berhasil tersimpan di '+target.name+'.');

 });
}
const loadManaged=useCallback(async(start:string,end:string)=>{
 if(demo)return (demoBooks[demoOutletId]?.ledger??[]).filter(r=>r.business_date>=start&&r.business_date<end).sort((a,b)=>b.business_date.localeCompare(a.business_date)||b.id.localeCompare(a.id));
 if(!connection||!outlet?.id)throw Error('Pilih outlet yang terhubung.');
 return listMonthlyLedger(connection,outlet.id,start,end);
},[demo,demoBooks,demoOutletId,connection,outlet?.id]);
async function reviseTransaction(original:LedgerEntry,change:LedgerChanges|null):Promise<LedgerEntry|null>{
 if(!activeOutlet)throw Error('Pilih outlet aktif.');
 const id=activeOutlet.id;
 if(demo){const replacement=change?{...original,...change}:null;setDemoBooks(old=>({...old,[id]:{...old[id],ledger:replaceLedgerRow(old[id]?.ledger??[],original.id,replacement)}}));return replacement;}
 if(!ready||!connection)throw Error('Hubungkan Supabase dan pilih outlet.');
 let result:LedgerEntry|null=null;
 await operate(async()=>{result=await reviseLedger(connection,id,original,change);const current=cache.current.get(id)??book;apply(id,{...current,ledger:replaceLedgerRow(current.ledger??[],original.id,result,jakartaDate())});});
 return result;
}
function changeTab(next:Tab){if(voiceBusy)return;if(tab==='Setelan'&&next==='Setelan'&&settingsPage){navigateSettings(settingsParent(settingsPage));return;}if(tab==='Laporan'&&next==='Laporan'&&reportPage){navigateReport(null);return;}if(next!==tab){setSettingsPage(null);setReportPage(null);reportListY.current=0;pendingReportScroll.current=null;}if(next!=='Gaji')setPayrollImport(null);if(livePilot&&!connection&&next!=='Setelan'){setTab('Setelan');return;}setOutletOpen(false);if(next!==tab)scrollRef.current?.scrollTo({y:0,animated:false});setTab(next);setNotice('');}
const outletPicker=(demo||connection&&outlets.length>0)?<View style={s.outletBar}><Text style={s.label}>Outlet aktif</Text><View style={s.outletControl}><FilterDropdown label="Outlet aktif" value={activeOutlet?.id} options={(demo?demoOutlets:outlets).map(o=>({value:o.id,label:o.name}))} expanded={outletOpen} onExpandedChange={setOutletOpen} disabled={busy||voiceBusy} placeholder="Pilih outlet" onChange={id=>{const next=(demo?demoOutlets:outlets).find(o=>o.id===id);if(next)switchOutlet(next);}}/></View></View>:undefined;
return <SafeAreaView style={[s.safe,desktop&&{flexDirection:'row'}]}><StatusBar barStyle="light-content"/>
<View style={[s.header,desktop&&s.rail]}><View style={[s.headerInner,desktop&&s.railInner]}>
<View style={s.brand}><Image source={require('./assets/app-brand.png')} style={s.logo} accessibilityLabel="Jadiwangi Laundry"/><View style={{flex:1,minWidth:0}}><Text style={s.brandName}>Jadiwangi App</Text><Text style={s.sub}>Operations Manager</Text></View></View>
<View accessibilityRole="tablist" style={[s.nav,desktop&&s.railNav]}>{tabs.map(item=><Pressable key={item} accessibilityRole="tab" accessibilityState={{selected:item===tab}} style={[s.tab,!desktop&&{flex:1},item===tab&&s.active]} onPress={()=>changeTab(item)}><Text style={[s.tabLabel,item===tab&&s.activeLabel]}>{item}</Text></Pressable>)}</View>
{desktop&&<View style={s.sideFoot}><Text style={s.muted}>JADIWANGI APP · {appMetadata.version}</Text><Text style={s.muted}>{demo?'Preview data contoh':'Owner-only pilot'}</Text></View>}</View></View>
{initializing?<View style={s.loading}><ActivityIndicator color="#BC9AFF"/><Text style={s.muted}>Membuka aplikasi…</Text></View>:<ScrollView ref={scrollRef} onScroll={e=>{scrollY.current=e.nativeEvent.contentOffset.y}} scrollEventThrottle={32} style={{flex:1,minWidth:0}} contentContainerStyle={[s.page,desktop&&{padding:28}]} keyboardShouldPersistTaps="handled"><View style={s.content}>
{demo&&<View style={s.banner}><Text style={[s.muted,{flex:1}]}>Mode demo: angka contoh, tidak terhubung database asli.</Text><Btn label="Setelan" action={()=>changeTab('Setelan')}/></View>}
{tab==='Gaji'&&outletPicker}
{busy&&!demo&&<Text accessibilityLiveRegion="polite" style={s.muted}>Memperbarui data… tampilan tetap tersedia.</Text>}{!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}{!!notice&&<Text accessibilityLiveRegion="polite" style={s.success}>{notice}</Text>}
{tab==='Beranda'&&<><Dashboard outletPicker={outletPicker} businessDay={businessDay} loadExpenses={loadManaged} posSummary={connection&&activeOutlet&&ready&&!demo?selection=><PosRealtimeSummary key={activeOutlet.id} connection={connection} outletId={activeOutlet.id} outletName={activeOutlet.name} businessDay={businessDay} selection={selection}/>:undefined} key={activeOutlet?.id??'new'} outlet={activeOutlet} outlets={demo?demoOutlets:outlets} rows={visible.ledger??[]} ready={ready&&!demo} connected={!!connection} busy={busy} demo={demo} updated={updated} onSave={d=>saveTransaction(d,activeOutlet?.id??'')} onVoiceSave={saveTransaction} onRefresh={refresh} onSettings={()=>changeTab('Setelan')} onTranscribe={connection&&!demo&&transcriptionEnabled?(bytes,mime)=>transcribeExpense(connection,bytes,mime):undefined} onVoiceBusy={setVoiceBusy}/></>}
{tab==='Gaji'&&<><Text accessibilityRole="header" style={s.screenTitle}>Gaji pegawai</Text><Text style={s.muted}>{activeOutlet?.name??'Pilih outlet terlebih dahulu'} · Perhitungan real-time</Text>{!demo&&!ready?<View style={s.card}><Text style={s.muted}>Hubungkan Supabase dan buat outlet sebelum mendaftarkan pegawai.</Text><Btn label="Buka Setelan" action={()=>changeTab('Setelan')}/></View>:<><Employees key={activeOutlet?.id??'none'} profiles={profiles} selected={profile} select={selectEmployee} save={saveProfile}/>{profile&&<PayrollScreen key={JSON.stringify([profile,month,activeOutlet?.id,savedRecord])} profile={profile} savedRecord={savedRecord} embedded month={month} onMonthChange={setMonth} onSave={ready&&!demo?savePayroll:undefined} productionImport={payrollImport&&payrollImport.outletId===activeOutlet?.id&&payrollImport.employee===profile.name&&payrollImport.month===month?payrollImport.worker:undefined} onConsumeProduction={()=>setPayrollImport(null)}/>}</>}</>}
 {tab==='Laporan'&&<GroupedReports page={reportPage} onPageChange={navigateReport} key={activeOutlet?.id??'none'} connection={connection??undefined} outlet={activeOutlet} year={year} onYearChange={setYear} book={visible} refreshKey={updated} saveMonth={ready&&!demo?saveMonth:undefined} demo={demo} onPullPayroll={ready&&!demo&&activeOutlet?(name,period,worker)=>{selectEmployee(name);setMonth(period);setPayrollImport({outletId:activeOutlet.id,employee:name,month:period,worker});changeTab('Gaji')}:undefined}/>}
{tab==='Setelan'&&<>
{!connection&&!demo?<View style={s.card}><Text accessibilityRole="header" style={s.screenTitle}>Masuk Owner</Text><>{livePilot?<Text style={s.success}>Database: Jadiwangi Operations</Text>:<><Text style={s.label}>URL proyek Supabase</Text><TextInput accessibilityLabel="URL Supabase" style={s.input} placeholder="https://project.supabase.co" placeholderTextColor={c.muted} autoCapitalize="none" keyboardType="url" editable={!busy} value={field.endpoint} onChangeText={endpoint=>setField(v=>({...v,endpoint}))}/><Text style={s.label}>Publishable / anon key</Text><TextInput accessibilityLabel="Publishable key" style={s.input} placeholder="sb_publishable_…" placeholderTextColor={c.muted} autoCapitalize="none" editable={!busy} value={field.token} onChangeText={token=>setField(v=>({...v,token}))}/></>}<Text style={s.label}>Email Owner</Text><TextInput accessibilityLabel="Email Owner" style={s.input} autoCapitalize="none" keyboardType="email-address" editable={!busy} value={email} onChangeText={setEmail}/><Text style={s.label}>Kata sandi Owner</Text><TextInput accessibilityLabel="Kata sandi Owner" secureTextEntry style={s.input} editable={!busy} value={password} onChangeText={setPassword}/><View style={s.actions}><Btn primary label={busy?'Menghubungkan…':'Masuk Supabase'} disabled={busy||!field.endpoint||!field.token||!email||!password} action={connect}/>{!livePilot&&<Btn label={demo?'Tutup demo':'Coba data demo'} disabled={busy} action={()=>{setDemo(!demo);setDemoBooks(makeDemoBooks());setDemoOutletId(demoOutlets[0].id);changeTab('Beranda')}}/>}</View><Text style={s.muted}>Project API sudah disiapkan. Gunakan akun Owner yang telah diberi akses; jangan gunakan service role key.</Text></></View>:!settingsPage?<><Text accessibilityRole="header" style={s.screenTitle}>Setelan</Text>
{settingPages.map(page=><SettingsMenuRow key={page.id} page={page} onPress={()=>navigateSettings(page.id)}/>)}
{connection&&<View style={s.accountFoot}><Text style={s.muted}>● Terhubung · Jadiwangi Operations</Text><View style={{alignSelf:"center"}}><Btn label="Keluar" disabled={busy} action={logout}/></View></View>}{demo&&!connection&&<Btn label="Tutup demo / Masuk Owner" action={()=>setDemo(false)}/>}
<View style={s.about}><Text selectable style={s.aboutText}>Jadiwangi App · v{appMetadata.version} (build {Platform.OS==='ios'?appMetadata.ios.buildNumber:appMetadata.android.versionCode})</Text></View></>:<>
<Pressable accessibilityRole="button" accessibilityLabel={'Kembali ke '+settingsTitle(settingsParent(settingsPage))} disabled={busy} onPress={()=>navigateSettings(settingsParent(settingsPage))} style={s.settingBack}><Text style={s.settingArrow}>‹</Text><Text style={s.settingIconText}>{settingsTitle(settingsParent(settingsPage))}</Text></Pressable>
<View style={s.settingPageHeader}><Text accessibilityRole="header" style={[s.screenTitle,{flex:1}]}>{settingsTitle(settingsPage)}</Text>{activeOutlet&&settingsPage!=='outlet'&&<Text style={s.muted}>{activeOutlet.name}</Text>}</View>
{settingsPage==='pos'&&posSettingPages.map(page=><SettingsMenuRow key={page.id} page={page} onPress={()=>navigateSettings(page.id)}/>)}
{(settingsPage==='pos-messages'||settingsPage==='pos-petty'||settingsPage==='pos-catalog'||settingsPage==='employee-accounts'||settingsPage==='transaction-audit')&&(connection&&activeOutlet&&ready&&!demo?<PosOwnerPanel key={activeOutlet.id+'|'+settingsPage} connection={connection} outlet={activeOutlet} detail={settingsPage==='pos-messages'?'messages':settingsPage==='pos-petty'?'petty':settingsPage==='pos-catalog'?'catalog':settingsPage==='employee-accounts'?'accounts':'audit'}/>:<View style={s.card}><Text style={s.muted}>Pilih outlet aktif yang terhubung.</Text></View>)}
{settingsPage==='outlet'&&<View style={s.card}><Text style={s.settingTitle}>Daftar outlet</Text>{(demo?demoOutlets:outlets).map(o=><View key={o.id} style={s.outletRow}><Text style={[s.label,{flex:1}]}>{o.name}</Text>{activeOutlet?.id===o.id&&<Text style={s.success}>Aktif</Text>}</View>)}{connection&&<><Text style={s.label}>Tambah outlet</Text><TextInput accessibilityLabel="Nama outlet" style={s.input} placeholder="Nama outlet" placeholderTextColor={c.muted} value={outletName} onChangeText={setOutletName} editable={!busy}/><View style={s.actions}><Btn primary label="Tambah outlet" disabled={busy||!outletName.trim()} action={addOutlet}/><Btn label="Muat ulang" disabled={busy||!outlet} action={refresh}/></View></>}</View>}
{settingsPage==='transactions'&&<>{activeOutlet&&(ready||demo)?<><ManageTransactions key={activeOutlet.id} outlet={activeOutlet} busy={busy} load={loadManaged} revise={reviseTransaction}/>{connection&&ready&&!demo&&<PosOwnerPanel key={'orders-'+activeOutlet.id} connection={connection} outlet={activeOutlet} page="transactions"/>}<ManageMonthlySummary key={activeOutlet.id} outlet={activeOutlet} book={visible} busy={busy} save={saveHistoricalSummary}/>{connection&&ready&&!demo&&<SettingsMenuRow page={auditSettingPage} onPress={()=>navigateSettings(auditSettingPage.id)}/>}</>:<View style={s.card}><Text style={s.muted}>Pilih outlet aktif terlebih dahulu.</Text></View>}</>}
{settingsPage==='employees'&&employeeSettingPages.map(page=><SettingsMenuRow key={page.id} page={page} onPress={()=>navigateSettings(page.id)}/>)}
{settingsPage==='employee-profile'&&<View style={s.card}>{ready?<Employees key={activeOutlet?.id??'none'} settings profiles={profiles} selected={profile} select={selectEmployee} save={saveProfile}/>:<Text style={s.muted}>Pilih outlet aktif yang terhubung.</Text>}</View>}
</>}
</>}
</View></ScrollView>}</SafeAreaView>}
const s=StyleSheet.create({settingIcon:{width:44,height:44,borderRadius:13,alignItems:'center',justifyContent:'center',backgroundColor:'#322137',borderWidth:1,borderColor:'#6A405C'},settingIconText:{color:'#F6ACD2',fontSize:13,fontWeight:'800'},settingArrow:{fontSize:25,color:'#F6ACD2'},settingBack:{flexDirection:'row',alignItems:'center',gap:8,minHeight:44,alignSelf:'flex-start',paddingHorizontal:5},settingPageHeader:{flexDirection:'row',alignItems:'center',gap:8,flexWrap:'wrap'},accountFoot:{marginTop:12,gap:8,alignItems:'center'},outletRow:{flexDirection:'row',alignItems:'center',gap:8,padding:12,backgroundColor:c.input,borderRadius:10},settingTrigger:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,minHeight:44},settingTitle:{color:c.text,fontSize:20,fontWeight:'800'},settingSubtitle:{color:c.muted,fontSize:12,lineHeight:18},about:{alignItems:"center",paddingVertical:8},aboutText:{color:c.muted,fontSize:11,textAlign:"center"},safe:{flex:1,backgroundColor:c.paper},header:{backgroundColor:'#111524',borderBottomWidth:1,borderBottomColor:c.border},rail:{width:242,borderRightWidth:1,borderRightColor:c.border},headerInner:{paddingHorizontal:14,paddingVertical:9,gap:8},railInner:{paddingTop:26,gap:30},brand:{flexDirection:'row',alignItems:'center',gap:10},logo:{width:42,height:42,borderRadius:10},brandName:{color:c.text,fontSize:17,fontWeight:'800'},sub:{color:c.muted,fontSize:12},nav:{flexDirection:'row',gap:5,padding:4,backgroundColor:'#090B13',borderRadius:14},railNav:{flexDirection:'column',gap:8},tab:{paddingHorizontal:4,minHeight:44,justifyContent:'center',alignItems:'center',borderRadius:10},active:{backgroundColor:'#39265B',borderColor:'#8761D4'},tabLabel:{fontWeight:'700',color:c.muted,fontSize:12,textAlign:"center",flexShrink:1},activeLabel:{color:'#DDCCFF'},sideFoot:{gap:5,paddingHorizontal:8},page:{padding:14,paddingBottom:44},content:{width:'100%',maxWidth:1150,alignSelf:'center',gap:12},loading:{flex:1,alignItems:'center',justifyContent:'center',gap:12},screenTitle:{fontSize:26,fontWeight:'800',color:c.text},label:{color:c.text,fontWeight:'600',fontSize:14},muted:{fontSize:13,color:c.muted,lineHeight:19},error:{color:c.danger,fontSize:14,lineHeight:20},success:{color:c.positive,fontSize:14,lineHeight:20},banner:{padding:10,backgroundColor:'#201938',borderWidth:1,borderColor:'#48366A',borderRadius:12,flexDirection:'row',gap:10,alignItems:'center'},outletBar:{flexDirection:"row",alignItems:"center",gap:10,padding:10,borderRadius:14,backgroundColor:c.surface,borderWidth:1,borderColor:c.border},outletControl:{flex:1,minWidth:0},pick:{borderWidth:1,borderColor:c.border,padding:10,borderRadius:9,minHeight:44,justifyContent:'center'},actions:{flexDirection:'row',flexWrap:'wrap',gap:8},button:{borderRadius:10,borderWidth:1,borderColor:'#65518C',minHeight:44,paddingHorizontal:13,justifyContent:'center',alignSelf:'flex-start',backgroundColor:'#251C3A'},buttonText:{color:'#DDCCFF',fontSize:14,fontWeight:'700'},primary:{backgroundColor:'#BC9AFF',borderColor:'#BC9AFF'},disabled:{opacity:.45},card:{backgroundColor:c.surface,borderWidth:1,borderColor:c.border,borderRadius:18,padding:18,gap:12,maxWidth:700,width:'100%',alignSelf:'center'},input:{minHeight:45,color:c.text,backgroundColor:c.input,borderWidth:1,borderColor:c.border,borderRadius:10,padding:11,fontSize:16}});
