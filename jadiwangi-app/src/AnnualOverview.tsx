import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View,useWindowDimensions} from 'react-native';
import {annualBusinessSummary} from './annualReport';
import {jakartaMonth,type Book} from './data';
import type {LedgerEntry,Outlet} from './finance';
import type {MonthlyReport} from './ReportScreen';
import {formatPayrollRupiah as rp,payrollColors as c} from './PayrollScreen';
type Props={year:number;onYearChange:(year:number)=>void;outlet?:Outlet;months:MonthlyReport[];book:Book;demo:boolean;refreshKey:string;load?:(outletId:string,start:string,end:string)=>Promise<LedgerEntry[]>};
const pink='#F6ACD2';
export function AnnualOverview({year,onYearChange,outlet,months,book,demo,refreshKey,load}:Props){
 const currentMonth=jakartaMonth(),currentYear=Number(currentMonth.slice(0,4)),scope=outlet?.id+'|'+year,width=useWindowDimensions().width,wide=width>=780,narrow=width<365;
 const [result,setResult]=useState<{scope:string;rows:LedgerEntry[]}|null>(null),[error,setError]=useState<{scope:string;message:string}|null>(null),[loading,setLoading]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{if(!outlet||demo||!load)return;let live=true;setLoading(true);setError(null);
  load(outlet.id,year+'-01-01',(year+1)+'-01-01').then(rows=>{if(live)setResult({scope,rows})}).catch(e=>{if(live)setError({scope,message:e instanceof Error?e.message:'Ringkasan belum dapat dimuat.'})}).finally(()=>{if(live)setLoading(false)});
  return()=>{live=false};
 },[outlet?.id,year,demo,load,refreshKey,retry,scope]);
 const rows=demo?(book.ledger??[]):result?.scope===scope?result.rows:null,failed=error?.scope===scope?error.message:null;
 const report=outlet&&rows!==null?annualBusinessSummary(year,months,book.months,rows,currentMonth,book.summaries):null;
 const values=report?[{label:'Omzet',value:report.revenue},{label:'Pengeluaran total',value:report.expenses},{label:'Pendapatan bersih',value:report.net},{label:'Pendapatan setelah target sewa ruko',value:report.afterRent}]:[{label:'Omzet',value:null},{label:'Pengeluaran total',value:null},{label:'Pendapatan bersih',value:null},{label:'Pendapatan setelah target sewa ruko',value:null}];
 const move=(delta:number)=>onYearChange(year+delta);
 return <View style={s.card}>
  <View style={s.head}><View style={{flex:1,minWidth:0,gap:4}}><Text style={s.eyebrow}>RINGKASAN TAHUNAN</Text><Text accessibilityRole="header" style={s.title}>{year}</Text><Text style={s.muted}>{outlet?.name??'Belum ada outlet'}</Text></View><View style={s.nav}>
   <Pressable accessibilityRole="button" accessibilityLabel="Tahun ringkasan sebelumnya" disabled={year<=1900} style={[s.arrow,year<=1900&&s.disabled]} onPress={()=>move(-1)}><Text style={s.arrowText}>‹</Text></Pressable>
   <Pressable accessibilityRole="button" accessibilityLabel="Tahun ringkasan berikutnya" disabled={year>=currentYear} style={[s.arrow,year>=currentYear&&s.disabled]} onPress={()=>move(1)}><Text style={s.arrowText}>›</Text></Pressable>
  </View></View>
  <View style={[s.grid,wide&&{flexWrap:'nowrap'}]}>
   {values.map(({label,value},i)=><View key={label} style={[s.metric,wide?{flex:1}:{width:i===3||narrow?'100%':'48.5%'},i===3&&s.highlight,i===2&&!wide&&{width:'100%'}]}>
    <Text style={[s.label,i===3&&{color:'#F8DBEF'}]}>{label}</Text>
    <Text selectable={value!==null} style={[s.value,i<2&&!wide&&!narrow&&{fontSize:16},i===3&&s.bigValue,i===3&&{color:value===null?c.muted:value>0?c.positive:c.danger},value===null&&s.unavailable]}>{value===null?'—':rp(value)}</Text>
    {i===3&&report?.annualRent!=null&&<Text style={s.muted}>Target sewa {rp(report.annualRent)} / tahun</Text>}
    {i===3&&report&&report.annualRent===null&&<Text style={s.muted}>Isi target sewa di ringkasan bulanan.</Text>}
   </View>)}
  </View>
  {loading&&<View style={s.progress}><ActivityIndicator size="small" color={pink}/><Text style={s.muted}>{rows?'Memperbarui…':'Memuat transaksi tahun ini…'}</Text></View>}
  {failed&&<><Text accessibilityRole="alert" style={[s.muted,{color:c.danger}]}>{failed}{rows?' · Data terakhir ditampilkan.':''}</Text><Pressable accessibilityRole="button" onPress={()=>setRetry(v=>v+1)} style={s.retry}><Text style={s.label}>Muat ulang</Text></Pressable></>}
  {report&&<>{report.historicalMonths>0?<><Text style={s.muted}>{report.includedMonths}/{report.periodMonths} bulan ringkasan tercatat · {report.historicalMonths} bulan histori.</Text>{report.received!==null&&<Text style={s.muted}>Revenue diterima {rp(report.received)}. Pendapatan bersih = revenue − pengeluaran.</Text>}{report.pendingMonths>0&&<Text style={s.muted}>{report.pendingMonths} bulan transaksi belum lengkap, belum masuk subtotal. Lengkapi di Setelan.</Text>}</>:<Text style={s.muted}>{report.monthsRevenue}/{report.periodMonths} bulan omzet tercatat · {report.monthsPayrollComplete}/{report.periodMonths} bulan gaji lengkap.</Text>}{report.monthsWithData===0?<Text style={s.muted}>Belum ada data tahun ini.</Text>:report.net===null?<Text style={s.muted}>Lengkapi omzet dan gaji pada bulan yang sudah bertransaksi agar pendapatan bersih dapat dihitung.</Text>:<Text style={s.muted}>Berdasarkan ringkasan historis dan/atau transaksi lengkap. Pengeluaran tidak dihitung ganda.</Text>}</>}
 </View>;
}
const s=StyleSheet.create({card:{borderRadius:22,borderWidth:1.5,borderColor:'#8D507B',backgroundColor:'#251D32',padding:16,gap:12},head:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:12},eyebrow:{fontSize:11,color:pink,fontWeight:'800',letterSpacing:1.1},title:{fontSize:31,fontWeight:'800',color:c.text},muted:{fontSize:12,lineHeight:17,color:c.muted},nav:{flexDirection:'row',gap:6},arrow:{borderRadius:10,borderWidth:1,borderColor:'#69486B',backgroundColor:'#37263E',width:43,height:43,alignItems:'center',justifyContent:'center'},arrowText:{fontSize:24,fontWeight:'700',color:pink},disabled:{opacity:.4},grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:8},metric:{padding:12,backgroundColor:c.surface,borderRadius:14,borderWidth:1,borderColor:c.border,gap:6,minWidth:0},label:{fontSize:13,lineHeight:17,fontWeight:'700',color:c.text},value:{color:c.text,fontSize:21,fontWeight:'800',fontVariant:['tabular-nums']},bigValue:{fontSize:27},unavailable:{color:c.muted},highlight:{borderColor:'#A86797',backgroundColor:'#36263C'},progress:{flexDirection:'row',gap:8,alignItems:'center'},retry:{minHeight:40,borderRadius:10,borderColor:'#69486B',borderWidth:1,alignItems:'center',justifyContent:'center'}});
