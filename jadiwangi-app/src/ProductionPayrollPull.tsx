import {useEffect,useState,useRef} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View} from 'react-native';
import {posOwnerProduction,posOwnerProductionRange,posOwnerLinkWorker,type Connection,type ProductionMonth,type ProductionRange,type ProductionWorker} from './supabase';
import {detailColors as d,detailSurface} from './detailTheme';
const c={surface:'#111524',input:'#0C101B',border:'#2A3148',text:'#F6F8FF',muted:'#A0ACC6',pink:'#F6ACD2',danger:'#FF829D'};
const fmt=(v:number)=>v.toLocaleString('id-ID',{maximumFractionDigits:3});
const key=(s:string)=>s.trim().toLowerCase().replace(/\s+/g,' ');
type Props={connection:Connection;outletId:string;month:string;range?:{start:string;end:string};employee?:string;disabled?:boolean;onApply?:(worker:ProductionWorker)=>void};
export function ProductionPayrollPull({connection,outletId,month,range,employee,disabled,onApply}:Props){
 const [open,setOpen]=useState(true),[data,setData]=useState<ProductionMonth|ProductionRange|null>(null),[chosen,setChosen]=useState(''),[chooseOpen,setChooseOpen]=useState(false),[listOpen,setListOpen]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const scope=useRef('');const scopeKey=outletId+'|'+(range?range.start+'|'+range.end:month)+'|'+key(employee??'');scope.current=scopeKey;
 const linked=employee?data?.workers.find(w=>w.employeeKey===key(employee??'')):undefined;
 useEffect(()=>{if(!open)return;let active=true;setData(null);setError('');setBusy(true);setChosen('');setChooseOpen(false);
  (range?posOwnerProductionRange(connection,outletId,range.start,range.end):posOwnerProduction(connection,outletId,month)).then(r=>{if(active)setData(r)}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Data pekerjaan belum tersedia.')}).finally(()=>{if(active)setBusy(false)});
  return()=>{active=false};
 },[open,outletId,month,employee,connection.endpoint,connection.token,range?.start,range?.end,retry]);
 async function connect(){
  if(busy||disabled||!chosen||!employee)return;const id=scopeKey;setBusy(true);setError('');
  try{await posOwnerLinkWorker(connection,outletId,employee,chosen);if(scope.current===id){setChooseOpen(false);setChosen('');setRetry(v=>v+1)}}
  catch(e){if(scope.current===id)setError(e instanceof Error&&e.message.includes('WORKER_ALREADY_LINKED')?'Akun sudah terhubung dengan pegawai lain.':'Hubungan akun belum tersimpan.')}
  finally{if(scope.current===id)setBusy(false)}
 }
 const candidates=(data?.workers??[]).filter(w=>!w.employeeKey||w.employeeKey===key(employee??''));
 function rows(w:ProductionWorker){return <View style={{gap:6}}>{[['Cuci kiloan',fmt(w.washingKg)+' kg'],['Setrika',fmt(w.ironingKg)+' kg'],['Cuci satuan',fmt(w.washingPieces)+' pcs']].map(([label,value])=><View key={label} style={s.row}><Text style={[s.muted,{color:d.muted}]}>{label}</Text><Text style={[s.bold,{color:d.text}]}>{value}</Text></View>)}</View>}
 return <View style={s.card}>
  <Pressable accessibilityRole="button" accessibilityLabel="Produktivitas POS" accessibilityState={{expanded:open}} onPress={()=>setOpen(v=>!v)} style={s.row}><View style={{flex:1,gap:3}}><Text style={s.title}>Produktivitas POS</Text><Text style={s.muted}>{range?'Rekap pekerjaan selesai pada rentang tanggal.':'Tarik hasil kerja pegawai ke gaji.'}</Text></View><Text style={{color:c.pink,fontSize:20}}>{open?'⌃':'⌄'}</Text></Pressable>
  {open&&<>{busy&&<ActivityIndicator color={c.pink}/>}
   {!!error&&<><Text accessibilityRole="alert" style={{color:c.danger,fontSize:12}}>{error}</Text><Pressable onPress={()=>setRetry(v=>v+1)} style={s.button}><Text style={[s.bold,{color:d.text}]}>Muat ulang</Text></Pressable></>}
   {data&&<>{linked?<View style={[s.box,detailSurface]}><Text style={[s.bold,{color:d.text}]}>Akun POS: {linked.label}</Text>{rows(linked)}<Text style={[s.muted,{color:d.muted}]}>{linked.jobs} proses selesai · berat fisik aktual</Text>
     {!range&&<Pressable accessibilityRole="button" disabled={busy||disabled||!onApply||linked.jobs===0} onPress={()=>onApply?.(linked)} style={[s.button,{backgroundColor:c.pink},(busy||disabled||!onApply||linked.jobs===0)&&{opacity:.45}]}><Text style={{color:'#18111C',fontWeight:'800',textAlign:'center'}}>Tarik data POS ke gaji</Text></Pressable>}
    </View>:employee?<View style={[s.box,detailSurface]}><Text style={[s.bold,{color:d.text}]}>Hubungkan akun POS untuk {employee}</Text><Text style={[s.muted,{color:d.muted}]}>Pilih akun yang benar satu kali agar hasil kerja tidak salah pegawai.</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Pilih akun pegawai POS" onPress={()=>setChooseOpen(v=>!v)} style={s.button}><Text style={[s.bold,{color:d.text}]}>{candidates.find(w=>w.actorId===chosen)?.label??'Pilih akun POS'} {chooseOpen?'⌃':'⌄'}</Text></Pressable>
    {chooseOpen&&<View style={{gap:4}}>{candidates.length?candidates.map(w=><Pressable key={w.actorId} onPress={()=>{setChosen(w.actorId);setChooseOpen(false)}} style={s.button}><Text style={[s.bold,{color:d.text}]}>{w.label}</Text><Text style={[s.muted,{color:d.muted}]}>{fmt(w.washingKg)} kg cuci · {fmt(w.ironingKg)} kg setrika</Text></Pressable>):<Text style={[s.muted,{color:d.muted}]}>Belum ada akun tersedia. Buat akun melalui Kelola POS.</Text>}</View>}
    <Pressable accessibilityRole="button" disabled={busy||disabled||!chosen} onPress={()=>void connect()} style={[s.button,(!chosen||busy||disabled)&&{opacity:.4}]}><Text style={[s.bold,{color:d.text}]}>Hubungkan akun</Text></Pressable></View>:<Text style={[s.muted,{color:d.muted}]}>Tambahkan profil pegawai di Setelan untuk menghubungkan akun POS ke slip gaji.</Text>}
   {data.unassigned.jobs>0&&<Text style={{color:c.danger,fontSize:12}}>Ada {data.unassigned.jobs} proses lama belum teratribusi. Tidak dimasukkan ke gaji pegawai.</Text>}
   <Pressable accessibilityRole="button" accessibilityState={{expanded:listOpen}} onPress={()=>setListOpen(v=>!v)} style={s.row}><Text style={[s.bold,{color:d.text}]}>Rekap seluruh akun POS</Text><Text style={{color:c.pink}}>{listOpen?'⌃':'⌄'}</Text></Pressable>
   {listOpen&&data.workers.map(w=><View key={w.actorId} style={[s.box,detailSurface]}><Text style={[s.bold,{color:d.text}]}>{w.label}</Text>{rows(w)}</View>)}
   <Text style={[s.muted,{color:d.muted}]}>{range?'Untuk menarik hasil kerja ke slip gaji, pilih Bulanan.':'Pekerjaan selesai pada periode terpilih. Tarik data membuka slip gaji untuk diperiksa dan disimpan.'}</Text>
  </>}</>}
 </View>
}
const s=StyleSheet.create({card:{gap:10,padding:12,borderRadius:14,borderWidth:1,borderColor:c.border,backgroundColor:c.surface},box:{gap:9,borderRadius:10,padding:10,borderWidth:1,borderColor:c.border,backgroundColor:c.input},row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},title:{fontWeight:'800',fontSize:16,color:c.text},bold:{fontWeight:'800',fontSize:13,color:c.text},muted:{fontSize:12,lineHeight:17,color:c.muted},button:{borderRadius:10,padding:10,borderWidth:1,borderColor:c.border,minHeight:44,justifyContent:'center',gap:2}});
