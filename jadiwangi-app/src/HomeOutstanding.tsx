import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View} from 'react-native';
import {NotaTransactionRow} from './NotaTransactionRow';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {detailColors as d,detailSurface} from './detailTheme';
import {loadOutstandingNotes} from './homePeriod';
import {posOwnerPeriod,type Connection} from './supabase';
import type {PosPeriod} from './posPeriod';

export function HomeOutstanding({connection,outletId,period,today,data,refreshKey}:{connection:Connection;outletId:string;period:{start:string;end:string};today:string;data:PosPeriod|null;refreshKey:string}){
 const [open,setOpen]=useState(false),[all,setAll]=useState(false),[detail,setDetail]=useState<string|null>(null),[limit,setLimit]=useState(15),[retry,setRetry]=useState(0);
 const start=all?'1900-01-01':period.start,end=all?today:period.end,scope=JSON.stringify([outletId,start,end]);
 const [result,setResult]=useState<{scope:string;refreshKey:string;value:Awaited<ReturnType<typeof loadOutstandingNotes>>}|null>(null),[failure,setFailure]=useState('');
 const current=result?.scope===scope?result.value:null;
 useEffect(()=>{setDetail(null);setLimit(15);setAll(false)},[outletId,period.start,period.end]);
 useEffect(()=>{
  if(!open)return;let active=true;setFailure('');
  const read=(offset:number)=>posOwnerPeriod(connection,outletId,start,end,offset);
  void loadOutstandingNotes(read,!all&&data?.start===start&&data?.end===end?data:undefined,()=>active).then(value=>{if(active)setResult({scope,refreshKey,value})}).catch(()=>{if(active)setFailure('Nota belum dapat dimuat. Coba lagi.')});
  return()=>{active=false};
 },[open,scope,refreshKey,retry,connection.endpoint,connection.token]);
 const stale=!!current&&result?.refreshKey!==refreshKey;
 const amount=open&&current?current.amount:all?undefined:data?.financial.outstanding;
 return <View style={s.card}>
 <Pressable accessibilityRole="button" accessibilityLabel="Nota belum lunas" accessibilityState={{expanded:open}} onPress={()=>{setOpen(v=>!v);setDetail(null);if(open)setAll(false)}} style={s.row}>
 <View style={{flex:1,minWidth:0,gap:4}}><Text style={s.title}>Belum Lunas</Text><Text style={s.muted}>{all?'Semua tanggal':'Periode terpilih'}</Text></View>
 <Text style={s.amount}>{amount===undefined?'—':rp(amount)}</Text><Text style={s.chevron}>{open?'⌃':'⌄'}</Text>
 </Pressable>
 {open&&<View style={s.panel}>
 <View style={s.row}><Text style={[s.detailMuted,{flex:1}]}>{current?current.notes.length+' nota belum lunas':'Nota pelanggan'}</Text><Pressable accessibilityRole="button" onPress={()=>{setAll(v=>!v);setLimit(15);setDetail(null)}} style={s.button}><Text style={s.buttonText}>{all?'Periode ini':'Semua tanggal'}</Text></Pressable></View>
 {stale&&!failure&&<Text style={s.detailMuted}>Memperbarui nota…</Text>}
 {!!failure&&<View style={s.row}><Text accessibilityRole="alert" style={[s.detailMuted,{flex:1,color:d.danger}]}>{current?'Data terakhir · ':''}{failure}</Text><Pressable accessibilityRole="button" onPress={()=>setRetry(v=>v+1)} style={s.button}><Text style={s.buttonText}>Muat ulang</Text></Pressable></View>}
 {!current&&!failure?<ActivityIndicator color={d.text}/>:current&&(!current.notes.length?<Text style={s.detailMuted}>Tidak ada nota belum lunas.</Text>:current.notes.slice(0,limit).map(n=><NotaTransactionRow key={n.id} o={n} expanded={detail===n.id} onToggle={()=>setDetail(v=>v===n.id?null:n.id)} connection={connection} outletId={outletId}/>))}
 {current&&current.notes.length>limit&&<Pressable accessibilityRole="button" onPress={()=>setLimit(n=>n+15)} style={s.button}><Text style={s.buttonText}>Tampilkan lebih banyak ({current.notes.length-limit})</Text></Pressable>}
 </View>}
 </View>
}
const s=StyleSheet.create({card:{backgroundColor:c.input,borderWidth:1,borderColor:c.border,borderRadius:12,padding:10,gap:8},row:{flexDirection:'row',alignItems:'center',gap:8,justifyContent:'space-between',minHeight:44},title:{color:c.text,fontWeight:'800',fontSize:15},amount:{color:'#FF829D',fontWeight:'900',fontSize:20,flexShrink:1,textAlign:'right',fontVariant:['tabular-nums']},muted:{color:c.muted,fontSize:11},chevron:{fontWeight:'800',color:'#F6ACD2',fontSize:18},panel:{...detailSurface,padding:8,gap:8},detailMuted:{color:d.muted,fontSize:12},button:{minHeight:44,borderWidth:1,borderColor:d.border,borderRadius:9,paddingHorizontal:10,justifyContent:'center',alignItems:'center'},buttonText:{color:d.text,fontWeight:'700',fontSize:12}});
