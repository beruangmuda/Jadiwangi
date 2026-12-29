import React,{useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,View} from 'react-native';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {detailColors as d,detailSurface} from './detailTheme';
import {formatReportDate} from './expenseReport';
import {ownerArchivePeriod,ownerArchiveNoteDetail,type Connection} from './supabase';
import {archivePageSize,type ArchivePeriod,type ArchivePeriodNote,type ArchiveNoteDetail} from './archivePeriod';
const pink='#F6ACD2',qty=(n:number)=>new Intl.NumberFormat('id-ID',{maximumFractionDigits:3}).format(n);
function Action({label,onPress,disabled=false}:{label:string;onPress:()=>void;disabled?:boolean}){return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.action,disabled&&{opacity:.4}]}><Text style={s.actionText}>{label}</Text></Pressable>}
function Line({label,value}:{label:string;value:string}){return <View style={s.row}><Text style={[s.small,{flex:1}]}>{label}</Text><Text style={[s.value,{textAlign:'right'}]}>{value}</Text></View>}
function NoteDetail({connection,outletId,start,end,note}:{connection:Connection;outletId:string;start:string;end:string;note:ArchivePeriodNote}){
 const [data,setData]=useState<ArchiveNoteDetail|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setError('');void ownerArchiveNoteDetail(connection,outletId,start,end,note.key).then(v=>{if(active)setData(v)}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Rincian arsip belum dimuat.')});return()=>{active=false}},[connection.endpoint,connection.token,outletId,start,end,note.key,retry]);
 return <View style={{borderTopWidth:1,borderTopColor:d.border,paddingTop:8,gap:6}}>{!data&&!error&&<ActivityIndicator color={pink}/>}{!!error&&<><Text style={[s.small,{color:d.danger}]}>{error}</Text><Action label="Muat ulang" onPress={()=>setRetry(v=>v+1)}/></>}
 {data&&<>{data.items.length?data.items.map((i,j)=><Line key={j} label={i.label} value={qty(i.quantity)+' '+i.unit}/>):<Text style={s.small}>Rincian layanan tidak tercatat.</Text>}
 <Line label="Tagihan awal" value={rp(data.billed)}/>{data.discount>0&&<Line label="Diskon" value={rp(data.discount)}/>}<Line label="Total nota" value={rp(data.net)}/><Line label="Pembayaran tercatat" value={rp(data.paid)}/><Line label="Sisa tercatat" value={rp(data.outstanding)}/><Text style={s.small}>Harga tiap item, tanggal dan metode bayar tidak tercatat pada arsip.</Text></>}
 </View>
}
export function ArchivePeriodReport({connection,outletId,summary,finance,refreshKey}:{connection:Connection;outletId:string;summary:ArchivePeriod;finance:boolean;refreshKey:string}){
 const [open,setOpen]=useState(false),[offset,setOffset]=useState(0),[result,setResult]=useState<ArchivePeriod|null>(null),[selected,setSelected]=useState<string|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[retry,setRetry]=useState(0);
 const data=result?.start===summary.start&&result.end===summary.end&&result.offset===offset&&result.outletId===outletId?result:null;
 useEffect(()=>{if(!open)return;let active=true;setError('');setBusy(true);void ownerArchivePeriod(connection,outletId,summary.start,summary.end,offset).then(v=>{if(active){setResult(v);if(offset>0&&offset>=v.count)setOffset(Math.max(0,Math.floor((v.count-1)/archivePageSize)*archivePageSize))}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Nota arsip gagal dimuat.')}).finally(()=>{if(active)setBusy(false)});return()=>{active=false}},[open,connection.endpoint,connection.token,outletId,summary.start,summary.end,summary.checkedAt,offset,retry,refreshKey]);
 if(!summary.count&&!summary.withheld)return null;
 return <View style={s.card}><View style={s.row}><Text style={s.title}>Arsip Nota Lama</Text><Text style={s.caption}>{qty(summary.count)} nota</Text></View>
 <Text style={s.caption}>Tanggal nota · bukan tanggal pembayaran POS</Text>
 {finance&&<View style={[detailSurface,{padding:10,gap:6}]}><Line label="Omzet arsip" value={rp(summary.turnover)}/><Line label="Pembayaran tercatat arsip" value={rp(summary.paid)}/><Line label="Belum dibayar tercatat" value={rp(summary.outstanding)}/><Text style={s.small}>Metode dan tanggal pembayaran arsip tidak tersedia; tidak masuk filter QRIS/Tunai/Link Aja.</Text></View>}
 {!!summary.withheld&&<Text style={{color:c.danger,fontSize:12}}>{qty(summary.withheld)} nota overlap dengan POS, ditahan sampai rekonsiliasi.</Text>}
 {summary.count>0&&<><Pressable accessibilityRole="button" accessibilityLabel="Detail nota arsip" accessibilityState={{expanded:open}} onPress={()=>{setOpen(v=>!v);setSelected(null)}} style={s.row}><Text style={s.actionText}>Detail nota arsip</Text><Text style={s.actionText}>{open?'⌃':'⌄'}</Text></Pressable>
 {open&&<View style={[detailSurface,{padding:9,gap:8}]}>{!data&&!error&&<ActivityIndicator color={pink}/>} {!!error&&<><Text style={[s.small,{color:d.danger}]}>{error}</Text><Action label="Muat ulang nota" onPress={()=>setRetry(v=>v+1)}/></>}
 {data&&<>{data.count!==summary.count&&<Text style={s.small}>Data berubah sejak rekap dimuat.</Text>}
 {data.notes.map(note=><View key={note.key} style={s.note}><Pressable accessibilityRole="button" accessibilityLabel={'Buka nota arsip '+note.number} accessibilityState={{expanded:selected===note.key}} style={s.row} onPress={()=>setSelected(selected===note.key?null:note.key)}><View style={{flex:1,minWidth:0,gap:3}}><Text style={s.value}>{note.customer}</Text><Text style={s.small}>{note.number}</Text><Text style={s.small}>{formatReportDate(note.day)}</Text></View><View style={{alignItems:'flex-end',gap:3,maxWidth:'48%'}}><Text numberOfLines={1} adjustsFontSizeToFit style={s.value}>{rp(note.net)}</Text><Text style={{fontSize:11,color:note.outstanding>0?d.danger:c.positive}}>{note.outstanding>0?'Belum lunas tercatat':'Lunas tercatat'} {selected===note.key?'⌃':'⌄'}</Text></View></Pressable>{selected===note.key&&<NoteDetail connection={connection} outletId={outletId} start={summary.start} end={summary.end} note={note}/>}</View>)}
 {data.count>archivePageSize&&<View style={s.row}><Action label="‹ Sebelumnya" disabled={offset===0||busy} onPress={()=>{setOffset(v=>v-archivePageSize);setSelected(null)}}/><Text style={s.small}>{offset+1}–{Math.min(data.count,offset+data.notes.length)} / {qty(data.count)}</Text><Action label="Berikutnya ›" disabled={offset+archivePageSize>=data.count||busy} onPress={()=>{setOffset(v=>v+archivePageSize);setSelected(null)}}/></View>}
 </>}</View>}</>}
 </View>
}
const s=StyleSheet.create({card:{backgroundColor:c.input,borderWidth:1,borderColor:c.border,borderRadius:12,padding:11,gap:8},title:{fontSize:14,color:c.text,fontWeight:'800'},caption:{fontSize:12,color:c.muted},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},small:{fontSize:12,color:d.muted,lineHeight:16},value:{fontSize:13,color:d.text,fontWeight:'800'},note:{backgroundColor:d.fill,borderColor:d.border,borderWidth:1,borderRadius:9,padding:9,gap:6},action:{minHeight:36,justifyContent:'center',padding:5},actionText:{fontSize:12,color:pink,fontWeight:'800'}});
