import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import type {Outlet} from './finance';
import {useJakartaDay} from './useJakartaDay';
import {ReportCalendar} from './ReportCalendar';
import {formatReportDate} from './expenseReport';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {posOwnerAdmin,posOwnerCommand,posOwnerShiftReports,type Connection} from './supabase';
import {ClosingEvidence} from './ClosingEvidence';
import {ShiftClosingSummary} from './ShiftClosingSummary';
import type {ShiftClosing} from './shiftClosing';
import {expensesForClosing,type ClosingExpense} from './closingEvidence';
const accent='#F6ACD2';
type Totals={turnover:number;income:number;cash:number;qris:number;transactions:number;kg:number;pcs:number;meters:number;pettySpent:number;pettyBalance:number};
type Closing={outletId:string;day:string;closedAt:string;revision:number;totals:Totals};
type Result={role:string;closings:Closing[];expenses:ClosingExpense[]};
const qty=(n:number)=>new Intl.NumberFormat('id-ID',{maximumFractionDigits:3}).format(n);
const amount=(n:number|undefined)=>typeof n==='number'&&Number.isFinite(n)?rp(n):'—';
const number=(n:number|undefined,unit='')=>typeof n==='number'&&Number.isFinite(n)?qty(n)+unit:'—';
const errorText=(e:unknown)=>e instanceof Error?e.message:'Closing gagal dimuat. Coba lagi.';
function Btn({label,onPress,disabled=false,primary=false,accessibilityLabel}:{label:string;onPress:()=>void;disabled?:boolean;primary?:boolean;accessibilityLabel?:string}){return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel??label} accessibilityState={{disabled}} disabled={disabled} onPress={onPress} style={[s.button,primary&&{backgroundColor:accent,borderColor:accent},disabled&&{opacity:.45}]}><Text style={[s.btn,primary&&{color:'#321C34'}]}>{label}</Text></Pressable>}
function Row({label,value}:{label:string;value:string}){return <View style={s.row}><Text style={[s.muted,{flex:1}]}>{label}</Text><Text style={[s.value,{textAlign:'right',flexShrink:1}]}>{value}</Text></View>}
export function ClosingReport({connection,outlet,demo,refreshKey}:{connection?:Connection;outlet?:Outlet;demo:boolean;refreshKey?:string}){
 const today=useJakartaDay(),[date,setDate]=useState(today),[calendar,setCalendar]=useState(false),[loaded,setLoaded]=useState<{outletId:string;rows:Closing[];expenses:ClosingExpense[]}|null>(null),[retry,setRetry]=useState(0),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[editing,setEditing]=useState(false),[reason,setReason]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [snapshot,setSnapshot]=useState<{scope:string;data:ShiftClosing[]|null;error:string;loading:boolean}|null>(null);
 const [dailyOpen,setDailyOpen]=useState(false);
 const serial=useRef(0),alive=useRef(true),writeLock=useRef(false),previousToday=useRef(today);
 useEffect(()=>{if(previousToday.current!==today){const prior=previousToday.current;previousToday.current=today;setDate(d=>d===prior?today:d)}},[today]);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 useEffect(()=>{
  if(!connection||!outlet||demo||writeLock.current)return;
  let active=true;const ticket=++serial.current;setLoading(true);setError('');
  (async()=>{try{const r=await posOwnerCommand<Result>(connection,outlet.id,'get');if(r.role!=='owner'||!Array.isArray(r.closings)||!Array.isArray(r.expenses))throw Error('Akses laporan closing khusus Owner.');if(active&&ticket===serial.current)setLoaded({outletId:outlet.id,rows:r.closings.filter(x=>x.outletId===outlet.id),expenses:r.expenses.filter(x=>x.outletId===outlet.id)})}catch(e){if(active&&ticket===serial.current)setError(errorText(e))}finally{if(active&&ticket===serial.current)setLoading(false)}})();
  return()=>{active=false};
 },[connection?.endpoint,connection?.token,outlet?.id,demo,refreshKey,retry,today]);
 const current=loaded?.outletId===outlet?.id?loaded:null,closing=current?.rows.find(x=>x.day===date);
 const scope=(outlet?.id??'')+'|'+date,savedSnapshot=snapshot?.scope===scope?snapshot:null;
 useEffect(()=>{
  if(!connection||!outlet||demo||writeLock.current)return;
  let active=true;
  setSnapshot(prev=>({scope,data:prev?.scope===scope?prev.data:null,error:'',loading:true}));
  void posOwnerShiftReports(connection,outlet.id,date).then(data=>{if(active)setSnapshot({scope,data,error:'',loading:false})})
   .catch(e=>{if(active)setSnapshot(prev=>({scope,data:prev?.scope===scope?prev.data:null,error:errorText(e),loading:false}))});
  return()=>{active=false};
 },[connection?.endpoint,connection?.token,outlet?.id,date,closing?.revision,closing?.day,demo,refreshKey,retry,today]);

 function choose(iso:string){setDate(iso);setDailyOpen(false);setCalendar(false);setEditing(false);setReason('');setNotice('')}
 async function reconcile(){if(!connection||!outlet||demo||!closing||reason.trim().length<3||writeLock.current)return;writeLock.current=true;++serial.current;setSaving(true);setLoading(false);setError('');setNotice('');let ok=false;try{await posOwnerAdmin(connection,outlet.id,'reclose',{day:closing.day,reason:reason.trim()});ok=true;if(alive.current){setEditing(false);setReason('');setNotice('Rekonsiliasi tersimpan dalam riwayat aktivitas.')}}catch(e){if(alive.current)setError(errorText(e))}finally{writeLock.current=false;if(alive.current){setSaving(false);if(ok)setRetry(x=>x+1)}}}
 if(!connection||!outlet||demo)return <Text style={s.muted}>Pilih outlet terhubung.</Text>;
 return <View style={{gap:10}}><Text style={s.muted}>{outlet.name} · WIB</Text><Btn label={formatReportDate(date)+' ▦'} accessibilityLabel="Pilih tanggal closing" disabled={saving} onPress={()=>setCalendar(true)}/><ReportCalendar visible={calendar} target="start" start={date} end={date} today={today} onSelect={choose} onClose={()=>setCalendar(false)}/><Btn label={loading?'Memuat…':'Muat ulang Closing'} disabled={loading||saving} onPress={()=>setRetry(x=>x+1)}/>
 {!!error&&<Text accessibilityRole="alert" style={{color:c.danger}}>{current?'Data terakhir · ':''}{error}</Text>}{!!notice&&<Text accessibilityLiveRegion="polite" style={{color:c.positive}}>{notice}</Text>}
 {loading&&!current?<ActivityIndicator color={accent}/>:null}
 {savedSnapshot?.data?.map(shift=><ShiftClosingSummary key={shift.shiftId} shift={shift} connection={connection}/>)}
 {(!savedSnapshot||savedSnapshot.loading)&&!savedSnapshot?.data&&<ActivityIndicator color={accent}/>}
 {!!savedSnapshot?.error&&<Text accessibilityRole="alert" style={{color:c.danger,fontSize:12}}>Rincian shift belum dapat dimuat.</Text>}
 {savedSnapshot&&!savedSnapshot.loading&&!savedSnapshot.error&&savedSnapshot.data?.length===0&&<Text style={s.muted}>Belum ada riwayat shift pada tanggal ini.</Text>}
 {current&&(closing?<>
  <Btn label={'Rekap outlet harian '+(dailyOpen?'⌃':'⌄')} onPress={()=>setDailyOpen(v=>!v)}/>{dailyOpen&&<View style={s.block}><Text style={s.muted}>Omzet</Text><Text style={s.big}>{amount(closing.totals.turnover)}</Text><Text style={s.muted}>Pemasukan</Text><Text style={s.big}>{amount(closing.totals.income)}</Text><Row label="Tunai" value={amount(closing.totals.cash)}/><Row label="QRIS" value={amount(closing.totals.qris)}/><Row label="Jumlah transaksi" value={number(closing.totals.transactions)}/><Row label="Kiloan aktual" value={number(closing.totals.kg,' kg')}/><Row label="Satuan" value={number(closing.totals.pcs,' pcs')}/><Row label="Meter" value={number(closing.totals.meters,' m')}/><Row label="Belanja petty cash" value={amount(closing.totals.pettySpent)}/><Row label="Sisa petty cash" value={amount(closing.totals.pettyBalance)}/><Text style={s.muted}>Closing tersimpan · revisi {closing.revision}</Text>
 {!editing?<Btn label="Rekonsiliasi closing" disabled={saving||loading} onPress={()=>{setEditing(true);setReason('');setNotice('');setError('')}}/>:<View style={{gap:8}}><Text style={s.value}>Rekonsiliasi closing</Text><Text style={s.muted}>Hitung ulang closing · alasan wajib.</Text><TextInput accessibilityLabel="Alasan rekonsiliasi" placeholder="Alasan koreksi" placeholderTextColor={c.muted} value={reason} onChangeText={setReason} multiline editable={!saving} style={s.input}/><Btn primary label={saving?'Menyimpan…':'Konfirmasi rekonsiliasi'} disabled={saving||reason.trim().length<3} onPress={()=>void reconcile()}/><Btn label="Batal" disabled={saving} onPress={()=>{setEditing(false);setReason('')}}/></View>}</View>}</>:<Text style={s.muted}>Belum ada closing pada tanggal ini.</Text>)}
 {current&&<ClosingEvidence key={outlet.id+'|'+date} connection={connection} rows={expensesForClosing(current.expenses,outlet.id,date)}/>}
 </View>;
}
const s=StyleSheet.create({muted:{fontSize:12,color:c.muted,lineHeight:18},value:{fontSize:13,color:c.text,fontWeight:'800'},big:{color:accent,fontSize:27,fontWeight:'900'},row:{flexDirection:'row',gap:8,alignItems:'center',justifyContent:'space-between'},block:{backgroundColor:c.input,borderRadius:12,padding:12,gap:8,borderWidth:1,borderColor:c.border},button:{minHeight:44,alignItems:'center',justifyContent:'center',padding:10,backgroundColor:'#251C3A',borderWidth:1,borderColor:'#65518C',borderRadius:9},btn:{color:'#DDCCFF',fontSize:13,fontWeight:'800'},input:{backgroundColor:c.surface,color:c.text,borderColor:c.border,borderWidth:1,borderRadius:9,minHeight:76,padding:10,textAlignVertical:'top'}});
