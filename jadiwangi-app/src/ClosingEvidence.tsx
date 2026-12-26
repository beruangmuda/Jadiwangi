import React,{useEffect,useState,useRef} from 'react';
import {ActivityIndicator,Image,Modal,Pressable,ScrollView,StyleSheet,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {posOwnerEvidence,type Connection} from './supabase';
import {evidenceAvailable,type ClosingExpense} from './closingEvidence';
import {formatReportDate} from './expenseReport';
import {detailColors as d,detailSurface} from './detailTheme';
const accent='#F6ACD2';
const PAGE=8;
function ProofRow({row,connection,showDate=false}:{row:ClosingExpense;connection:Connection;showDate?:boolean}){
 const available=evidenceAvailable(row);
 const [uri,setUri]=useState(''),[loading,setLoading]=useState(false),[error,setError]=useState(false),[open,setOpen]=useState(false),[retry,setRetry]=useState(0);
 const signedAt=useRef(0);
 const path=row.evidence?.storagePath??'';
 useEffect(()=>{
  let active=true;setUri('');setError(false);setLoading(false);
  if(!available||!path)return;
  setLoading(true);
  posOwnerEvidence(connection,path).then(url=>{if(active){setUri(url);signedAt.current=Date.now()}}).catch(()=>{if(active)setError(true)}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false};
 },[connection.endpoint,connection.token,path,available,retry]);
 function zoom(){if(!evidenceAvailable(row))return;if(!uri||error||Date.now()-signedAt.current>240000){setRetry(x=>x+1);return}setOpen(true)}
 return <View style={s.entry}>
  <Pressable accessibilityRole="button" accessibilityLabel={'Lihat foto '+row.note} disabled={!available||loading} onPress={zoom} style={[s.thumb,s.detailThumb]}>
   {loading?<ActivityIndicator color={accent}/>:uri&&!error&&available?<Image source={{uri,cache:'default'}} resizeMode="contain" style={{width:60,height:60}} onError={()=>setError(true)}/>:<Text style={[s.tiny,s.detailTiny]}>{available?error?'Ulangi':'Foto':'—'}</Text>}
  </Pressable>
  <View style={{flex:1,minWidth:0,gap:4}}><Text style={[s.note,s.detailText]}>{row.note}</Text>{showDate&&<Text style={[s.tiny,s.detailTiny]}>{formatReportDate(row.date)}</Text>}<Text style={[s.tiny,s.detailTiny]}>{loading?'Memuat bukti…':!available?'Foto kedaluwarsa / tidak tersedia':error?'Ketuk untuk coba lagi':'Ketuk foto untuk perbesar'}</Text></View>
  <Text style={[s.amount,s.detailText]}>{rp(row.amount)}</Text>
  <Modal visible={open&&available} animationType="slide" transparent={false} onRequestClose={()=>setOpen(false)}>
   <SafeAreaView style={{flex:1,backgroundColor:c.paper}} edges={['top','bottom']}><ScrollView contentContainerStyle={{flexGrow:1,padding:16,gap:12}}><View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10}}><View style={{flex:1,minWidth:0}}><Text style={s.title}>{row.note}</Text><Text style={s.amount}>{rp(row.amount)}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Tutup foto" onPress={()=>setOpen(false)} style={s.close}><Text style={s.note}>Tutup</Text></Pressable></View>{!!uri&&open&&<Image accessibilityLabel="Bukti foto petty cash" source={{uri,cache:'default'}} resizeMode="contain" style={{width:'100%',height:'auto',aspectRatio:0.8,backgroundColor:c.input,borderRadius:12}} onError={()=>{setOpen(false);setError(true)}}/>}<Text style={s.tiny}>Foto terkompresi · hanya untuk pemeriksaan Owner.</Text></ScrollView></SafeAreaView>
  </Modal>
 </View>
}
export function ExpenseEvidenceRows({rows,connection,showDate=false}:{rows:ClosingExpense[];connection:Connection;showDate?:boolean}){
 const [limit,setLimit]=useState(PAGE);
 return <>{rows.length?rows.slice(0,limit).map(row=><ProofRow key={row.id} row={row} connection={connection} showDate={showDate}/>):<Text style={[s.tiny,s.detailTiny]}>Tidak ada belanja petty cash pada {showDate?'periode':'tanggal'} ini.</Text>}{rows.length>limit&&<Pressable accessibilityRole="button" onPress={()=>setLimit(n=>n+PAGE)} style={[s.close,s.detailThumbBorder]}><Text style={[s.note,s.detailText]}>Lihat {Math.min(PAGE,rows.length-limit)} lagi</Text></Pressable>}<Text style={[s.tiny,s.detailTiny]}>Foto tersedia maksimal 2 bulan. Nominal dan catatan tetap tersimpan.</Text></>;
}
export function ClosingEvidence({rows,connection}:{rows:ClosingExpense[];connection:Connection}){
 const [open,setOpen]=useState(false);
 return <View style={s.box}><Pressable accessibilityRole="button" accessibilityLabel="Bukti belanja petty cash" accessibilityState={{expanded:open}} style={s.heading} onPress={()=>setOpen(v=>!v)}><View style={{flex:1,minWidth:0,gap:3}}><Text style={s.title}>Bukti belanja petty cash</Text><Text style={s.tiny}>{rows.length} belanja · {rp(rows.reduce((total,row)=>total+row.amount,0))}</Text></View><Text style={{color:accent,fontWeight:'800',fontSize:18}}>{open?'⌄':'›'}</Text></Pressable>{open&&<View style={s.detailPanel}><ExpenseEvidenceRows rows={rows} connection={connection}/></View>}</View>
}
const s=StyleSheet.create({detailPanel:{...detailSurface,padding:10,gap:9},detailTiny:{color:d.muted},detailText:{color:d.text},detailThumb:{backgroundColor:d.fill,borderColor:d.border},detailThumbBorder:{borderColor:d.border},box:{gap:9,borderWidth:1,borderColor:c.border,backgroundColor:c.input,borderRadius:12,padding:12},heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,minHeight:44},title:{fontSize:14,fontWeight:'800',color:c.text},entry:{borderTopWidth:1,borderColor:d.border,paddingTop:9,flexDirection:'row',alignItems:'center',gap:9},thumb:{width:68,height:68,borderRadius:9,backgroundColor:c.surface,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:c.border,overflow:'hidden'},tiny:{fontSize:11,lineHeight:16,color:c.muted},note:{fontSize:13,fontWeight:'700',color:c.text},amount:{fontSize:12,fontWeight:'800',color:c.text,flexShrink:1,textAlign:'right'},close:{borderWidth:1,borderColor:c.border,borderRadius:9,padding:9,minHeight:44,justifyContent:'center',alignItems:'center'}});
