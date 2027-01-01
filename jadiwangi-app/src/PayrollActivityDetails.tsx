import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View} from 'react-native';
import {detailColors as d,detailSurface} from './detailTheme';
import {formatReportDate} from './expenseReport';
import {payrollActivityPageSize,type PayrollActivityDetail,type PayrollActivityKind} from './payrollActivity';
const labels={pickup:'Jemput',delivery:'Antar',roundtrip:'Antar jemput'} as const;
const stateLabels={on_time:'Tepat waktu',late:'Terlambat',shift2:'Tidak dihitung',repeat:'Mulai ulang · tidak dihitung'} as const;
const time=(v:string)=>new Intl.DateTimeFormat('id-ID',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'Asia/Jakarta'}).format(new Date(v))+' WIB';
type Props={kind:PayrollActivityKind;load:(kind:PayrollActivityKind,offset:number)=>Promise<PayrollActivityDetail>;expected:number|null;expectedTrips?:number|null};
export function PayrollActivityDetails({kind,load,expected,expectedTrips}:Props){
 const [offset,setOffset]=useState(0),[retry,setRetry]=useState(0),[result,setResult]=useState<PayrollActivityDetail|null>(null),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 const loader=useRef(load);loader.current=load;
 useEffect(()=>{let live=true;setBusy(true);setErr('');setResult(null);void loader.current(kind,offset).then(v=>{if(live){setResult(v);if(offset>0&&v.count<=offset)setOffset(Math.max(0,Math.floor((v.count-1)/payrollActivityPageSize)*payrollActivityPageSize));}}).catch(e=>{if(live)setErr(e instanceof Error?e.message:'Rincian belum bisa dimuat.')}).finally(()=>{if(live)setBusy(false)});return()=>{live=false}},[kind,offset,retry]);
 const changed=result&&(result.kind==='trips'?(expected!==null&&result.count!==expected||expectedTrips!=null&&result.totalTrips!==expectedTrips):(expected!==null&&result.lateCount!==expected));
 return <View style={[detailSurface,s.surface]}>
  {busy&&<ActivityIndicator color="#F6ACD2"/>}
  {!!err&&<><Text accessibilityRole="alert" style={s.muted}>{err}</Text><Pressable accessibilityRole="button" onPress={()=>setRetry(v=>v+1)}><Text style={s.action}>Muat ulang</Text></Pressable></>}
  {result&&<>
   <View style={s.row}><Text style={s.bold}>{result.kind==='trips'?result.count+' nota':result.count+' catatan shift'}</Text><Text style={s.bold}>{result.kind==='trips'?result.totalTrips+' trip':result.lateCount+' terlambat'}</Text></View>
   {result.kind==='trips'?result.rows.map(r=><View key={r.id} style={s.entry}><View style={{flex:1,minWidth:0,gap:3}}><Text style={s.bold}>{r.number}</Text><Text style={s.muted}>{formatReportDate(r.day)} · {r.employee}</Text><Text style={s.muted}>{labels[r.mode]}</Text></View><Text style={s.bold}>{r.trips} trip</Text></View>):result.rows.map(r=><View key={r.id} style={s.entry}><View style={{flex:1,minWidth:0,gap:3}}><Text style={s.bold}>{formatReportDate(r.day)} · Shift {r.slot}</Text><Text style={s.muted}>{r.employee} · {time(r.startedAt)}</Text></View><Text style={[s.bold,{color:r.state==='late'?'#FF9FAF':r.state==='on_time'?'#8FE3B8':d.muted,maxWidth:'42%',textAlign:'right'}]}>{stateLabels[r.state]}</Text></View>)}
   {!result.rows.length&&<Text style={s.muted}>Belum ada data tercatat.</Text>}
   {result.kind==='attendance'&&<Text style={s.muted}>Waktu mulai shift POS. Shift 2 dan mulai ulang tidak dihitung terlambat.</Text>}
   {changed&&<Text style={s.muted}>Data POS berubah sejak ringkasan dimuat. Isi ulang untuk memperbarui angka.</Text>}
   {result.count>payrollActivityPageSize&&<View style={s.row}><Pressable accessibilityRole="button" disabled={offset===0||busy} onPress={()=>setOffset(v=>Math.max(0,v-payrollActivityPageSize))}><Text style={[s.action,offset===0&&{opacity:.4}]}>‹ Sebelumnya</Text></Pressable><Text style={s.muted}>{offset+1}–{Math.min(result.count,offset+result.rows.length)} / {result.count}</Text><Pressable accessibilityRole="button" disabled={offset+payrollActivityPageSize>=result.count||busy} onPress={()=>setOffset(v=>v+payrollActivityPageSize)}><Text style={[s.action,offset+payrollActivityPageSize>=result.count&&{opacity:.4}]}>Berikutnya ›</Text></Pressable></View>}
  </>}
 </View>
}
const s=StyleSheet.create({surface:{padding:10,gap:8},row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},entry:{flexDirection:'row',gap:8,alignItems:'flex-start',borderTopWidth:1,borderColor:d.border,paddingTop:8,paddingBottom:3},bold:{fontSize:12,fontWeight:'800',color:d.text},muted:{fontSize:11,color:d.muted,lineHeight:16},action:{color:d.text,fontSize:12,fontWeight:'800',paddingVertical:8}});
