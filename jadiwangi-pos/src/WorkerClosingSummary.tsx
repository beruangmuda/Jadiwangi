import React,{useEffect,useState} from 'react';
import {ActivityIndicator,AppState,Pressable,StyleSheet,Text,View} from 'react-native';
import {posMyProduction} from './live';
import type {MyProduction,WorkQuantities} from './myProduction';
import {c} from './theme';
const format=(n:number)=>n.toLocaleString('id-ID',{maximumFractionDigits:3});
const fields=[{key:'washingKg',label:'Cuci kiloan',unit:'kg'},{key:'ironingKg',label:'Setrika',unit:'kg'},{key:'washingPieces',label:'Cuci satuan',unit:'pcs'}] as const;
export function WorkerClosingSummary({outletId,day}:{outletId:string;day:string}){
 const [result,setResult]=useState<MyProduction|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const actual=result?.day===day&&result.outletId===outletId?result:null;
 useEffect(()=>{
  let active=true,busy=false;
  async function load(){if(!active||busy)return;busy=true;try{const r=await posMyProduction(outletId);if(active){if(r.day!==day)throw Error('Periode berganti. Muat ulang.');setResult(r);setError('');}}catch{if(active)setError('Produktivitas belum tersinkron.')}finally{busy=false}}
  void load();const t=setInterval(()=>void load(),30000),sub=AppState.addEventListener('change',status=>{if(status==='active')void load()});
  return()=>{active=false;clearInterval(t);sub.remove()};
 },[outletId,day,retry]);
 const monthLabel=new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'Asia/Jakarta'}).format(new Date(day+'T12:00:00Z'));
 function value(q:WorkQuantities,k:keyof WorkQuantities,unit:string){return format(q[k])+' '+unit;}
 return <View style={s.card}>
  <Text style={s.title}>Produktivitas Saya</Text><Text style={s.sub}>{monthLabel}</Text>
  {actual?<><View style={s.block}><Text style={s.heading}>Hari Ini</Text>
   {fields.map(f=><View key={f.key} style={s.row}><Text style={s.label}>{f.label}</Text><Text style={s.value}>{value(actual.today,f.key,f.unit)}</Text></View>)}
  </View><View style={[s.block,s.monthBlock]}><Text style={[s.heading,{color:c.brandDeep}]}>Total Bulan Ini</Text>
   {fields.map(f=><View key={f.key} style={s.row}><Text style={s.label}>{f.label}</Text><Text style={[s.value,s.monthValue]}>{value(actual.monthToDate,f.key,f.unit)}</Text></View>)}
  </View></>:!error?<ActivityIndicator color={c.brandDeep}/>:null}
  {!!error&&<Pressable accessibilityRole="button" onPress={()=>setRetry(v=>v+1)}><Text style={[s.sub,{color:c.red}]}>{error} Muat ulang</Text></Pressable>}
 </View>
}
const s=StyleSheet.create({card:{borderRadius:16,borderWidth:1,borderColor:c.border,backgroundColor:c.surface,padding:14,gap:10},title:{fontSize:17,color:c.text,fontWeight:'800'},sub:{fontSize:12,color:c.muted},block:{padding:12,gap:8,borderRadius:12,backgroundColor:c.bg,borderWidth:1,borderColor:c.border},monthBlock:{backgroundColor:c.brandSoft,borderColor:c.brandSoft},heading:{fontSize:14,fontWeight:'800',color:c.text},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},label:{flex:1,color:c.text,fontSize:13},value:{textAlign:'right',fontWeight:'800',fontSize:16,color:c.text,fontVariant:['tabular-nums']},monthValue:{fontWeight:'900',fontSize:18,color:c.brandDeep}});
