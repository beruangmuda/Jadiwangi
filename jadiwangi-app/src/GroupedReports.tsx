import {parseLocalizedNumber} from './numberInput';
import {LocalizedNumberInput} from './LocalizedNumberInput';
import React,{useCallback,useEffect,useState,useRef} from 'react';
import {ActivityIndicator,AppState,BackHandler,Platform,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {jakartaMonth,summarizeYear,type Book,type MonthRecord} from './data';
import type {Outlet,LedgerEntry} from './finance';
import {ExpensePeriodReport} from './ExpensePeriodReport';
import type {ExpensePeriod,ExpenseNotes,PatternMonths} from './expensePeriod';
import {EmployeeSalaryTrend} from './EmployeeSalaryTrend';
import {BusinessOverview} from './BusinessOverview';
import {moveMonth,shiftReportDate,formatReportDate} from './expenseReport';
import {jakartaDate} from './finance';
import {ReportCalendar,ReportDateField} from './ReportCalendar';
import {posOwnerReport,watchPosOwnerToday,readOrWrite,listMonthlyLedger,type Connection} from './supabase';
import {annualRecorded,yoyPercent,type PosReport} from './liveReports';
import {PosPeriodReport} from './PosPeriodReport';
import {ProductPeriodReport} from './ProductPeriodReport';
import {CustomerPeriodReport} from './CustomerPeriodReport';
import type {CustomerPeriod,CustomerNotesPage} from './customerPeriod';
import type {ProductPeriod} from './productPeriod';
import {ClosingReport} from './ClosingReport';
import type {ClosingPage} from './closingPeriod';
import {ArchiveSummaryReport} from './ArchiveSummaryReport';
import {HistoricalCustomerReport} from './HistoricalCustomerReport';
import {detailColors as d,detailSurface} from './detailTheme';
import {resolvePosPeriod,type FinancePaymentFilter,type PeriodSelection,type PosPeriod} from './posPeriod';
import {ReportCache} from './reportCache';
import type {ArchiveSummary} from './archiveSummary';
import type {HistoricalCustomerSummary} from './historicalCustomers';
import {ProductionPayrollPull} from './ProductionPayrollPull';
import {FilterDropdown} from './FilterDropdown';
import type {ProductionWorker} from './supabase';
import {reportGroups as groups,type ReportGroup as Group} from './reportGroups';
const pink='#F6ACD2';
const rupiah=(n:number|null|undefined)=>n==null?'—':rp(n);
const fmt=(m:string)=>new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T00:00:00Z'));
const qty=(n:number)=>new Intl.NumberFormat('id-ID',{maximumFractionDigits:3}).format(n);
const date=(s:string)=>s.slice(0,10).split('-').reverse().join('/');
function Row({label,value,tone}:{label:string;value:string;tone?:string}){return <View style={s.row}><Text style={[s.muted,{flex:1}]}>{label}</Text><Text style={[s.value,{color:tone??c.text,textAlign:'right'}]}>{value}</Text></View>}
function Btn({label,onPress,disabled=false}:{label:string;onPress:()=>void;disabled?:boolean}){return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button,disabled&&{opacity:.45}]}><Text style={s.btnText}>{label}</Text></Pressable>}
function YoY({current,previous,money=false}:{current:number;previous:number|null;money?:boolean}){
 const pct=yoyPercent(current,previous),base=previous===null?'Tidak ada data pembanding':money?rp(previous):qty(previous)+' order';
 return <View style={[s.row,{marginTop:2}]}><Text style={[s.hint,{color:d.muted}]}>YoY: {base}</Text>{pct!==null?<Text style={[s.hint,{color:pct>0?c.positive:pct<0?d.danger:d.muted,fontWeight:'800'}]}>{pct>0?'+':''}{new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format(pct)}%</Text>:previous===0?<Text style={[s.hint,{color:d.muted}]}>—</Text>:null}</View>
}
function MonthSelector({month,onChange}:{month:string;onChange:(month:string)=>void}){
 const now=jakartaMonth();
 return <View style={[s.row,{backgroundColor:c.input,borderRadius:11,padding:6}]}><Btn label="‹" onPress={()=>onChange(moveMonth(month,-1))}/><Text style={[s.value,{flex:1,textAlign:'center'}]}>{fmt(month)}</Text><Btn label="›" disabled={month>=now} onPress={()=>onChange(moveMonth(month,1))}/></View>
}
type Props={page:Group|null;onPageChange:(page:Group|null)=>void;connection?:Connection;outlet?:Outlet;year:number;onYearChange:(n:number)=>void;book:Book;refreshKey:string;saveMonth?:(r:MonthRecord)=>Promise<void>;demo:boolean;onPullPayroll?:(employee:string,month:string,worker:ProductionWorker)=>void};
type Bundle={scope:string;pos:PosReport;book:Book;rows:LedgerEntry[]};
export function GroupedReports({page:open,onPageChange,connection,outlet,year,onYearChange,book,refreshKey,saveMonth,demo,onPullPayroll}:Props){
 const [workMode,setWorkMode]=useState<'month'|'range'>('month'),[workRange,setWorkRange]=useState({start:jakartaMonth()+'-01',end:jakartaDate()}),[draftStart,setDraftStart]=useState(jakartaMonth()+'-01'),[draftEnd,setDraftEnd]=useState(jakartaDate()),[workCalendar,setWorkCalendar]=useState<'start'|'end'|null>(null);
 const [employee,setEmployee]=useState(''),[employeeOpen,setEmployeeOpen]=useState(false);
 const [financeSelection,setFinanceSelection]=useState<PeriodSelection>({mode:'today'}),[transactionSelection,setTransactionSelection]=useState<PeriodSelection>({mode:'today'}),[productSelection,setProductSelection]=useState<PeriodSelection>({mode:'month'}),[customerSelection,setCustomerSelection]=useState<PeriodSelection>({mode:'month'}),[closingSelection,setClosingSelection]=useState<PeriodSelection>({mode:'today'}),[expenseSelection,setExpenseSelection]=useState<PeriodSelection>({mode:'month'}),[expenseMonths,setExpenseMonths]=useState<PatternMonths>(3);
 const todayMonth=jakartaMonth(),currentYear=Number(todayMonth.slice(0,4)),[chosenMonth,setChosenMonth]=useState(todayMonth),[result,setResult]=useState<Bundle|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[online,setOnline]=useState(false),[retry,setRetry]=useState(0);
 const month=chosenMonth.startsWith(String(year)+'-')?chosenMonth:year===currentYear?todayMonth:year+'-12';
 const scope=JSON.stringify([connection?.endpoint,connection?.token,outlet?.id,year,month]);
 const bundleCache=useRef(new ReportCache<Bundle>(8));
 const posCache=useRef(new ReportCache<PosPeriod>(16)),archiveCache=useRef(new ReportCache<ArchiveSummary>(8)),historyCache=useRef(new ReportCache<HistoricalCustomerSummary>(8));
 const [financePayment,setFinancePayment]=useState<FinancePaymentFilter>('all');
 const closingCache=useRef(new ReportCache<ClosingPage>(8)),expenseCache=useRef(new ReportCache<ExpensePeriod>(8)),expenseNotesCache=useRef(new ReportCache<ExpenseNotes>(12));
 const productCache=useRef(new ReportCache<ProductPeriod>(8)),customerCache=useRef(new ReportCache<CustomerPeriod>(8)),customerNotesCache=useRef(new ReportCache<CustomerNotesPage>(12));
 const activeGroup=groups.find(g=>g.id===open);
 const needsBundle=!open||['salary','cogs'].includes(open);
 useEffect(()=>{if(!open||Platform.OS!=='android')return;const sub=BackHandler.addEventListener('hardwareBackPress',()=>{onPageChange(null);return true});return()=>sub.remove()},[open,onPageChange]);
 function chooseWorkMode(mode:'month'|'range'){if(mode===workMode)return;setWorkMode(mode);setWorkCalendar(null);if(mode==='range'){const start=month+'-01',last=shiftReportDate(moveMonth(month,1)+'-01',-1),end=last<jakartaDate()?last:jakartaDate();setDraftStart(start);setDraftEnd(end);setWorkRange({start,end});}}
 function pickWorkDate(date:string){if(workCalendar==='start'){setDraftStart(date);if(date>draftEnd)setDraftEnd(date)}else setDraftEnd(date);setWorkCalendar(null)}
 const valid=result?.scope===scope?result:bundleCache.current.get(scope)??null,pos=valid?.pos,actualBook=valid?.book??book;
 const profiles=book.profiles??[],selected=profiles.find(p=>p.name===employee)??profiles[0];
 const rows=valid?.rows??(demo?book.ledger??[]:[]);
 const monthlyRows=summarizeYear(actualBook,year);
 const annual=valid?annualRecorded(year,monthlyRows,actualBook,rows,todayMonth,pos!):null;
 const monthRow=monthlyRows.find(x=>x.month===month)??{month,employeeNet:null,payrollNet:null,revenue:null,payrollComplete:false};
 const liveMonth=pos?.monthly.find(p=>p.month===month);
 const cogsRow={...monthRow,revenue:pos?.firstOrderDate&&month>=pos.firstOrderDate.slice(0,7)?liveMonth?.turnover??0:monthRow.revenue};
 const [rent,setRent]=useState(''),[saving,setSaving]=useState(false),[saveNotice,setSaveNotice]=useState(''),[rentOpen,setRentOpen]=useState(false),[rentNotice,setRentNotice]=useState('');
 // Annual target follows report end year; the original monthly record is preserved when edited.
 const rentYear=Number(resolvePosPeriod(jakartaDate(),financeSelection).end.slice(0,4));
 const rentMonth=rentYear===currentYear?todayMonth:rentYear+'-12';
 const savedRent=[...(book.summaries??[]).map(x=>({month:x.month,rent:x.annualRent,priority:0})),...book.months.map(x=>({month:x.month,rent:x.annualRent,priority:1}))].filter(x=>x.month<=rentMonth&&x.rent!=null).sort((a,b)=>b.month.localeCompare(a.month)||b.priority-a.priority)[0]?.rent??null;

 useEffect(()=>{setSaveNotice('')},[month,outlet?.id]);
 useEffect(()=>{setRent(savedRent==null?'':String(savedRent));setRentNotice('');setRentOpen(false)},[rentMonth,outlet?.id,savedRent]);
 useEffect(()=>{if(open!=='finance')setRentOpen(false)},[open]);
 useEffect(()=>{
  if(!connection||!outlet||demo||!needsBundle){setOnline(false);setLoading(false);return}
  let live=true,busy=false,pending=false;setError('');
  async function load(){if(!live)return;if(busy){pending=true;return}busy=true;setLoading(true);
   try{const [p,b,r]=await Promise.all([posOwnerReport(connection!,outlet!.id,year,month,0),readOrWrite(connection!,outlet!.id,{action:'list'}),listMonthlyLedger(connection!,outlet!.id,year+'-01-01',(year+1)+'-01-01')]);if(live){const value={scope,pos:p,book:b,rows:r};bundleCache.current.set(scope,value);setResult(value);setError('')}}
   catch(e){if(live)setError(e instanceof Error?e.message:'Laporan gagal dimuat.')}
   finally{busy=false;if(live)setLoading(false);if(pending&&live){pending=false;void load()}}
  }
  void load();let unsubscribe=()=>{};
  try{unsubscribe=watchPosOwnerToday(connection,outlet.id,()=>void load(),v=>{if(live)setOnline(v)})}catch{setOnline(false)}
  // Realtime pulse covers POS and manual records. Polling catches reconnections and midnight WIB.
  const timer=setInterval(()=>void load(),30000),app=AppState.addEventListener('change',st=>{if(st==='active')void load()});
  return()=>{live=false;clearInterval(timer);app.remove();unsubscribe()};
 },[connection?.endpoint,connection?.token,outlet?.id,year,month,refreshKey,retry,demo,needsBundle]);
 const nextMonth=(m:string)=>{setChosenMonth(m);const y=Number(m.slice(0,4));if(y!==year)onYearChange(y)};
 const loadYearLedger=useCallback(async(_id:string,start:string,end:string)=>rows.filter(r=>r.business_date>=start&&r.business_date<end),[rows]);
 const hasData=!!valid;
 async function changeMonthly(complete:boolean,newRent?:number|null){
  if(!saveMonth||saving)return;setSaving(true);setSaveNotice('');
  try{const old=actualBook.months.find(x=>x.month===month);await saveMonth({...old,month,revenue:old?.revenue??null,payrollComplete:complete,annualRent:newRent===undefined?old?.annualRent??null:newRent});setSaveNotice('Tersimpan.');setRetry(x=>x+1)}
  catch(e){setSaveNotice(e instanceof Error?e.message:'Belum tersimpan.')}
  finally{setSaving(false)}
 }
 async function saveRent(){
  if(!saveMonth||saving)return;const amount=parseLocalizedNumber(rent);if(!Number.isSafeInteger(amount)||amount<0)return;
  setSaving(true);setRentNotice('');
  try{const old=book.months.find(x=>x.month===rentMonth);await saveMonth({...old,month:rentMonth,revenue:old?.revenue??null,payrollComplete:old?.payrollComplete??false,annualRent:amount});setRentNotice('Tersimpan.');setRentOpen(false);setRetry(x=>x+1)}
  catch(e){setRentNotice(e instanceof Error?e.message:'Target sewa belum tersimpan.')}
  finally{setSaving(false)}
 }
 function amountBox(label:string,value:number|null,color?:string,full=false){return <View style={[s.metric,full&&{flexGrow:0,flexBasis:'auto',minHeight:70}]}><Text style={s.hint}>{label}</Text><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.65} style={[s.big,{color:color??c.text}]}>{rupiah(value)}</Text></View>}
 function period(){return <MonthSelector month={month} onChange={nextMonth}/>}
 function archive(kind:'customers'|'products'|'transactions'){
  if(!connection||!outlet||demo)return null;
  const range=kind==='transactions'?resolvePosPeriod(jakartaDate(),transactionSelection):{start:month+'-01',end:shiftReportDate(moveMonth(month,1)+'-01',-1)};
  return <ArchiveSummaryReport connection={connection} outletId={outlet.id} kind={kind} cache={archiveCache.current} start={range.start} end={range.end>jakartaDate()?jakartaDate():range.end} refreshKey={refreshKey}/>;
 }
 function noPos(message:string){return <Text style={s.muted}>{message}</Text>}
 function compareLabel(){return <Text style={s.hint}>YoY: {pos?date(pos.priorStart)+' – '+date(pos.priorEnd):'—'}</Text>}

 return <View style={{gap:10}}>
 {!activeGroup?<><View style={s.row}><Text accessibilityRole="header" style={s.title}>Laporan</Text><Text style={s.muted}>{outlet?.name??'Pilih outlet di Beranda'}</Text></View>
 <View style={s.annual}><View style={s.row}><View style={{flex:1,gap:3}}><Text style={s.eyebrow}>RINGKASAN TAHUNAN · {online&&valid&&!error?'LIVE':valid?'SINKRON':'MEMUAT'}</Text><Text style={s.year}>{year}</Text></View><View style={{alignItems:'flex-end',gap:6}}><View style={s.badge}><Text accessibilityLabel={annual?annual.complete+' dari 12 bulan lengkap':'Bulan belum dimuat'} style={s.badgeText}>{annual?annual.complete+'/12':'—/12'}</Text></View><View style={{flexDirection:'row',gap:5}}><Btn label="‹" disabled={year<=1900} onPress={()=>onYearChange(year-1)}/><Btn label="›" disabled={year>=currentYear} onPress={()=>onYearChange(year+1)}/></View></View></View>
 <View style={s.grid}>{amountBox('Omzet',annual?.turnover??null)}{amountBox('Pengeluaran total',annual?.expenses??null)}</View>
 {amountBox('Pendapatan bersih tercatat',annual?.net??null,undefined,true)}
 <View style={s.rent}><Text style={s.hint}>Pendapatan setelah target sewa ruko</Text><Text style={[s.rentValue,{color:annual?.afterRent==null?c.muted:annual.afterRent>0?c.positive:c.danger}]}>{rupiah(annual?.afterRent)}</Text></View>
 {annual&&annual.overlap>0&&<Text style={{fontSize:11,color:c.danger}}>⚠ {annual.overlap} bulan histori tumpang tindih; perlu rekonsiliasi.</Text>}
 {loading&&!valid&&<ActivityIndicator color={pink}/>}
 {!!error&&<Pressable accessibilityRole="button" onPress={()=>setRetry(v=>v+1)}><Text accessibilityLabel={error} style={{color:c.danger,fontSize:12}}>{valid?'Data terakhir · ':'Laporan belum dimuat · '}Muat ulang</Text></Pressable>}</View>
 {groups.map(g=><Pressable key={g.id} accessibilityRole="button" accessibilityLabel={g.name} style={[s.group,s.groupHead]} onPress={()=>onPageChange(g.id)}><View style={s.icon}><Text style={{color:pink,fontWeight:'800',fontSize:12}}>{g.icon}</Text></View><Text style={[s.groupTitle,{flex:1}]}>{g.name}</Text><Text style={s.chevron}>›</Text></Pressable>)}
 </>:<><View style={s.detailHeader}>
 <Pressable accessibilityRole="button" accessibilityLabel="Kembali ke Laporan" onPress={()=>onPageChange(null)} style={s.back}><Text style={s.backArrow}>‹</Text><Text style={s.backText}>Laporan</Text></Pressable>
 <View style={s.row}><Text accessibilityRole="header" style={[s.title,{flex:1}]}>{activeGroup.id==='expenses'?'Laporan Pengeluaran':activeGroup.name}</Text><Text style={s.muted}>{outlet?.name??''}</Text></View>
 </View>
 {[activeGroup].map(g=><View key={g.id} style={s.reportPage}>
 {g.id==='expenses'&&<ExpensePeriodReport key={outlet?.id??'none'} connection={connection} outlet={outlet} demo={demo} demoRows={(book.ledger??[]).map(r=>({...r,outlet_id:outlet?.id??''}))} selection={expenseSelection} onSelection={setExpenseSelection} months={expenseMonths} onMonths={setExpenseMonths} cache={expenseCache.current} notesCache={expenseNotesCache.current} refreshKey={refreshKey}/>}

 {g.id==='salary'&&<>
 <Text style={s.value}>Periode produktivitas</Text><View style={{flexDirection:'row',gap:6}}>{([{mode:'month',label:'Bulanan'},{mode:'range',label:'Rentang Tanggal'}] as const).map(opt=><Pressable key={opt.mode} accessibilityRole="button" accessibilityState={{selected:workMode===opt.mode}} onPress={()=>chooseWorkMode(opt.mode)} style={[s.button,{flex:1,minHeight:42},workMode===opt.mode&&{backgroundColor:pink,borderColor:pink}]}><Text style={[s.btnText,workMode===opt.mode&&{color:'#18111C'}]}>{opt.label}</Text></Pressable>)}</View>
 {workMode==='month'?period():<View style={s.block}><ReportDateField target="start" date={draftStart} onPress={()=>setWorkCalendar('start')}/><ReportDateField target="end" date={draftEnd} onPress={()=>setWorkCalendar('end')}/><Btn label="Terapkan periode" disabled={draftStart>draftEnd||draftEnd>jakartaDate()} onPress={()=>setWorkRange({start:draftStart,end:draftEnd})}/><Text style={s.hint}>{formatReportDate(workRange.start)} – {formatReportDate(workRange.end)} · WIB</Text><ReportCalendar visible={workCalendar!==null} target={workCalendar??'start'} start={draftStart} end={draftEnd} today={jakartaDate()} onSelect={pickWorkDate} onClose={()=>setWorkCalendar(null)}/></View>}
 {connection&&outlet&&!demo&&<><FilterDropdown label="Pilih pegawai" value={selected?.name} options={profiles.map(p=>({value:p.name,label:p.name}))} expanded={employeeOpen} onExpandedChange={setEmployeeOpen} onChange={setEmployee} placeholder="Pilih pegawai"/><ProductionPayrollPull key={workMode+'|'+(workMode==='range'?workRange.start+'|'+workRange.end:month)+'|'+(selected?.name??'')} connection={connection} outletId={outlet.id} month={month} range={workMode==='range'?workRange:undefined} employee={selected?.name} onApply={workMode==='month'&&selected&&onPullPayroll?w=>onPullPayroll(selected.name,month,w):undefined}/></>}
 <EmployeeSalaryTrend book={actualBook} year={year}/>{workMode==='range'&&<><Text style={s.hint}>Bulan gaji</Text>{period()}</>}<Row label="Gaji bersih bulan ini" value={rupiah(monthRow.payrollNet)}/>{saveMonth&&<Btn label={monthRow.payrollComplete?'Batalkan tanda gaji lengkap':'Tandai gaji bulan ini lengkap'} disabled={saving} onPress={()=>void changeMonthly(!monthRow.payrollComplete)}/>}</>}

 {g.id==='cogs'&&<>{period()}{hasData||demo?<BusinessOverview cogsOnly row={cogsRow} book={actualBook} outletId={outlet?.id} demo={demo} refreshKey={refreshKey+(pos?.checkedAt??'')} load={loadYearLedger}/>:noPos('Menunggu data pengeluaran dan gaji.')}</>}
 {g.id==='finance'&&<><PosPeriodReport kind="finance" cache={posCache.current} paymentOverride={financePayment} onPaymentChange={setFinancePayment} selection={financeSelection} onSelection={setFinanceSelection} connection={connection} outlet={outlet} demo={demo} refreshKey={refreshKey}/>
 {saveMonth&&<View style={s.targetCard}><Pressable accessibilityRole="button" accessibilityLabel="Target Sewa Ruko" accessibilityState={{expanded:rentOpen}} onPress={()=>setRentOpen(v=>!v)} style={s.targetHead}><View style={{flex:1,minWidth:0,gap:4}}><Text style={s.groupTitle}>Target Sewa Ruko</Text><Text style={s.hint}>Tahunan · {rentYear}</Text></View><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.65} style={{color:pink,fontSize:17,fontWeight:'800',flexShrink:1}}>{rupiah(savedRent)}</Text><Text style={{color:pink,fontSize:18,fontWeight:'800'}}>{rentOpen?'⌃':'⌄'}</Text></Pressable>
 {rentOpen&&<View style={[detailSurface,{padding:12,gap:9}]}><Text style={{color:d.muted,fontSize:12}}>Target sewa tahunan (Rp)</Text><LocalizedNumberInput accessibilityLabel="Target sewa ruko per tahun" value={rent} onChangeText={setRent} editable={!saving} style={[s.input,{color:d.text,borderColor:d.border,backgroundColor:d.fill}]}/><Btn label={saving?'Menyimpan…':'Simpan target sewa'} disabled={saving||!rent.trim()||!Number.isSafeInteger(parseLocalizedNumber(rent))} onPress={()=>void saveRent()}/></View>}
 {!!rentNotice&&<Text style={[s.hint,{paddingHorizontal:12,paddingBottom:8}]}>{rentNotice}</Text>}</View>}</>}
 {g.id==='transactions'&&<><PosPeriodReport kind="transactions" cache={posCache.current} selection={transactionSelection} onSelection={setTransactionSelection} connection={connection} outlet={outlet} demo={demo} refreshKey={refreshKey} archive={archive('transactions')}/></>}
 {g.id==='products'&&<ProductPeriodReport cache={productCache.current} connection={connection} outlet={outlet} demo={demo} refreshKey={refreshKey} selection={productSelection} onSelection={setProductSelection}/>}
 {g.id==='customers'&&<CustomerPeriodReport cache={customerCache.current} noteCache={customerNotesCache.current} connection={connection} outlet={outlet} demo={demo} refreshKey={refreshKey} selection={customerSelection} onSelection={setCustomerSelection}/>}
 {g.id==='closing'&&<ClosingReport key={outlet?.id??'none'} connection={connection} outlet={outlet} demo={demo} refreshKey={refreshKey+(pos?.checkedAt??'')} selection={closingSelection} onSelection={setClosingSelection} cache={closingCache.current}/>}
 {!!saveNotice&&g.id==='salary'&&<Text style={s.hint}>{saveNotice}</Text>}
 </View>)}
 </>}
 </View>;
}
const s=StyleSheet.create({targetCard:{borderWidth:1,borderColor:c.border,borderRadius:12,backgroundColor:c.input,overflow:'hidden'},targetHead:{flexDirection:'row',alignItems:'center',gap:8,minHeight:64,padding:12},detailHeader:{gap:9},back:{flexDirection:'row',alignItems:'center',alignSelf:'flex-start',gap:7,minHeight:44,paddingHorizontal:4},backText:{fontSize:14,color:pink,fontWeight:'800'},backArrow:{color:pink,fontSize:28,lineHeight:30,fontWeight:'700'},chevron:{fontSize:26,color:pink,fontWeight:'700'},reportPage:{gap:12},title:{color:c.text,fontWeight:'900',fontSize:26},muted:{color:c.muted,fontSize:12,lineHeight:18},hint:{color:c.muted,fontSize:11,lineHeight:16},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},annual:{backgroundColor:'#251D32',borderColor:'#8D507B',borderWidth:1.5,borderRadius:20,padding:14,gap:10},eyebrow:{color:pink,fontSize:10,fontWeight:'800',letterSpacing:.45},year:{fontSize:30,fontWeight:'900',color:c.text},badge:{borderRadius:20,borderWidth:1,borderColor:'#A86797',paddingHorizontal:9,paddingVertical:4,backgroundColor:'#36263C'},badgeText:{color:pink,fontWeight:'900',fontSize:12},grid:{flexDirection:'row',gap:8},metric:{flexGrow:1,flexBasis:0,backgroundColor:c.surface,borderRadius:12,borderWidth:1,borderColor:c.border,padding:12,gap:5,minWidth:0},big:{fontSize:20,fontWeight:'900',fontVariant:['tabular-nums']},rent:{backgroundColor:'#36263C',borderColor:'#A86797',borderWidth:1,borderRadius:12,padding:12,gap:4},rentValue:{fontSize:25,fontWeight:'900'},group:{borderWidth:1,borderColor:c.border,borderRadius:14,backgroundColor:c.surface,overflow:'hidden'},groupHead:{flexDirection:'row',alignItems:'center',gap:11,padding:11,minHeight:58},groupTitle:{color:c.text,fontWeight:'800',fontSize:15},icon:{width:34,height:34,borderRadius:10,backgroundColor:'#251C3A',alignItems:'center',justifyContent:'center'},expanded:{borderTopWidth:1,borderColor:c.border,padding:12,gap:10},value:{fontSize:13,color:c.text,fontWeight:'800'},button:{paddingVertical:8,paddingHorizontal:12,minHeight:36,justifyContent:'center',alignItems:'center',backgroundColor:'#251C3A',borderWidth:1,borderColor:'#65518C',borderRadius:9},btnText:{fontSize:12,color:'#DDCCFF',fontWeight:'800'},block:{borderWidth:1,borderColor:c.border,borderRadius:11,padding:10,gap:6,backgroundColor:c.input},sep:{height:1,backgroundColor:c.border},input:{padding:10,borderWidth:1,borderColor:c.border,borderRadius:9,color:c.text,backgroundColor:c.input,fontSize:14}});
