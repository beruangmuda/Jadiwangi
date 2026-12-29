import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View} from 'react-native';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {detailColors as d} from './detailTheme';
import {formatReportDate} from './expenseReport';
import {ownerArchiveNoteDetail,type Connection} from './supabase';
import type {UnifiedArchiveNote} from './unifiedPeriod';
import type {ArchiveNoteDetail} from './archivePeriod';
const pink='#F6ACD2',qty=(n:number)=>new Intl.NumberFormat('id-ID',{maximumFractionDigits:3}).format(n);
function Row({label,value}:{label:string;value:string}){return <View style={s.row}><Text style={[s.small,{flex:1}]}>{label}</Text><Text style={[s.value,{textAlign:'right',flexShrink:1}]}>{value}</Text></View>}
export function ArchiveUnifiedRow({note,expanded,onToggle,connection,outletId,start,end,finance}:{note:UnifiedArchiveNote;expanded:boolean;onToggle:()=>void;connection?:Connection;outletId?:string;start:string;end:string;finance:boolean}){
 const [data,setData]=useState<ArchiveNoteDetail|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{if(!expanded||!connection||!outletId)return;let active=true;setError('');void ownerArchiveNoteDetail(connection,outletId,start,end,note.key).then(v=>{if(active)setData(v)}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Rincian belum dimuat.')});return()=>{active=false}},[expanded,connection?.endpoint,connection?.token,outletId,start,end,note.key,retry]);
 const status=note.outstanding>0?(note.paid>0?'Sebagian · Tunai':'Belum lunas'):'Lunas'+(note.reportMethod?' · Tunai':'');
 return <View style={s.block}><Pressable accessibilityRole="button" accessibilityLabel={'Buka nota '+note.number} accessibilityState={{expanded}} onPress={onToggle} style={s.row}><View style={{flex:1,minWidth:0,gap:3}}><Text style={s.value}>{note.customer}</Text><Text style={s.small}>{note.number}</Text><Text style={s.small}>{formatReportDate(note.day)}</Text></View><View style={{alignItems:'flex-end',gap:3,maxWidth:'48%'}}><Text numberOfLines={1} adjustsFontSizeToFit style={[s.value,{fontSize:15}]}>{rp(finance?note.paid:note.net)}</Text><Text style={{fontSize:12,color:note.outstanding>0?d.danger:c.positive}}>{status} {expanded?'⌃':'⌄'}</Text></View></Pressable>
 {expanded&&<View style={{gap:6,borderTopWidth:1,borderTopColor:d.border,paddingTop:8}}>{!data&&!error&&<ActivityIndicator color={pink}/>}
 {!!error&&<Pressable accessibilityRole="button" onPress={()=>setRetry(v=>v+1)}><Text style={[s.small,{color:d.danger}]}>{error} · Coba lagi</Text></Pressable>}
 {data&&<>{data.items.map((i,j)=><Row key={j} label={i.label} value={qty(i.quantity)+' '+i.unit}/>)}<Row label="Tagihan awal" value={rp(data.billed)}/>{data.discount>0&&<Row label="Diskon" value={rp(data.discount)}/>}<Row label="Total nota" value={rp(data.net)}/><Row label="Sudah dibayar tercatat" value={rp(data.paid)}/><Row label="Sisa tercatat" value={rp(data.outstanding)}/>{note.reportMethod&&<><Row label="Metode laporan" value="Tunai"/><Row label="Tanggal pencatatan" value={formatReportDate(note.reportDay)}/></>}<Text style={s.small}>Nota lama: metode/tanggal bayar asli tidak tersedia. Mengikuti aturan Owner: Tunai pada tanggal nota. Harga tiap item tidak tercatat.</Text></>}</View>}
 </View>
}
const s=StyleSheet.create({block:{gap:6,borderWidth:1,borderColor:d.border,borderRadius:11,padding:10,backgroundColor:d.fill},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},value:{fontSize:13,color:d.text,fontWeight:'800'},small:{fontSize:12,color:d.muted,lineHeight:17}});
