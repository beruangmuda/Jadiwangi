import type {ReportCache} from './reportCache';
import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View} from 'react-native';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {detailColors as d,detailSurface} from './detailTheme';
import {posOwnerArchiveSummary,type Connection} from './supabase';
import type {ArchiveSummary} from './archiveSummary';
const pink='#F6ACD2';
const qty=(n:number)=>new Intl.NumberFormat('id-ID',{maximumFractionDigits:3}).format(n);
function Row({label,value}:{label:string;value:string}){return <View style={s.row}><Text style={[s.small,{flex:1}]}>{label}</Text><Text style={s.value}>{value}</Text></View>}
export function ArchiveSummaryReport({connection,outletId,start,end,kind,refreshKey,cache}:{cache?:ReportCache<ArchiveSummary>;connection:Connection;outletId:string;start:string;end:string;kind:'customers'|'products'|'transactions';refreshKey:string}){
 const [open,setOpen]=useState(false),[stored,setStored]=useState<{scope:string;data:ArchiveSummary}|null>(null),[status,setStatus]=useState<{scope:string;busy:boolean;error:boolean}|null>(null),[retry,setRetry]=useState(0),[details,setDetails]=useState(false);
 const scope=JSON.stringify([connection.endpoint,connection.token,outletId,start,end]),data=stored?.scope===scope?stored.data:cache?.get(scope)??null,state=status?.scope===scope?status:null;
 useEffect(()=>{if(!open)return;let live=true;setStatus({scope,busy:true,error:false});void posOwnerArchiveSummary(connection,outletId,start,end).then(data=>{if(live){cache?.set(scope,data);setStored({scope,data});setStatus({scope,busy:false,error:false})}}).catch(()=>{if(live)setStatus({scope,busy:false,error:true})});return()=>{live=false}},[open,scope,refreshKey,retry]);
 return <View style={s.card}>
 <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>setOpen(v=>!v)} style={[s.row,{minHeight:44}]}><Text style={s.title}>Arsip nota lama</Text><Text style={{color:pink,fontSize:20}}>{open?'⌃':'⌄'}</Text></Pressable>
 {open&&<>
 {!data&&(!state||state.busy)&&<ActivityIndicator color={pink}/>}
 {state?.error&&<Pressable accessibilityRole="button" onPress={()=>setRetry(v=>v+1)}><Text accessibilityRole="alert" style={{color:c.danger,fontSize:12}}>{data?'Data terakhir · ':''}Arsip belum dapat dimuat · Coba lagi</Text></Pressable>}
 {data&&(data.coverage.months===0?<Text style={s.caption}>Belum ada arsip nota untuk periode ini.</Text>:<View style={[detailSurface,{padding:10,gap:8}]}>
 <Text style={s.small}>{data.coverage.months} bulan tercatat · {data.coverage.firstMonth} – {data.coverage.lastMonth}</Text>
 {kind==='customers'?<>
 <Row label="Pelanggan terhubung (WA)" value={qty(data.totals.customers)}/><Row label="Pelanggan berulang" value={qty(data.customerStats.repeatCustomers)}/><Row label="Pelanggan sekali order" value={qty(data.customerStats.oneTimeCustomers)}/><Row label="Pelanggan loyal sepanjang histori" value={qty(data.customerStats.lifetimeLoyalCustomers)}/><Row label="Order tanpa WA terhubung" value={qty(data.totals.unlinkedOrders)}/>
 </>:kind==='products'?<><Row label="Kiloan aktual" value={qty(data.totals.kg)+' kg'}/><Row label="Satuan" value={qty(data.totals.pcs)+' pcs'}/><Row label="Meter" value={qty(data.totals.meters)+' m'}/></>:<>
 <Row label="Jumlah order" value={qty(data.totals.orders)}/><Row label="Nominal netto order" value={rp(data.totals.net)}/><Row label="Pembayaran tercatat" value={rp(data.totals.received)}/><Row label="Belum dibayar tercatat" value={rp(data.totals.outstanding)}/><Row label="Kiloan" value={qty(data.totals.kg)+' kg'}/><Row label="Satuan" value={qty(data.totals.pcs)+' pcs'}/><Row label="Meter" value={qty(data.totals.meters)+' m'}/>
 </>}
 {kind!=='transactions'&&<Pressable accessibilityRole="button" accessibilityState={{expanded:details}} onPress={()=>setDetails(v=>!v)} style={[s.row,{borderTopWidth:1,borderColor:d.border,paddingTop:8,minHeight:44}]}><Text style={s.value}>{kind==='customers'?'Top pelanggan arsip':'Top produk arsip'}</Text><Text style={{color:pink,fontSize:18}}>{details?'⌃':'⌄'}</Text></Pressable>}
 {kind==='customers'&&details&&data.topCustomers.map((x,i)=><View key={i} style={[s.row,{borderBottomWidth:1,borderColor:d.border,paddingVertical:5}]}><View style={{flex:1, gap:2}}><Text style={s.value}>{i+1}. {x.name}</Text><Text style={s.small}>WA •••• {x.lastFour} · {qty(x.orders)} order</Text></View><Text style={s.value}>{rp(x.net)}</Text></View>)}
 {kind==='products'&&details&&data.topProducts.map((x,i)=><View key={i} style={[s.row,{borderBottomWidth:1,borderColor:d.border,paddingVertical:5}]}><View style={{flex:1,gap:2}}><Text style={s.value}>{i+1}. {x.label}</Text><Text style={s.small}>{qty(x.orders)} order</Text></View><Text style={s.value}>{qty(x.quantity)} {x.unit}</Text></View>)}
 <Text style={s.small}>Arsip terpisah dari POS dan ringkasan historis.</Text>
 </View>)}
 </>}
 </View>;
}
const s=StyleSheet.create({card:{borderWidth:1,borderColor:c.border,borderRadius:11,backgroundColor:c.input,padding:10,gap:9},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},title:{fontSize:14,fontWeight:'800',color:c.text},caption:{fontSize:12,color:c.muted},small:{fontSize:12,color:d.muted},value:{fontSize:13,fontWeight:'800',color:d.text,flexShrink:1}});
