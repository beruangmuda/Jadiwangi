import React,{useEffect,useState} from 'react';
import {AppState,Pressable,StyleSheet,Text,View,useWindowDimensions} from 'react-native';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {posOwnerToday,posOwnerPeriod,watchPosOwnerToday,type Connection,type PosToday} from './supabase';
import {PosPeriodReport} from './PosPeriodReport';
import {homePeriod,type HomeSelection} from './homePeriod';
import type {PosPeriod} from './posPeriod';
import {HomeOutstanding} from './HomeOutstanding';

export function PosRealtimeSummary({connection,outletId,outletName,businessDay,selection}:{connection:Connection;outletId:string;outletName:string;businessDay:string;selection:HomeSelection}){
 const period=homePeriod(businessDay,selection);
 const {fontScale}=useWindowDimensions();
 const [cardWidth,setCardWidth]=useState(0),[incomeOpen,setIncomeOpen]=useState(false);
 const [data,setData]=useState<{today:PosToday;period:PosPeriod}|null>(null),[online,setOnline]=useState(false),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  let active=true,loading=false,pending=false;setOnline(false);setError(false);
  async function refresh(){
   if(!active)return;if(loading){pending=true;return;}loading=true;
   try{const [today,report]=await Promise.all([posOwnerToday(connection,outletId),posOwnerPeriod(connection,outletId,period.start,period.end)]);if(active){setData({today,period:report});setError(false)}}catch{if(active)setError(true)}finally{loading=false;if(pending&&active){pending=false;void refresh()}}
  }
  void refresh();let unwatch=()=>{};
  try{unwatch=watchPosOwnerToday(connection,outletId,()=>void refresh(),connected=>{if(active)setOnline(connected)})}catch{setOnline(false)}
  // Refresh every 30s even if realtime reconnects or midnight WIB rolls over; no page reset.
  const timer=setInterval(()=>void refresh(),30000);
  const app=AppState.addEventListener('change',s=>{if(s==='active')void refresh()});
  return()=>{active=false;clearInterval(timer);app.remove();unwatch()};
 },[connection.endpoint,connection.token,outletId,retry,businessDay,period.start,period.end]);
 const current=data?.today.outletId===outletId&&data.today.day===businessDay&&data.period.start===period.start&&data.period.end===period.end?data:null;
 const label=error?'Koneksi terganggu':online&&current?'LIVE':current?'Sinkron 30 dtk':'Memuat POS';
 const updated=current?new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(current.period.checkedAt)):'';
 const amounts=[current?rp(current.period.financial.received):'—',current?rp(current.period.financial.turnover):'—',current?rp(current.today.pettyBalance):'—'];
 // Measure the actual card, not the screen: this also works inside desktop rails.
 // Stack for small screens, large accessibility fonts or amounts too wide for two columns.
 const available=Math.max(cardWidth-54,0)/2;
 const stack=cardWidth>0&&(available<112||fontScale>1.2||Math.max(...amounts.map(v=>v.length))*10*fontScale>available);
 const compact=!stack&&available<155;
 return <View style={s.card} onLayout={e=>setCardWidth(e.nativeEvent.layout.width)}>
 <View style={s.heading}><Text accessibilityRole="header" style={s.title}>Ringkasan POS</Text><View style={[s.badge,online&&!error&&current&&s.live]}><View style={[s.dot,online&&!error&&current&&{backgroundColor:'#61E1B0'}]}/><Text style={[s.badgeText,online&&!error&&current&&{color:'#61E1B0'}]}>{label}</Text></View></View>
 <View style={[s.financial,stack&&s.stack]}><Pressable accessibilityRole="button" accessibilityLabel="Detail Pemasukan POS" accessibilityState={{expanded:incomeOpen}} onPress={()=>setIncomeOpen(x=>!x)} style={s.half}><View style={s.heading}><Text style={s.finLabel}>Pemasukan</Text><Text style={s.finLabel}>{incomeOpen?'⌃':'⌄'}</Text></View><Text accessibilityLabel="Pemasukan POS periode" style={[s.big,compact&&s.compactBig]}>{amounts[0]}</Text></Pressable><View style={stack?s.horizontalLine:s.line}/><View style={s.half}><Text style={s.finLabel}>Omzet</Text><Text accessibilityLabel="Omzet POS periode" style={[s.big,compact&&s.compactBig]}>{amounts[1]}</Text></View></View>
 {incomeOpen&&<View style={{gap:8,borderTopWidth:1,borderColor:c.border,paddingTop:8}}><PosPeriodReport key={outletId+period.start+period.end} kind="income" selection={selection} onSelection={()=>{}} connection={connection} outlet={{id:outletId,name:outletName}} demo={false} refreshKey={businessDay}/></View>}
 <View style={[s.metrics,stack&&s.stack]}><View style={s.smallCard}><Text style={s.subtitle}>Jumlah Order</Text><Text accessibilityLabel="Jumlah order POS periode" style={[s.stat,compact&&s.compactStat]}>{current?current.period.counts.orders.toLocaleString('id-ID'):'—'}</Text></View><View style={s.smallCard}><Text style={s.subtitle}>Saldo Petty Cash saat ini</Text><Text accessibilityLabel="Sisa petty cash POS" style={[s.stat,compact&&s.compactStat]}>{amounts[2]}</Text></View></View>
 <HomeOutstanding key={outletId+period.start+period.end} connection={connection} outletId={outletId} period={period} today={businessDay} data={current?.period??null} refreshKey={current?.period.checkedAt??''}/>
 <View style={s.footer}><Text style={s.hint}>{current?'Diperbarui '+updated+' WIB':'Menunggu data outlet dari POS.'}</Text>{error&&<Pressable accessibilityRole="button" onPress={()=>setRetry(x=>x+1)} style={s.retry}><Text style={s.retryText}>Coba lagi</Text></Pressable>}</View>
 </View>
}
const s=StyleSheet.create({
 card:{borderRadius:18,padding:12,gap:10,borderWidth:1,borderColor:c.border,backgroundColor:c.surface},
 heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'},
 metrics:{flexDirection:'row',alignItems:'stretch',gap:8},
 title:{color:c.text,fontWeight:'800',fontSize:18,flexShrink:1},
 subtitle:{color:c.muted,fontSize:12,fontWeight:'600'},
 badge:{flexDirection:'row',gap:5,alignItems:'center',borderWidth:1,borderColor:c.border,borderRadius:20,paddingHorizontal:8,paddingVertical:5,maxWidth:'100%'},
 live:{borderColor:'#305B4D',backgroundColor:'#15382D'},dot:{height:7,width:7,borderRadius:5,backgroundColor:'#A9A4B5'},
 badgeText:{fontSize:10,fontWeight:'800',color:c.muted,flexShrink:1},
 financial:{flexDirection:'row',alignItems:'stretch',gap:12,backgroundColor:'#322137',borderWidth:1,borderColor:'#6F425C',borderRadius:14,padding:12},
 stack:{flexDirection:'column'},half:{flex:1,minWidth:0,gap:5},
 line:{width:1,alignSelf:'stretch',backgroundColor:'#744A68'},horizontalLine:{height:1,backgroundColor:'#744A68'},
 finLabel:{color:'#E8C7DC',fontSize:12,fontWeight:'700'},
 big:{fontSize:25,color:'#FFD2EB',fontWeight:'900',fontVariant:['tabular-nums']},compactBig:{fontSize:19},
 smallCard:{flex:1,minWidth:0,padding:11,gap:5,borderRadius:12,backgroundColor:c.input,borderWidth:1,borderColor:c.border},
 stat:{color:c.text,fontSize:21,fontWeight:'900',fontVariant:['tabular-nums']},compactStat:{fontSize:18},
 footer:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'},
 hint:{color:c.muted,fontSize:11,flexShrink:1},retry:{paddingVertical:6},retryText:{color:'#F6ACD2',fontWeight:'700'}
});
