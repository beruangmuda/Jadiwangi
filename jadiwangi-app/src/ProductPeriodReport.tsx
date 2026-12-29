import React,{useEffect,useState} from 'react';
import {ActivityIndicator,AppState,Pressable,StyleSheet,Text,View,useWindowDimensions} from 'react-native';
import {payrollColors as c} from './PayrollScreen';
import {detailColors as d,detailSurface} from './detailTheme';
import {FilterDropdown} from './FilterDropdown';
import {ReportCalendar,ReportDateField} from './ReportCalendar';
import {resolvePosPeriod,POS_PERIOD_OPTIONS,type PeriodMode,type PeriodSelection} from './posPeriod';
import {jakartaDate,type Outlet} from './finance';
import {posOwnerProductPeriod,watchPosOwnerToday,type Connection} from './supabase';
import type {ReportCache} from './reportCache';
import {activeHours,dayNames,hourLabel,peakSlots,type ProductPeriod,type ProductRankRow,type BusySlot} from './productPeriod';
const pink='#F6ACD2',purple='#BC9AFF';
const qty=(n:number)=>new Intl.NumberFormat('id-ID').format(n);
type Props={connection?:Connection;outlet?:Outlet;demo:boolean;selection:PeriodSelection;onSelection:(p:PeriodSelection)=>void;cache:ReportCache<ProductPeriod>;refreshKey:string};
function Action({title,onPress,open}:{title:string;onPress:()=>void;open?:boolean}){return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={open===undefined?undefined:{expanded:open}} onPress={onPress} style={s.action}><Text style={s.actionText}>{open===undefined?title:open?'Tutup ⌃':'Detail ⌄'}</Text></Pressable>}
function Ranking({title,caption,rows,overall=false,priorAvailable=false}:{title:string;caption:string;rows:ProductRankRow[];overall?:boolean;priorAvailable?:boolean}){
 const [open,setOpen]=useState(false),max=rows[0]?.orders??0,colour=overall?purple:pink;
 function line(row:ProductRankRow,i:number,expanded=false){
  return <View key={row.label} style={{gap:4}}><View style={s.row}><Text style={[s.small,expanded&&{color:d.muted},{width:19}]}>{i+1}.</Text><Text style={[s.rankLabel,expanded&&{color:d.text}]}>{row.label}</Text><Text style={[s.rankValue,{color:overall?'#DDCCFF':expanded?d.text:c.text}]}>{qty(row.orders)}</Text></View>
  <View style={[s.track,expanded&&{backgroundColor:d.border},{marginLeft:25}]}><View style={[s.bar,{width:(max?row.orders/max*100:0)+'%',backgroundColor:colour}]}/></View>
  {expanded&&!overall&&priorAvailable&&row.priorOrders!=null&&<Text style={{color:d.muted,fontSize:11,marginLeft:25}}>Tahun lalu: {qty(row.priorOrders)} nota</Text>}
 </View>}
 return <View style={s.card}><View style={s.row}><View style={{flex:1,minWidth:0,gap:3}}><Text style={s.title}>{title}</Text><Text style={s.small}>{caption}</Text></View>{rows.length>0&&(rows.length>3||(!overall&&priorAvailable))&&<Action title={'Detail '+title} onPress={()=>setOpen(v=>!v)} open={open}/>}</View>
 {rows.length?(open?<View style={[detailSurface,{padding:10,gap:10}]}>{rows.map((r,i)=>line(r,i,true))}</View>:rows.slice(0,3).map((r,i)=>line(r,i))):<Text style={s.small}>Belum ada layanan tercatat.</Text>}
 </View>
}
function Busy({data,stacked}:{data:ProductPeriod;stacked:boolean}){
 const [open,setOpen]=useState(false),days=peakSlots(data.weekdays),hours=peakSlots(data.hours),dayPeak=days[0]?.orders??0,hourPeak=hours[0]?.orders??0,visibleHours=activeHours(data.hours);
 const dayText=days.length?days.map(x=>dayNames[x.slot-1]).join(' / '):'—',hourText=hours.length?hourLabel(hours[0].slot)+(hours.length>1?' +'+(hours.length-1):''):'—';
 function barCol(slot:BusySlot){return <View key={slot.slot} style={s.column}><Text style={s.chartSmall}>{qty(slot.orders)}</Text><View style={{width:'68%',maxWidth:25,borderRadius:4,backgroundColor:slot.orders>0&&slot.orders===dayPeak?pink:'#91A8BD',height:dayPeak?slot.orders/dayPeak*77:0}}/><Text style={s.chartSmall}>{dayNames[slot.slot-1].slice(0,3)}</Text></View>}
 return <View style={s.card}><View style={s.row}><View style={{flex:1,gap:3}}><Text style={s.title}>Hari & Jam Tersibuk</Text><Text style={s.small}>Periode terpilih · waktu order WIB</Text></View>{data.periodOrders>0&&<Action title="Detail Hari dan Jam Tersibuk" open={open} onPress={()=>setOpen(v=>!v)}/>}</View>
 <View style={[s.grid,stacked&&{flexDirection:'column'}]}><View style={[s.busyCell,s.busyPink]}><Text style={s.small}>Hari tersibuk</Text><Text style={[s.busyValue,{color:pink}]}>{dayText}</Text><Text style={s.caption}>{days.length?qty(dayPeak)+' nota':'Belum ada data'}</Text></View><View style={[s.busyCell,s.busyPurple]}><Text style={s.small}>Jam tersibuk</Text><Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={.7} style={[s.busyValue,{color:'#DDCCFF'}]}>{hourText}</Text><Text style={s.caption}>{hours.length?qty(hourPeak)+' nota':'Belum ada waktu tercatat'}</Text></View></View>
 {data.unknownTime>0&&<Text style={s.small}>{qty(data.unknownTime)} nota tanpa jam order tidak dihitung pada grafik jam.</Text>}
 {open&&<View style={[detailSurface,{padding:10,gap:13}]}><Text style={[s.title,{color:d.text}]}>Jumlah nota per hari</Text><View style={s.columnGrid}>{data.weekdays.map(barCol)}</View>
 <Text style={[s.title,{color:d.text}]}>Jumlah nota per jam · WIB</Text>{visibleHours.length?visibleHours.map(slot=><View key={slot.slot} style={s.hourRow}><Text style={[s.chartSmall,{width:83},slot.orders===hourPeak&&{color:pink,fontWeight:'800'}]}>{hourLabel(slot.slot)}</Text><View style={[s.track,{flex:1,backgroundColor:d.border,height:8}]}><View style={[s.bar,{width:(hourPeak?slot.orders/hourPeak*100:0)+'%',backgroundColor:slot.orders===hourPeak?pink:'#A2B6CA'}]}/></View><Text style={[s.chartSmall,{width:33,textAlign:'right',color:slot.orders===hourPeak?pink:d.text,fontWeight:'800'}]}>{qty(slot.orders)}</Text></View>):<Text style={s.chartSmall}>Belum ada jam order tercatat.</Text>}
 </View>}
 </View>
}
export function ProductPeriodReport({connection,outlet,demo,selection,onSelection,cache,refreshKey}:Props){
 const [today,setToday]=useState(jakartaDate),period=resolvePosPeriod(today,selection),[expanded,setExpanded]=useState(false),[calendar,setCalendar]=useState<'start'|'end'|null>(null),[start,setStart]=useState(period.start),[end,setEnd]=useState(period.end),[retry,setRetry]=useState(0),[result,setResult]=useState<{scope:string;data:ProductPeriod}|null>(null),[status,setStatus]=useState<{scope:string;loading:boolean;error:string}|null>(null);
 const {width,fontScale}=useWindowDimensions();
 const scope=JSON.stringify([connection?.endpoint,connection?.token,outlet?.id,period.start,period.end]),data=result?.scope===scope?result.data:cache.get(scope)??null,state=status?.scope===scope?status:null;
 useEffect(()=>{setStart(period.start);setEnd(period.end)},[period.start,period.end,outlet?.id]);
 function choose(mode:PeriodMode){if(mode==='range'){setStart(period.start);setEnd(period.end);onSelection({mode,start:period.start,end:period.end});setCalendar('start')}else{setCalendar(null);onSelection({...selection,mode})}}
 function pick(date:string){if(calendar==='start'){setStart(date);if(date>end)setEnd(date)}else setEnd(date);setCalendar(null)}
 useEffect(()=>{
  if(!connection||!outlet||demo)return;let live=true,busy=false,pending=false;
  async function load(){if(!live)return;setToday(jakartaDate());if(busy){pending=true;return}busy=true;setStatus({scope,loading:true,error:''});
   try{const data=await posOwnerProductPeriod(connection!,outlet!.id,period.start,period.end);if(live){cache.set(scope,data);setResult({scope,data});setStatus({scope,loading:false,error:''})}}
   catch(e){if(live)setStatus({scope,loading:false,error:e instanceof Error?e.message:'Laporan produk gagal dimuat.'})}
   finally{busy=false;if(live&&pending){pending=false;void load()}}
  }
  void load();let unsub=()=>{};try{unsub=watchPosOwnerToday(connection,outlet.id,()=>void load(),()=>{})}catch{};const timer=setInterval(()=>void load(),30000),app=AppState.addEventListener('change',v=>{if(v==='active')void load()});return()=>{live=false;unsub();clearInterval(timer);app.remove()}
 },[scope,refreshKey,retry,demo]);
 const stacked=width<350||fontScale>1.25;
 return <View style={{gap:10}}><View style={{gap:4}}><Text style={s.title}>Periode laporan</Text><FilterDropdown<PeriodMode> label="Sortir periode" value={selection.mode} options={POS_PERIOD_OPTIONS} expanded={expanded} onExpandedChange={setExpanded} onChange={choose}/></View>
 {selection.mode==='range'&&<View style={s.card}><ReportDateField target="start" date={start} onPress={()=>setCalendar('start')}/><ReportDateField target="end" date={end} onPress={()=>setCalendar('end')}/><Pressable accessibilityRole="button" disabled={start>end||end>today} onPress={()=>onSelection({mode:'range',start,end})} style={[s.action,{borderWidth:1,borderColor:'#65518C',backgroundColor:'#251C3A',borderRadius:9},(start>end||end>today)&&{opacity:.4}]}><Text style={[s.actionText,{textAlign:'center'}]}>Terapkan periode</Text></Pressable><ReportCalendar visible={calendar!==null} target={calendar??'start'} start={start} end={end} today={today} onSelect={pick} onClose={()=>setCalendar(null)}/></View>}
 <Text style={[s.small,{color:pink,fontWeight:'700'}]}>{period.label} · WIB</Text>
 {!connection||!outlet||demo?<Text style={s.small}>Hubungkan outlet untuk melihat laporan asli.</Text>:!data&&!state?.error?<ActivityIndicator color={pink}/>:null}
 {!!state?.error&&<View style={s.card}><Text accessibilityRole="alert" style={{color:c.danger,fontSize:12}}>{data?'Data terakhir · ':''}{state.error}</Text><Action title="Muat ulang" onPress={()=>setRetry(v=>v+1)}/></View>}
 {data&&<><Text style={s.small}>Periode: {qty(data.periodPos)} nota POS · {qty(data.periodArchive)} arsip</Text>
 {data.withheldPeriod>0&&<Text accessibilityRole="alert" style={{color:pink,fontSize:12}}>{qty(data.withheldPeriod)} nota arsip pada periode ini perlu rekonsiliasi dengan POS; belum digabung.</Text>}
 <Ranking key={'selected|'+scope} title="Layanan Paling Sering Dipesan" caption="Periode terpilih · jumlah nota" rows={data.period} priorAvailable={data.priorAvailable&&data.withheldPeriod===0}/>
 {data.withheldLifetime>0&&<Text accessibilityRole="alert" style={{color:pink,fontSize:12}}>{qty(data.withheldLifetime)} nota arsip belum digabung karena tumpang tindih.</Text>}
 <Ranking overall title="Layanan Terfavorit Keseluruhan" caption="Seluruh histori tercatat · jumlah nota" rows={data.overall}/>
 <Busy key={'busy|'+scope} data={data} stacked={stacked}/>
 </>}
 {state?.loading&&data&&<Text style={s.small}>Memperbarui data…</Text>}</View>
}
const s=StyleSheet.create({card:{borderWidth:1,borderColor:c.border,borderRadius:12,backgroundColor:c.input,padding:12,gap:9},row:{flexDirection:'row',alignItems:'center',gap:6,justifyContent:'space-between'},title:{fontSize:14,fontWeight:'800',color:c.text},small:{fontSize:12,color:c.muted,lineHeight:16},caption:{fontSize:12,color:c.text},action:{minHeight:36,justifyContent:'center',paddingHorizontal:5},actionText:{color:pink,fontSize:12,fontWeight:'800'},rankLabel:{flex:1,minWidth:0,fontSize:13,color:c.text,fontWeight:'700'},rankValue:{fontSize:13,fontWeight:'800',fontVariant:['tabular-nums']},track:{height:5,borderRadius:5,backgroundColor:'#29283B',overflow:'hidden'},bar:{height:'100%',borderRadius:5},grid:{flexDirection:'row',gap:8},busyCell:{flex:1,minWidth:0,borderWidth:1,borderRadius:10,padding:10,gap:4},busyPink:{borderColor:'#744365',backgroundColor:'#312035'},busyPurple:{borderColor:'#5A487D',backgroundColor:'#251D3A'},busyValue:{fontSize:18,fontWeight:'900',fontVariant:['tabular-nums']},columnGrid:{flexDirection:'row',justifyContent:'space-between',gap:4},column:{height:115,flex:1,minWidth:0,alignItems:'center',justifyContent:'flex-end',gap:3},chartSmall:{color:d.muted,fontSize:11},hourRow:{flexDirection:'row',gap:6,alignItems:'center'}});
