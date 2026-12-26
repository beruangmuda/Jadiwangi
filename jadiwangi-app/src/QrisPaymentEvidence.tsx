import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Image,Modal,Pressable,ScrollView,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {posOwnerQrisProof,posOwnerEvidence,type QrisProof,type Connection} from './supabase';
import {detailColors as d} from './detailTheme';
const accent='#F6ACD2';
const localDate=(s:string)=>new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Jakarta'}).format(new Date(s));
export function QrisPaymentEvidence({connection,outletId,orderId,expected=false}:{connection:Connection;outletId:string;orderId:string;expected?:boolean}){
 const [proof,setProof]=useState<QrisProof|null>(null),[uri,setUri]=useState(''),[loading,setLoading]=useState(true),[error,setError]=useState(false),[open,setOpen]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setProof(null);setUri('');setOpen(false);setError(false);setLoading(true);void(async()=>{
  try{const row=await posOwnerQrisProof(connection,outletId,orderId);if(!active)return;setProof(row);if(row?.storagePath&&Date.parse(row.expiresAt)>Date.now()){const url=await posOwnerEvidence(connection,row.storagePath);if(active)setUri(url)}}catch{if(active)setError(true)}finally{if(active)setLoading(false)}
 })();return()=>{active=false}},[outletId,orderId,connection.endpoint,connection.token,retry]);
 async function zoom(){if(!proof?.storagePath||Date.parse(proof.expiresAt)<=Date.now())return;setError(false);try{setUri(await posOwnerEvidence(connection,proof.storagePath));setOpen(true)}catch{setError(true)}}
 if(loading)return <View style={{alignItems:'center'}}><ActivityIndicator color={accent}/></View>;
 if(!proof&&!error&&!expected)return null;
 const available=!!proof?.storagePath&&Date.parse(proof.expiresAt)>Date.now();
 return <View style={{gap:7,borderTopWidth:1,borderColor:d.border,paddingTop:8}}>
  <Text style={{color:d.text,fontSize:13,fontWeight:'800'}}>Bukti QRIS Static</Text>
  {proof&&<View style={{flexDirection:'row',alignItems:'center',gap:10}}><Pressable accessibilityRole="button" accessibilityLabel="Perbesar foto bukti QRIS" disabled={!available} onPress={()=>void zoom()} style={{width:68,height:68,backgroundColor:d.fill,borderWidth:1,borderColor:d.border,borderRadius:9,overflow:'hidden',alignItems:'center',justifyContent:'center'}}>{uri&&available&&!error?<Image source={{uri}} style={{width:60,height:60}} resizeMode="contain" onError={()=>setError(true)}/>:<Text style={{color:d.muted,fontSize:11}}>{available?'Foto':'—'}</Text>}</Pressable>
  <View style={{flex:1,gap:4}}><Text style={{color:d.text,fontSize:13,fontWeight:'800'}}>{rp(proof.amount)}</Text><Text style={{color:d.muted,fontSize:12}}>{'Ref: '+proof.reference}</Text><Text style={{color:d.muted,fontSize:11}}>Dikonfirmasi pegawai · {localDate(proof.confirmedAt)} WIB</Text><Text style={{color:d.muted,fontSize:11}}>{available?'Ketuk untuk perbesar':'Foto tidak tersedia / kedaluwarsa'}</Text></View></View>}
  {!proof&&!error&&expected&&<Text style={{color:d.muted,fontSize:12}}>Foto bukti tidak ditemukan.</Text>}
  {error&&<Pressable accessibilityRole="button" onPress={()=>setRetry(x=>x+1)}><Text style={{color:accent,fontSize:12}}>Bukti belum dapat dimuat · Coba lagi</Text></Pressable>}
  <Modal visible={open&&available} animationType="slide" onRequestClose={()=>setOpen(false)}><SafeAreaView style={{flex:1,backgroundColor:c.paper}} edges={['top','bottom']}><ScrollView contentContainerStyle={{padding:16,gap:12}}><View style={{flexDirection:'row',justifyContent:'space-between',gap:10}}><Text style={{color:c.text,fontSize:17,fontWeight:'800'}}>Bukti QRIS Static</Text><Pressable accessibilityRole="button" onPress={()=>setOpen(false)}><Text style={{color:accent,fontWeight:'800'}}>Tutup</Text></Pressable></View>{open&&available&&uri&&<Image source={{uri}} resizeMode="contain" style={{width:'100%',height:420,backgroundColor:c.input,borderRadius:12}} onError={()=>{setOpen(false);setError(true)}}/>}<Text style={{color:c.muted,fontSize:12}}>Verifikasi manual pegawai.</Text></ScrollView></SafeAreaView></Modal>
 </View>
}
