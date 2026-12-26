import React,{useEffect,useState} from 'react';
import {ActivityIndicator,AppState,Pressable,StyleSheet,Text,View,useWindowDimensions} from 'react-native';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {ReportCalendar,ReportDateField} from './ReportCalendar';
import {FilterDropdown} from './FilterDropdown';
import {QrisPaymentEvidence} from './QrisPaymentEvidence';
import {PettyCashPeriod} from './PettyCashPeriod';
import {detailColors as d,detailSurface} from './detailTheme';
import {jakartaDate,type Outlet} from './finance';
import {posOwnerPeriod,watchPosOwnerToday,type Connection} from './supabase';
import {resolvePosPeriod,POS_PERIOD_OPTIONS,POS_PAYMENT_OPTIONS,POS_REPORT_FILTER_FLEX,posReportFilters,type PosReportKind,type PaymentFilter,type PeriodSelection,type PeriodMode,type PosPeriod} from './posPeriod';
const accent='#F6ACD2';
const qty=(n:number)=>new Intl.NumberFormat('id-ID',{maximumFractionDigits:3}).format(n);
const wib=(s:string)=>new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Jakarta'}).format(new Date(s));
function Button({label,onPress,disabled=false}:{label:string;onPress:()=>void;disabled?:boolean}){return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button,disabled&&{opacity:.4}]}><Text style={s.btn}>{label}</Text></Pressable>}
function Row({label,value,detail=false}:{label:string;value:string;detail?:boolean}){return <View style={s.row}><Text style={[s.muted,detail&&s.detailMuted,{flex:1}]}>{label}</Text><Text style={[s.value,detail&&s.detailValue,{textAlign:'right',flexShrink:1}]}>{value}</Text></View>}
function Metric({label,value,highlight=false,full=false}:{label:string;value:string;highlight?:boolean;full?:boolean}){return <View style={[s.metric,highlight&&s.highlight,full&&{flexGrow:0,flexBasis:"auto"}]}><Text style={s.muted}>{label}</Text><Text style={[s.big,highlight&&{color:accent}]}>{value}</Text></View>}
type Props={kind:PosReportKind;selection:PeriodSelection;onSelection:(p:PeriodSelection)=>void;connection?:Connection;outlet?:Outlet;demo:boolean;refreshKey:string};
export function PosPeriodReport({kind,selection,onSelection,connection,outlet,demo,refreshKey}:Props){
 const [today,setToday]=useState(jakartaDate),period=resolvePosPeriod(today,selection),[expanded,setExpanded]=useState(false),[calendar,setCalendar]=useState<'start'|'end'|null>(null),[start,setStart]=useState(period.start),[end,setEnd]=useState(period.end),[offset,setOffset]=useState(0),[detail,setDetail]=useState<string|null>(null),[notesOpen,setNotesOpen]=useState(false),[retry,setRetry]=useState(0),[error,setError]=useState(''),[loading,setLoading]=useState(false),[result,setResult]=useState<{scope:string;data:PosPeriod}|null>(null);
 const [payment,setPayment]=useState<PaymentFilter>('all'),[paymentExpanded,setPaymentExpanded]=useState(false);
 const filters=posReportFilters(kind),isFinance=filters.payment,paymentsOnly=!filters.period;
 const method=isFinance?payment:'all';
 const {width,fontScale}=useWindowDimensions();
 const scope=JSON.stringify([outlet?.id,period.start,period.end,offset,method]),data=result?.scope===scope?result.data:null;
 useEffect(()=>{setStart(period.start);setEnd(period.end);setOffset(0);setDetail(null);setNotesOpen(false)},[period.start,period.end,outlet?.id]);
 function choose(mode:PeriodMode){setOffset(0);setDetail(null);if(mode==='range'){const from=selection.start??period.start,to=selection.end??period.end;setStart(from);setEnd(to);onSelection({mode,start:from,end:to});setCalendar('start')}else{setCalendar(null);onSelection({...selection,mode})}}
 function pick(iso:string){if(calendar==='start'){setStart(iso);if(iso>end)setEnd(iso)}else setEnd(iso);setCalendar(null)}
 function apply(){if(start>end||end>today)return;setOffset(0);setDetail(null);onSelection({mode:'range',start,end})}
 useEffect(()=>{
  if(!connection||!outlet||demo)return;
  let live=true,busy=false,pending=false;setError('');
  async function load(){if(!live)return;setToday(jakartaDate());if(busy){pending=true;return}busy=true;setLoading(true);try{const data=await posOwnerPeriod(connection!,outlet!.id,period.start,period.end,offset,method,paymentsOnly);if(live){setResult({scope,data});setError('')}}catch(e){if(live)setError(e instanceof Error?e.message:'Laporan gagal dimuat.')}finally{busy=false;if(live)setLoading(false);if(pending&&live){pending=false;void load()}}}
  void load();let unsub=()=>{};try{unsub=watchPosOwnerToday(connection,outlet.id,()=>void load(),()=>{})}catch{};const timer=setInterval(()=>void load(),30000),app=AppState.addEventListener('change',st=>{if(st==='active')void load()});return()=>{live=false;unsub();clearInterval(timer);app.remove()};
 },[connection?.endpoint,connection?.token,outlet?.id,period.start,period.end,offset,method,paymentsOnly,retry,refreshKey,demo]);
 const f=data?.financial,n=data?.counts;
 const stacked=width<350||fontScale>1.25;
 // Finance includes notes created OR paid in the selected period, without duplicates.
 const list=isFinance?(data?.financeTransactions??data?.transactions??[]):(data?.transactions??[]);
 const totalNotes=isFinance?(data?.financeTransactionCount??n?.orders??0):(n?.orders??0);
 const hasFinanceUnion=Array.isArray(data?.financeTransactions);
 return <View style={{gap:10}}>
 <View style={filters.inline?s.filterRow:s.filterColumn}>
  {filters.period&&<View style={[s.filterColumn,filters.inline&&s.periodColumn]}><Text style={s.label}>Periode laporan</Text><FilterDropdown<PeriodMode> label="Sortir periode" value={selection.mode} options={POS_PERIOD_OPTIONS} compact={filters.inline} expanded={expanded} onExpandedChange={v=>{setExpanded(v);if(v)setPaymentExpanded(false)}} onChange={choose}/></View>}
  {filters.payment&&<View style={[s.filterColumn,filters.inline&&s.paymentColumn]}><Text style={s.label}>Pembayaran</Text><FilterDropdown<PaymentFilter> label="Sortir pembayaran" value={payment} options={POS_PAYMENT_OPTIONS} compact={filters.inline} expanded={paymentExpanded} onExpandedChange={v=>{setPaymentExpanded(v);if(v)setExpanded(false)}} onChange={value=>{setPayment(value);setOffset(0);setDetail(null)}}/></View>}
 </View>
 {filters.period&&<>
  {selection.mode==='range'&&<View style={s.block}><View style={width>=780?s.grid:s.stack}><ReportDateField target="start" date={start} onPress={()=>setCalendar('start')}/><ReportDateField target="end" date={end} onPress={()=>setCalendar('end')}/></View><Button label="Terapkan periode" onPress={apply} disabled={start>end||end>today}/></View>}
  <ReportCalendar visible={calendar!==null&&selection.mode==='range'} target={calendar??'start'} start={start} end={end} today={today} onSelect={pick} onClose={()=>setCalendar(null)}/>
 </>}
 <Text style={[s.muted,{color:accent,fontWeight:'700'}]}>{period.label} · WIB</Text>
 {!connection||!outlet||demo?<Text style={s.muted}>Pilih outlet terhubung untuk melihat transaksi POS asli.</Text>:!data&&!error?<><ActivityIndicator color={accent}/><Text style={s.muted}>Memuat data periode ini…</Text></>:null}
 {!!error&&<View style={{gap:6}}><Text accessibilityRole="alert" style={{color:c.danger,fontSize:12}}>{data?'Data terakhir · ':''}{error}</Text><Button label="Muat ulang" onPress={()=>setRetry(v=>v+1)}/></View>}
 {data&&f&&n&&(isFinance?<><Metric label={method==='all'?(paymentsOnly?'Pemasukan POS Hari Ini':'Pemasukan POS · tgl bayar'):method==='cash'?'Pemasukan Cash':'Pemasukan QRIS'} value={rp(f.received)} highlight full/>{method==='all'&&!paymentsOnly?<><View style={[s.grid,stacked&&s.stack]}><Metric label="Omzet POS · tgl order" value={rp(f.turnover)} full={stacked}/><Metric label="Belum lunas · tgl order" value={rp(f.outstanding)} full={stacked}/></View><Row label="Tunai" value={rp(f.cash)}/><Row label="QRIS" value={rp(f.qris)}/>{connection&&outlet&&<PettyCashPeriod key={outlet.id+'|'+period.start+'|'+period.end} connection={connection} outletId={outlet.id} start={period.start} end={period.end} total={f.pettySpent} refreshKey={refreshKey+'|'+data.checkedAt}/>}</>:method==='all'&&paymentsOnly?<><Row label="Cash" value={rp(f.cash)}/><Row label="QRIS" value={rp(f.qris)}/></>:null}<Row label="Pembayaran" value={qty(f.payments)+' transaksi'}/></>:<><View style={[s.grid,stacked&&s.stack]}><Metric label="Jumlah transaksi" value={qty(n.orders)} highlight full={stacked}/><Metric label="Kiloan aktual" value={qty(n.kg)+' kg'} full={stacked}/></View><View style={[s.grid,stacked&&s.stack]}><Metric label="Jumlah satuan" value={qty(n.pcs)+' pcs'} full={stacked}/><Metric label="Karpet/gorden" value={qty(n.meters)+' m'} full={stacked}/></View></>)}
 {data&&<View style={{gap:8}}>
 <Pressable accessibilityRole="button" accessibilityLabel="Nota transaksi" accessibilityState={{expanded:notesOpen}} onPress={()=>{setNotesOpen(v=>!v);setDetail(null)}} style={[s.block,s.row,{minHeight:44}]}><Text style={[s.label,{flex:1}]}>Nota transaksi</Text><Text style={[s.muted,{color:accent,fontWeight:'700'}]}>{qty(totalNotes)} nota</Text><Text style={{color:accent,fontWeight:'800',fontSize:18}}>{notesOpen?'⌃':'⌄'}</Text></Pressable>
 {notesOpen&&<View style={s.detailPanel}>
 {isFinance&&<Text style={[s.muted,s.detailMuted]}>{(method!=='all'||paymentsOnly)?'Tanggal bayar':hasFinanceUnion?'Tanggal order / bayar':'Tanggal order'}</Text>}
 {!isFinance&&<Text style={[s.muted,s.detailMuted]}>Tanggal order · tanpa batal</Text>}
 {!list.length?<Text style={[s.muted,s.detailMuted]}>Belum ada transaksi POS pada periode ini.</Text>:list.map(o=><View key={o.id} style={[s.block,s.noteEntry]}>
 <Pressable accessibilityRole="button" accessibilityLabel={'Buka nota '+o.number+' '+rp(o.total)} accessibilityState={{expanded:detail===o.id}} onPress={()=>setDetail(detail===o.id?null:o.id)}>
 <View style={s.row}><View style={{flex:1,minWidth:0,gap:3}}><Text style={[s.value,s.detailValue]}>{o.customer}</Text><Text style={[s.muted,s.detailMuted]}>{o.number}</Text><Text style={[s.muted,s.detailMuted]}>{wib(o.createdAt)} · {o.status==='HANDED_OVER'?'Selesai':'Aktif'}</Text>
 {isFinance&&o.paidInPeriod&&!o.orderInPeriod&&<Text style={[s.muted,{color:accent}]}>Pelunasan {o.paidAt?wib(o.paidAt):''}</Text>}
 </View><View style={{alignItems:'flex-end',gap:3,flexShrink:1}}><Text style={[s.value,s.detailValue,{fontSize:15}]}>{rp(o.total)}</Text><Text style={[s.muted,{color:o.payment==='PAID'?c.positive:d.danger}]}>{o.payment==='PAID'?'Lunas':'Belum lunas'} {detail===o.id?'⌃':'⌄'}</Text></View></View>
 </Pressable>
 {detail===o.id&&<View style={{gap:8}}><View style={{height:1,backgroundColor:d.border}}/>
 {o.items.map((i,j)=><View key={j} style={{gap:3,paddingVertical:5}}><Row detail label={i.label+(i.speed==='express'?' · Express':'')} value={rp(i.amount)}/><Text style={[s.muted,s.detailMuted]}>{qty(i.actual)} {i.unit}{i.actual!==i.billable?' aktual · '+qty(i.billable)+' '+i.unit+' ditagih':''}{typeof i.price==='number'?' · '+rp(i.price)+'/'+i.unit:''}</Text>
 {(i.dettol||i.softener)&&<Text style={[s.muted,s.detailMuted]}>{[i.dettol?'Dettol'+(typeof i.addonPrice==='number'?' '+rp(i.addonPrice)+'/'+i.unit:''):'',i.softener?'Softener'+(typeof i.softenerPrice==='number'?' '+rp(i.softenerPrice)+'/'+i.unit:''):''].filter(Boolean).join(' · ')}</Text>}</View>)}
 {o.total-o.items.reduce((sum,i)=>sum+i.amount,0)>0&&<Row detail label="Ongkir" value={rp(o.total-o.items.reduce((sum,i)=>sum+i.amount,0))}/>}
 <View style={{height:1,backgroundColor:d.border}}/><Row detail label="Total nota" value={rp(o.total)}/>
 {o.paidAt&&<Row detail label="Dibayar" value={wib(o.paidAt)+(o.method?' · '+(o.method==='cash'?'Cash':o.method.toUpperCase()):'')}/>}
 {o.payment==='PAID'&&o.method==='qris'&&connection&&outlet&&<QrisPaymentEvidence key={o.id} connection={connection} outletId={outlet.id} orderId={o.id}/>}
 </View>}
 </View>)}
 {(totalNotes>25||offset>0)&&<View style={s.row}><Button label="‹ Sebelumnya" disabled={loading||offset===0} onPress={()=>{setOffset(Math.max(0,offset-25));setDetail(null)}}/><Text style={[s.muted,s.detailMuted]}>{list.length?offset+1+'–'+Math.min(offset+list.length,totalNotes):'0 nota'}</Text><Button label="Berikutnya ›" disabled={loading||offset+list.length>=totalNotes} onPress={()=>{setOffset(offset+25);setDetail(null)}}/></View>}
 </View>}
 </View>}
 {loading&&data&&<Text style={s.muted}>Memperbarui data…</Text>}
 </View>
}
const s=StyleSheet.create({filterRow:{flexDirection:'row',alignItems:'flex-start',gap:8},filterColumn:{gap:4,minWidth:0},periodColumn:{flex:POS_REPORT_FILTER_FLEX.period,flexBasis:0,minWidth:0},paymentColumn:{flex:POS_REPORT_FILTER_FLEX.payment,flexBasis:0,minWidth:0},detailPanel:{...detailSurface,padding:10,gap:8},noteEntry:{backgroundColor:d.fill,borderColor:d.border},detailMuted:{color:d.muted},detailValue:{color:d.text},label:{fontSize:14,color:c.text,fontWeight:'800'},muted:{fontSize:12,color:c.muted,lineHeight:17},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},value:{fontSize:13,color:c.text,fontWeight:'800'},button:{minHeight:44,paddingVertical:8,paddingHorizontal:12,borderRadius:9,borderWidth:1,borderColor:'#65518C',backgroundColor:'#251C3A',alignItems:'center',justifyContent:'center'},btn:{fontSize:12,color:'#DDCCFF',fontWeight:'800'},grid:{flexDirection:'row',gap:8},stack:{flexDirection:'column',gap:8},metric:{flex:1,minWidth:0,borderWidth:1,borderColor:c.border,borderRadius:12,backgroundColor:c.input,gap:4,padding:10},highlight:{backgroundColor:'#322137',borderColor:'#6F425C'},big:{fontSize:19,color:c.text,fontWeight:'900',fontVariant:['tabular-nums']},block:{gap:6,borderWidth:1,borderColor:c.border,borderRadius:11,padding:10,backgroundColor:c.input}});
