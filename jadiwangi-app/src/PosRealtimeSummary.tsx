import React,{useEffect,useState} from 'react';
import {AppState,Pressable,StyleSheet,Text,View} from 'react-native';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {posOwnerToday,watchPosOwnerToday,type Connection,type PosToday} from './supabase';

export function PosRealtimeSummary({connection,outletId,outletName}:{connection:Connection;outletId:string;outletName:string}){
 const [data,setData]=useState<PosToday|null>(null),[online,setOnline]=useState(false),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{
  let active=true,loading=false,pending=false;setData(null);setOnline(false);setError(false);
  async function refresh(){
   if(!active)return;if(loading){pending=true;return;}loading=true;
   try{const v=await posOwnerToday(connection,outletId);if(active){setData(v);setError(false)}}catch{if(active)setError(true)}finally{loading=false;if(pending&&active){pending=false;void refresh()}}
  }
  void refresh();let unwatch=()=>{};
  try{unwatch=watchPosOwnerToday(connection,outletId,()=>void refresh(),connected=>{if(active)setOnline(connected)})}catch{setOnline(false)}
  // Refresh every 30s even if realtime reconnects or midnight WIB rolls over; no page reset.
  const timer=setInterval(()=>void refresh(),30000);
  const app=AppState.addEventListener('change',s=>{if(s==='active')void refresh()});
  return()=>{active=false;clearInterval(timer);app.remove();unwatch()};
 },[connection.endpoint,connection.token,outletId,retry]);
 const current=data?.outletId===outletId?data:null;
 const label=error?'Koneksi terganggu':online&&current?'LIVE':current?'Sinkron 30 dtk':'Memuat POS';
 const updated=current?new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(current.checkedAt)):'';
 return <View style={s.card}>
 <View style={s.row}><View style={{flex:1,minWidth:0}}><Text accessibilityRole="header" style={s.title}>POS Hari Ini</Text><Text style={s.subtitle}>{outletName}{current?' · '+current.day.split('-').reverse().join('/'):''}</Text></View><View style={[s.badge,online&&!error&&current&&s.live]}><View style={[s.dot,online&&!error&&current&&{backgroundColor:'#61E1B0'}]}/><Text style={[s.badgeText,online&&!error&&current&&{color:'#61E1B0'}]}>{label}</Text></View></View>
 <View style={s.financial}><View style={s.half}><Text style={s.finLabel}>Pemasukan</Text><Text accessibilityLabel="Pemasukan POS hari ini" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.65} style={s.big}>{current?rp(current.income):'—'}</Text></View><View style={s.line}/><View style={s.half}><Text style={s.finLabel}>Omzet</Text><Text accessibilityLabel="Omzet POS hari ini" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={.65} style={s.big}>{current?rp(current.turnover):'—'}</Text></View></View>
 <View style={s.row}><View style={s.smallCard}><Text style={s.subtitle}>Jumlah Order</Text><Text accessibilityLabel="Jumlah order POS hari ini" style={s.stat}>{current?current.transactions.toLocaleString('id-ID'):'—'}</Text></View><View style={s.smallCard}><Text style={s.subtitle}>Sisa Petty Cash</Text><Text accessibilityLabel="Sisa petty cash POS" adjustsFontSizeToFit numberOfLines={1} minimumFontScale={.65} style={s.stat}>{current?rp(current.pettyBalance):'—'}</Text></View></View>
 <View style={s.row}><Text style={s.hint}>{current?'Diperbarui '+updated+' WIB':'Menunggu data outlet dari POS.'}</Text>{error&&<Pressable accessibilityRole="button" onPress={()=>setRetry(x=>x+1)}><Text style={{color:'#F6ACD2',fontWeight:'700'}}>Coba lagi</Text></Pressable>}</View>
 </View>
}
const s=StyleSheet.create({card:{borderRadius:20,padding:15,gap:10,borderWidth:1,borderColor:c.border,backgroundColor:c.surface},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:9},title:{color:c.text,fontWeight:'800',fontSize:20},subtitle:{color:c.muted,fontSize:12,fontWeight:'600'},badge:{flexDirection:'row',gap:5,alignItems:'center',borderWidth:1,borderColor:c.border,borderRadius:20,paddingHorizontal:8,paddingVertical:6},live:{borderColor:'#305B4D',backgroundColor:'#15382D'},dot:{height:7,width:7,borderRadius:5,backgroundColor:'#A9A4B5'},badgeText:{fontSize:10,fontWeight:'800',color:c.muted},financial:{flexDirection:'row',alignItems:'center',gap:10,backgroundColor:'#322137',borderWidth:1,borderColor:'#6F425C',borderRadius:14,padding:14},half:{flex:1,minWidth:0,gap:7},line:{width:1,height:44,backgroundColor:'#744A68'},finLabel:{color:'#E8C7DC',fontSize:12,fontWeight:'700'},big:{fontSize:25,color:'#FFD2EB',fontWeight:'900',fontVariant:['tabular-nums']},smallCard:{flex:1,minWidth:0,padding:12,gap:5,borderRadius:13,backgroundColor:c.input,borderWidth:1,borderColor:c.border},stat:{color:c.text,fontSize:22,fontWeight:'900',fontVariant:['tabular-nums']},hint:{color:c.muted,fontSize:10.5}});
