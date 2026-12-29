import React,{useEffect,useState} from 'react';
import {ActivityIndicator,AppState,Pressable,StyleSheet,Text,View} from 'react-native';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {detailColors as d,detailSurface} from './detailTheme';
import {FilterDropdown} from './FilterDropdown';
import {ReportCalendar,ReportDateField} from './ReportCalendar';
import {resolvePosPeriod,POS_PERIOD_OPTIONS,type PeriodMode,type PeriodSelection} from './posPeriod';
import {jakartaDate,type Outlet} from './finance';
import {posOwnerCustomerPeriod,posOwnerCustomerNotes,posOwnerCustomerNoteDetail,watchPosOwnerToday,type Connection} from './supabase';
import type {ReportCache} from './reportCache';
import {customerPageSize,type CustomerPeriod,type CustomerRankRow,type CustomerNotesPage,type CustomerSpendNote,type CustomerNoteDetail} from './customerPeriod';
import {QrisPaymentEvidence} from './QrisPaymentEvidence';
const pink='#F6ACD2',lavender='#DDCCFF',gold='#E4BF72';
const qty=(n:number)=>new Intl.NumberFormat('id-ID',{maximumFractionDigits:3}).format(n);
const wib=(v:string)=>new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Jakarta'}).format(new Date(v));
const wibDay=(v:string)=>wib(v+'T12:00:00+07:00');
const status=(n:CustomerSpendNote)=>n.source==='archive'?(n.payment==='PAID'?'Arsip · Lunas tercatat':'Arsip · Dibayar sebagian'):'Lunas · '+(n.method==='cash'?'Tunai':'QRIS');
type Scope={connection:Connection;outletId:string;start:string;end:string};
type Props={connection?:Connection;outlet?:Outlet;demo:boolean;selection:PeriodSelection;onSelection:(p:PeriodSelection)=>void;cache:ReportCache<CustomerPeriod>;noteCache:ReportCache<CustomerNotesPage>;refreshKey:string};
function Action({title,onPress,opened,disabled=false}:{title:string;onPress:()=>void;opened?:boolean;disabled?:boolean}){return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={opened===undefined?undefined:{expanded:opened}} disabled={disabled} onPress={onPress} style={[s.action,disabled&&{opacity:.4}]}><Text style={s.actionText}>{opened===undefined?title:opened?'Tutup ⌃':'Detail ⌄'}</Text></Pressable>}
function Line({label,value}:{label:string;value:string}){return <View style={s.line}><Text style={[s.detailSmall,{flex:1}]}>{label}</Text><Text style={[s.detailValue,{textAlign:'right',flexShrink:1}]}>{value}</Text></View>}
function NoteDetail({connection,outletId,start,end,customerKey,note}:Scope&{customerKey:string;note:CustomerSpendNote}){
 const [data,setData]=useState<CustomerNoteDetail|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{let live=true;setData(null);setError('');void posOwnerCustomerNoteDetail(connection,outletId,customerKey,note.receiptKey,start,end).then(value=>{if(live)setData(value)}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Rincian belum dapat dimuat.')});return()=>{live=false}},[connection.endpoint,connection.token,outletId,customerKey,note.receiptKey,start,end,retry]);
 return <View style={s.noteDetail}>{!data&&!error&&<ActivityIndicator color={pink}/>}{!!error&&<><Text style={s.detailSmall}>{error}</Text><Action title="Coba lagi" onPress={()=>setRetry(v=>v+1)}/></>}
 {data&&<>
 {data.items.map((i,j)=><View key={j} style={{gap:3,paddingVertical:3}}><View style={s.row}><Text style={[s.detailValue,{flex:1}]}>{i.label}{i.speed==='express'?' · Express':''}</Text>{i.amount!=null&&<Text style={s.detailValue}>{rp(i.amount)}</Text>}</View><Text style={s.detailSmall}>{qty(i.actual)} {i.unit}{typeof i.billable==='number'&&i.billable!==i.actual?' · '+qty(i.billable)+' '+i.unit+' ditagih':''}{i.price!=null?' · '+rp(i.price)+'/'+i.unit:''}</Text>{(i.dettol||i.softener)&&<Text style={s.detailSmall}>{[i.dettol?'Dettol':'',i.softener?'Softener':''].filter(Boolean).join(' · ')}</Text>}</View>)}
 {data.source==='archive'&&<Text style={s.detailSmall}>Harga per item dan metode bayar tidak tercatat pada arsip.</Text>}
 {data.source==='pos'&&data.noteTotal-data.items.reduce((sum,i)=>sum+(i.amount??0),0)>0&&<Line label="Ongkir" value={rp(data.noteTotal-data.items.reduce((sum,i)=>sum+(i.amount??0),0))}/>}
 <Line label="Total nota" value={rp(data.noteTotal)}/><Line label={data.source==='archive'?'Pembayaran tercatat':'Sudah dibayar'} value={rp(data.amount)}/><Line label="Tanggal order" value={wib(data.createdAt)}/>{data.paidAt&&<Line label="Tanggal bayar" value={wib(data.paidAt)}/>}
 {data.source==='pos'&&data.method==='qris'&&data.orderId&&<QrisPaymentEvidence connection={connection} outletId={outletId} orderId={data.orderId} expected={data.paymentSource==='qris_static'}/>}
 </>}</View>
}
function SpendingNotes({connection,outletId,start,end,customer,cache,refreshKey,onRefresh}:Scope&{customer:CustomerRankRow;cache:ReportCache<CustomerNotesPage>;refreshKey:string;onRefresh:()=>void}){
 const [offset,setOffset]=useState(0),[selected,setSelected]=useState<string|null>(null),[retry,setRetry]=useState(0),[result,setResult]=useState<{scope:string;data:CustomerNotesPage}|null>(null),[state,setState]=useState<{scope:string;busy:boolean;error:string}|null>(null);
 const scope=JSON.stringify([connection.endpoint,connection.token,outletId,customer.key,start,end,offset]),data=result?.scope===scope?result.data:cache.get(scope)??null,statusState=state?.scope===scope?state:null;
 useEffect(()=>{setOffset(0);setSelected(null)},[customer.paidNotes,customer.spending,start,end,customer.key]);
 useEffect(()=>{let active=true;setState({scope,busy:true,error:''});void posOwnerCustomerNotes(connection,outletId,customer.key,start,end,offset).then(value=>{if(active){cache.set(scope,value);setResult({scope,data:value});setState({scope,busy:false,error:''})}}).catch(e=>{if(active)setState({scope,busy:false,error:e instanceof Error?e.message:'Nota gagal dimuat.'})});return()=>{active=false}},[scope,refreshKey,retry]);
 const different=!!data&&(data.total!==customer.spending||data.count!==customer.paidNotes);
 return <View style={[detailSurface,{padding:10,gap:8}]}><View style={s.row}><Text style={[s.title,{flex:1,color:d.text}]}>Nota {customer.name}</Text><Text style={s.detailSmall}>{qty(data?.count??customer.paidNotes)} nota</Text></View>
 {!data&&!statusState?.error&&<ActivityIndicator color={pink}/>}
 {!!statusState?.error&&<><Text accessibilityRole="alert" style={{color:d.danger,fontSize:12}}>{statusState.error}</Text><Action title="Muat ulang nota" onPress={()=>setRetry(v=>v+1)}/></>}
 {data&&<>{data.notes.length?data.notes.map(note=><View key={note.receiptKey} style={s.note}><Pressable accessibilityRole="button" accessibilityLabel={'Buka nota '+note.number} accessibilityState={{expanded:selected===note.receiptKey}} onPress={()=>setSelected(selected===note.receiptKey?null:note.receiptKey)} style={s.row}><View style={{flex:1,minWidth:0,gap:3}}><Text style={s.detailValue}>{note.number}</Text><Text style={s.detailSmall}>{wibDay(note.spendDay)}</Text></View><View style={{alignItems:'flex-end',gap:3,maxWidth:'54%'}}><Text numberOfLines={1} adjustsFontSizeToFit style={s.detailValue}>{rp(note.amount)}</Text><Text style={[s.detailSmall,{color:note.payment==='PAID'?c.positive:d.danger,textAlign:'right'}]}>{status(note)} {selected===note.receiptKey?'⌃':'⌄'}</Text></View></Pressable>{selected===note.receiptKey&&<NoteDetail key={note.receiptKey} connection={connection} outletId={outletId} start={start} end={end} customerKey={customer.key} note={note}/>}</View>):<Text style={s.detailSmall}>Belum ada nota pembayaran.</Text>}
 {data.count>customerPageSize&&<View style={s.row}><Action title="‹ Sebelumnya" disabled={offset===0||statusState?.busy} onPress={()=>{setOffset(v=>Math.max(0,v-customerPageSize));setSelected(null)}}/><Text style={s.detailSmall}>{data.notes.length?offset+1:0}–{Math.min(offset+data.notes.length,data.count)} dari {qty(data.count)}</Text><Action title="Berikutnya ›" disabled={offset+customerPageSize>=data.count||statusState?.busy} onPress={()=>{setOffset(v=>v+customerPageSize);setSelected(null)}}/></View>}
 <View style={s.total}><Text style={s.detailSmall}>Total spending</Text><Text style={s.detailValue}>{rp(data.total)}</Text></View>
 {different&&<><Text accessibilityRole="alert" style={{color:d.danger,fontSize:12}}>Data pembayaran berubah. Total ini adalah data terbaru.</Text><Action title="Segarkan ranking" onPress={onRefresh}/></>}
 <Text style={s.detailSmall}>Nota POS: tanggal bayar · arsip: tanggal nota.</Text></>}
 </View>
}
function Ranking({title,caption,rows,kind,scope,cache,refreshKey,onRefresh,priorAvailable=false}:{title:string;caption:string;rows:CustomerRankRow[];kind:'repeat'|'spending'|'loyal';scope?:Scope;cache:ReportCache<CustomerNotesPage>;refreshKey:string;onRefresh:()=>void;priorAvailable?:boolean}){
 const [open,setOpen]=useState(false),[selected,setSelected]=useState<string|null>(null),visible=open?rows:rows.slice(0,3);
 function toggle(){setOpen(v=>!v);setSelected(null)}
 return <View style={s.card}><View style={s.row}><View style={{flex:1,gap:3,minWidth:0}}><Text style={s.title}>{title}</Text><Text style={s.small}>{caption}</Text></View>{(rows.length>3||kind==='spending'&&priorAvailable&&rows.length>0)&&<Action title={'Detail '+title} opened={open} onPress={toggle}/>}</View>
 {visible.length?visible.map((r,i)=>{
  const content=<><Text style={[s.rankNumber,i===0&&{color:pink,fontWeight:'800'}]}>{i+1}.</Text><View style={{flex:1,minWidth:0,gap:2}}><Text style={s.name}>{r.name}{r.loyal&&<Text accessibilityLabel="Pelanggan loyal" style={{color:gold}}> ♛</Text>}</Text><Text style={s.meta}>{kind==='repeat'?'':qty(r.paidNotes)+' nota · '}WA •••• {r.lastFour}</Text>{open&&kind==='spending'&&priorAvailable&&r.priorSpending!=null&&<Text style={s.meta}>Tahun lalu: {rp(r.priorSpending)}</Text>}</View><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.65} style={[s.rankValue,kind==='spending'&&{color:pink},kind==='loyal'&&{color:lavender}]}>{kind==='repeat'?<>{qty(r.repeatOrders??0)} <Text style={s.meta}>repeat</Text></>:rp(r.spending)}</Text>{kind==='spending'&&<Text style={{color:pink,fontWeight:'800'}}>{selected===r.key?'⌃':'⌄'}</Text>}</>;
  return <View key={r.key} style={{gap:5}}>{kind==='spending'?<Pressable accessibilityRole="button" accessibilityLabel={'Nota '+r.name+' '+r.lastFour} accessibilityState={{expanded:selected===r.key}} style={s.customer} onPress={()=>setSelected(selected===r.key?null:r.key)}>{content}</Pressable>:<View style={s.customer}>{content}</View>}
  {kind==='spending'&&selected===r.key&&scope&&<SpendingNotes key={r.key} {...scope} customer={r} cache={cache} refreshKey={refreshKey} onRefresh={onRefresh}/>}</View>;
 }):<Text style={s.small}>Belum ada pelanggan yang memenuhi kriteria.</Text>}
 </View>
}
export function CustomerPeriodReport({connection,outlet,demo,selection,onSelection,cache,noteCache,refreshKey}:Props){
 const [today,setToday]=useState(jakartaDate),period=resolvePosPeriod(today,selection),[expanded,setExpanded]=useState(false),[calendar,setCalendar]=useState<'start'|'end'|null>(null),[start,setStart]=useState(period.start),[end,setEnd]=useState(period.end),[retry,setRetry]=useState(0),[result,setResult]=useState<{scope:string;data:CustomerPeriod}|null>(null),[statusState,setStatus]=useState<{scope:string;loading:boolean;error:string}|null>(null);
 const scope=JSON.stringify([connection?.endpoint,connection?.token,outlet?.id,period.start,period.end]),data=result?.scope===scope?result.data:cache.get(scope)??null,state=statusState?.scope===scope?statusState:null;
 useEffect(()=>{setStart(period.start);setEnd(period.end)},[period.start,period.end,outlet?.id]);
 function choose(mode:PeriodMode){if(mode==='range'){setStart(period.start);setEnd(period.end);onSelection({mode,start:period.start,end:period.end});setCalendar('start')}else{setCalendar(null);onSelection({...selection,mode})}}
 function pick(date:string){if(calendar==='start'){setStart(date);if(date>end)setEnd(date)}else setEnd(date);setCalendar(null)}
 useEffect(()=>{
  if(!connection||!outlet||demo)return;let live=true,busy=false,pending=false;
  async function load(){if(!live)return;setToday(jakartaDate());if(busy){pending=true;return}busy=true;setStatus({scope,loading:true,error:''});try{const data=await posOwnerCustomerPeriod(connection!,outlet!.id,period.start,period.end);if(live){cache.set(scope,data);setResult({scope,data});setStatus({scope,loading:false,error:''})}}catch(e){if(live)setStatus({scope,loading:false,error:e instanceof Error?e.message:'Laporan pelanggan gagal dimuat.'})}finally{busy=false;if(live&&pending){pending=false;void load()}}}
  void load();let unsub=()=>{};try{unsub=watchPosOwnerToday(connection,outlet.id,()=>void load(),()=>{})}catch{};const timer=setInterval(()=>void load(),30000),app=AppState.addEventListener('change',v=>{if(v==='active')void load()});return()=>{live=false;unsub();clearInterval(timer);app.remove()};
 },[scope,refreshKey,retry,demo]);
 const detailScope=connection&&outlet?{connection,outletId:outlet.id,start:period.start,end:period.end}:undefined,refresh=()=>setRetry(v=>v+1);
 return <View style={{gap:10}}><View style={{gap:4}}><Text style={s.title}>Periode laporan</Text><FilterDropdown<PeriodMode> label="Sortir periode" value={selection.mode} options={POS_PERIOD_OPTIONS} expanded={expanded} onExpandedChange={setExpanded} onChange={choose}/></View>
 {selection.mode==='range'&&<View style={s.card}><ReportDateField target="start" date={start} onPress={()=>setCalendar('start')}/><ReportDateField target="end" date={end} onPress={()=>setCalendar('end')}/><Action title="Terapkan periode" disabled={start>end||end>today} onPress={()=>onSelection({mode:'range',start,end})}/><ReportCalendar visible={calendar!==null} target={calendar??'start'} start={start} end={end} today={today} onSelect={pick} onClose={()=>setCalendar(null)}/></View>}
 <Text style={[s.small,{color:pink,fontWeight:'700'}]}>{period.label} · WIB</Text>
 {!connection||!outlet||demo?<Text style={s.small}>Hubungkan outlet untuk melihat laporan asli.</Text>:!data&&!state?.error?<ActivityIndicator color={pink}/>:null}
 {!!state?.error&&<View style={s.card}><Text accessibilityRole="alert" style={{color:c.danger,fontSize:12}}>{data?'Data terakhir · ':''}{state.error}</Text><Action title="Muat ulang" onPress={refresh}/></View>}
 {data&&<>
 {(data.withheldPeriod>0||data.withheldLifetime>0)&&<Text accessibilityRole="alert" style={{color:pink,fontSize:12}}>{qty(data.withheldPeriod)} nota arsip periode dan {qty(data.withheldLifetime)} total arsip perlu rekonsiliasi POS; belum digabung.</Text>}
 {data.unlinkedPeriod>0&&<Text style={s.small}>{qty(data.unlinkedPeriod)} nota tanpa nomor HP terverifikasi tidak masuk ranking.</Text>}
 <Ranking key={'repeat|'+scope} title="Top Pelanggan Repeat Order" caption="Periode terpilih · jumlah pesanan ulang" rows={data.repeat} kind="repeat" cache={noteCache} refreshKey={data.checkedAt} onRefresh={refresh}/>
 <Ranking key={'spend|'+scope} title="Top Pelanggan Spending" caption="Periode terpilih · pembayaran tercatat" rows={data.spending} kind="spending" scope={detailScope} cache={noteCache} refreshKey={data.checkedAt} priorAvailable={data.priorAvailable&&data.withheldPeriod===0} onRefresh={refresh}/>
 <Ranking title="Top Pelanggan Loyal Keseluruhan" caption="Histori seluruh outlet · spending > Rp10 juta" rows={data.loyal} kind="loyal" cache={noteCache} refreshKey={data.checkedAt} onRefresh={refresh}/>
 </>}
 {state?.loading&&data&&<Text style={s.small}>Memperbarui data…</Text>}
 </View>
}
const s=StyleSheet.create({card:{backgroundColor:c.input,borderWidth:1,borderColor:c.border,borderRadius:12,padding:11,gap:4},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:7},title:{fontSize:14,color:c.text,fontWeight:'800'},small:{fontSize:12,lineHeight:16,color:c.muted},meta:{fontSize:11,color:c.muted},action:{minHeight:36,justifyContent:'center',paddingHorizontal:4},actionText:{color:pink,fontSize:12,fontWeight:'800'},customer:{minHeight:40,borderTopWidth:1,borderTopColor:c.border,flexDirection:'row',alignItems:'center',gap:7,paddingVertical:5},name:{fontSize:13,color:c.text,fontWeight:'800',flexShrink:1},rankNumber:{width:19,fontSize:12,color:c.muted,textAlign:'center'},rankValue:{fontSize:14,fontWeight:'800',color:c.text,fontVariant:['tabular-nums'],maxWidth:'48%',flexShrink:1},detailSmall:{fontSize:11,color:d.muted},detailValue:{fontSize:12,color:d.text,fontWeight:'800'},note:{borderWidth:1,borderColor:d.border,borderRadius:9,padding:9,gap:7,backgroundColor:d.fill},noteDetail:{borderTopWidth:1,borderTopColor:d.border,paddingTop:7,gap:6},line:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},total:{borderRadius:8,backgroundColor:d.fill,padding:9,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}});
