import type {ReportCache} from './reportCache';
import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View} from 'react-native';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {detailColors as d,detailSurface} from './detailTheme';
import {historicalCustomerRange,type HistoricalCustomerSummary} from './historicalCustomers';
import {posOwnerHistoricalCustomers,type Connection} from './supabase';
const pink='#F6ACD2';
const count=(n:number)=>n.toLocaleString('id-ID');
const monthLabel=(v:string)=>new Intl.DateTimeFormat('id-ID',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(v+'-01T00:00:00Z'));
function Row({label,value}:{label:string;value:string}){return <View style={s.row}><Text style={[s.small,{flex:1}]}>{label}</Text><Text style={s.value}>{value}</Text></View>}
export function HistoricalCustomerReport({connection,outletId,month,year,todayMonth,refreshKey,cache}:{cache?:ReportCache<HistoricalCustomerSummary>;connection:Connection;outletId:string;month:string;year:number;todayMonth:string;refreshKey:string}){
 const [open,setOpen]=useState(false),[mode,setMode]=useState<'month'|'year'>('month'),[stored,setStored]=useState<{scope:string;data:HistoricalCustomerSummary}|null>(null),[status,setStatus]=useState<{scope:string;busy:boolean;error:boolean}|null>(null),[retry,setRetry]=useState(0),[coverageOpen,setCoverageOpen]=useState(false),[namesOpen,setNamesOpen]=useState(false);
 const range=historicalCustomerRange(month,year,todayMonth,mode),scope=JSON.stringify([connection.endpoint,connection.token,outletId,range.start,range.end]),data=stored?.scope===scope?stored.data:cache?.get(scope)??null,state=status?.scope===scope?status:null;
 useEffect(()=>{if(!open)return;let live=true;setStatus({scope,busy:true,error:false});void posOwnerHistoricalCustomers(connection,outletId,range.start,range.end).then(data=>{if(live){cache?.set(scope,data);setStored({scope,data});setStatus({scope,busy:false,error:false})}}).catch(()=>{if(live)setStatus({scope,busy:false,error:true})});return()=>{live=false}},[open,scope,refreshKey,retry]);
 const choose=(v:'month'|'year')=>{setMode(v);setCoverageOpen(false);setNamesOpen(false)};
 return <View style={s.card}>
 <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>setOpen(v=>!v)} style={[s.row,{minHeight:44}]}><Text style={s.title}>Histori pelanggan</Text><Text style={{color:pink,fontSize:20}}>{open?'⌃':'⌄'}</Text></Pressable>
 {open&&<>
 <View style={s.row}>{(['month','year'] as const).map(v=><Pressable key={v} accessibilityRole="button" accessibilityState={{selected:mode===v}} onPress={()=>choose(v)} style={[s.filter,mode===v&&{borderColor:pink,backgroundColor:'#322137'}]}><Text style={s.title}>{v==='month'?'Bulanan':'Tahunan'}</Text></Pressable>)}</View>
 <Text style={s.caption}>{range.start===range.end?monthLabel(range.start):monthLabel(range.start)+' – '+monthLabel(range.end)}</Text>
 {!data&&(!state||state.busy)&&<ActivityIndicator color={pink}/>}
 {state?.error&&<Pressable accessibilityRole="button" onPress={()=>setRetry(v=>v+1)}><Text accessibilityRole="alert" style={{color:c.danger,fontSize:12}}>{data?'Data terakhir · ':''}Histori belum dapat dimuat · Coba lagi</Text></Pressable>}
 {data&&(data.reportedMonths===0?<Text style={s.caption}>Belum ada laporan histori untuk periode ini.</Text>:<View style={[detailSurface,{padding:10,gap:8}]}>
 <Text style={s.small}>Nominal order tercatat</Text><Text style={{fontSize:23,fontWeight:'900',color:d.text}}>{rp(data.nominalTotal)}</Text>
 <Row label="Jumlah transaksi" value={count(data.transactionCount)}/><Row label="Nama tercatat" value={count(data.distinctReportedNames)}/>
 {mode==='year'&&<Row label="Nama pada beberapa bulan" value={count(data.repeatReportedNames)}/>}
 <Text style={s.small}>Berdasarkan nama di laporan lama, bukan ID pelanggan terverifikasi.</Text>
 <Pressable accessibilityRole="button" accessibilityState={{expanded:namesOpen}} onPress={()=>setNamesOpen(v=>!v)} style={[s.row,s.detailHead]}><Text style={s.value}>Top nama</Text><Text style={{color:pink,fontSize:18}}>{namesOpen?'⌃':'⌄'}</Text></Pressable>
 {namesOpen&&(data.topNames.length?data.topNames.map((n,i)=><View key={i} style={[s.row,{borderBottomWidth:1,borderColor:d.border,paddingVertical:5}]}><View style={{flex:1,minWidth:0,gap:2}}><Text style={s.value}>{i+1}. {n.name}</Text><Text style={s.small}>{count(n.transactions)} transaksi{mode==='year'?' · '+n.activeMonths+' bulan':''}{n.ambiguousSameMonth?' · nama berulang':''}</Text></View><Text style={s.value}>{rp(n.nominal)}</Text></View>):<Text style={s.small}>Nama tidak tercatat.</Text>)}
 <Pressable accessibilityRole="button" accessibilityState={{expanded:coverageOpen}} onPress={()=>setCoverageOpen(v=>!v)} style={[s.row,s.detailHead]}><Text style={[s.value,{flex:1}]}>Cakupan laporan</Text><Text style={s.value}>{data.reportedMonths}/{mode==='month'?1:Number(range.end.slice(5))} bulan</Text><Text style={{color:pink,fontSize:18}}>{coverageOpen?'⌃':'⌄'}</Text></Pressable>
 {coverageOpen&&data.months.map(m=><View key={m.month} style={{borderBottomWidth:1,borderColor:d.border,paddingVertical:6,gap:4}}><Row label={monthLabel(m.month)+' · '+count(m.transactions)+' transaksi'} value={rp(m.nominal)}/>{m.recordedTurnover!==null&&<Row label="Omzet tercatat" value={rp(m.recordedTurnover)}/>} {m.difference!==null&&m.difference!==0&&<Row label="Selisih laporan" value={rp(m.difference)}/>}</View>)}
 </View>)}
 </>}
 </View>;
}
const s=StyleSheet.create({card:{borderWidth:1,borderColor:c.border,borderRadius:11,backgroundColor:c.input,padding:10,gap:9},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},title:{fontSize:14,fontWeight:'800',color:c.text},caption:{fontSize:12,color:c.muted},small:{fontSize:12,color:d.muted},value:{fontSize:13,fontWeight:'800',color:d.text,textAlign:'right',flexShrink:1},filter:{flex:1,alignItems:'center',borderWidth:1,borderColor:c.border,borderRadius:9,padding:9,minHeight:44,justifyContent:'center'},detailHead:{borderTopWidth:1,borderColor:d.border,paddingTop:8,minHeight:44}});
