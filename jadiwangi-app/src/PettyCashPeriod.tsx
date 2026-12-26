import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View} from 'react-native';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {posOwnerCommand,type Connection} from './supabase';
import {expensesForPeriod,type ClosingExpense} from './closingEvidence';
import {ExpenseEvidenceRows} from './ClosingEvidence';
import {detailColors as d,detailSurface} from './detailTheme';
const accent='#F6ACD2';
type Props={connection:Connection;outletId:string;start:string;end:string;total:number;refreshKey:string};
type Result={role:string;expenses:ClosingExpense[]};
// This section is outlet and date scoped. Fetch detail only on expansion,
// using the existing authenticated command; no top-up or ledger writes.
export function PettyCashPeriod({connection,outletId,start,end,total,refreshKey}:Props){
 const [open,setOpen]=useState(false),[rows,setRows]=useState<ClosingExpense[]|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!open)return;
  let active=true;setLoading(true);setError('');
  void (async()=>{try{
   const r=await posOwnerCommand<Result>(connection,outletId,'get');
   if(r.role!=='owner'||!Array.isArray(r.expenses))throw Error('Akses laporan petty cash khusus Owner.');
   const selected=expensesForPeriod(r.expenses,outletId,start,end);
   if(active)setRows(selected);
  }catch(e){if(active)setError(e instanceof Error?e.message:'Rincian petty cash gagal dimuat.')}
  finally{if(active)setLoading(false)}})();
  return()=>{active=false};
 },[connection.endpoint,connection.token,outletId,start,end,open,refreshKey,retry,total]);
 const detailTotal=rows?.reduce((sum,row)=>sum+row.amount,0);
 return <View style={s.block}>
  <Pressable accessibilityRole="button" accessibilityLabel="Penggunaan petty cash" accessibilityState={{expanded:open}} style={s.heading} onPress={()=>setOpen(v=>!v)}>
   <View style={{flex:1,minWidth:0,gap:3}}><Text style={s.title}>Penggunaan Petty Cash</Text><Text style={s.muted}>Belanja outlet pada periode ini</Text></View>
   <View style={{alignItems:'flex-end',gap:3}}><Text style={s.amount}>{rp(total)}</Text><Text style={{color:accent,fontWeight:'800',fontSize:18}}>{open?'⌃':'⌄'}</Text></View>
  </Pressable>
  {open&&<View style={s.detailPanel}>
   {loading&&<ActivityIndicator color={accent}/>}
   {!!error&&<View style={{gap:6}}><Text accessibilityRole="alert" style={{color:d.danger,fontSize:12}}>{rows?'Data terakhir · ':''}{error}</Text><Pressable accessibilityRole="button" onPress={()=>setRetry(v=>v+1)} style={s.retry}><Text style={[s.title,s.detailTitle]}>Muat ulang</Text></Pressable></View>}
   {rows&&<>{!loading&&!error&&detailTotal!==total&&<Text accessibilityRole="alert" style={[s.muted,s.detailMuted]}>Rincian {rp(detailTotal!)} belum cocok dengan total laporan. Data sedang diperbarui; periksa kembali.</Text>}<Text style={[s.muted,s.detailMuted]}>{rows.length} belanja · {rp(detailTotal!)}</Text><ExpenseEvidenceRows rows={rows} connection={connection} showDate/></>}
   <Text style={[s.muted,s.detailMuted]}>Hanya belanja aktual. Alokasi dana tidak dihitung sebagai pengeluaran baru.</Text>
  </View>}
 </View>;
}
const s=StyleSheet.create({detailPanel:{...detailSurface,padding:10,gap:9},detailMuted:{color:d.muted},detailTitle:{color:d.text},block:{gap:9,borderWidth:1,borderColor:c.border,backgroundColor:c.input,borderRadius:12,padding:12},heading:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,minHeight:44},title:{fontSize:14,fontWeight:'800',color:c.text},amount:{fontSize:15,fontWeight:'900',color:accent},muted:{fontSize:12,color:c.muted,lineHeight:17},retry:{minHeight:44,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:d.border,borderRadius:9,padding:8}});
