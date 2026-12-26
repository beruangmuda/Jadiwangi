import React,{useState} from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import {NotaTransactionRow} from './NotaTransactionRow';
import {detailColors as d,detailSurface} from './detailTheme';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import type {Connection} from './supabase';
import type {ShiftClosing} from './shiftClosing';
const accent='#F6ACD2';
const time=(iso:string)=>new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso));
export function ShiftClosingSummary({shift,connection}:{shift:ShiftClosing;connection:Connection}){
 const [open,setOpen]=useState(false),[filter,setFilter]=useState<'deferred'|'handovers'>('deferred'),[detail,setDetail]=useState<string|null>(null);
 const report=shift.report;
 const rows=report?.[filter]??[];
 return <View style={{gap:8}}>
 <View style={s.card}><View style={s.row}><Text style={[s.name,{flex:1}]}>{shift.staffLabel}</Text><Text style={[s.small,{color:shift.closedAt?c.positive:c.muted}]}>{shift.closedAt?'Tersimpan':'Belum closing'}</Text></View><Text style={s.small}>{time(shift.startedAt)}{shift.closedAt?'–'+time(shift.closedAt):''} WIB</Text></View>
 {report&&<>
 <View style={s.row}><View style={[s.card,{flex:1,backgroundColor:'#322137',borderColor:'#6F425C'}]}><Text style={s.small}>Order masuk</Text><Text style={[s.big,{color:accent}]}>{report.orderCount.toLocaleString('id-ID')}</Text></View>
 <View style={[s.card,{flex:2,minWidth:0}]}><Text style={s.small}>Total pembayaran</Text><Text style={[s.big,{fontSize:20}]}>{rp(report.totalPayment)}</Text><View style={s.row}><Text style={s.small}>QRIS</Text><Text style={s.value}>{rp(report.qris)}</Text></View><View style={s.row}><Text style={s.small}>Cash</Text><Text style={s.value}>{rp(report.cash)}</Text></View>{report.other>0&&<View style={s.row}><Text style={s.small}>Lainnya</Text><Text style={s.value}>{rp(report.other)}</Text></View>}</View></View>
 <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>{setOpen(!open);setDetail(null)}} style={[s.card,s.row]}><Text style={[s.value,{flex:1}]}>Nota transaksi</Text><Text style={[s.small,{color:accent}]}>Detail {open?'⌃':'⌄'}</Text></Pressable>
 {open&&<View style={{...detailSurface,padding:10,gap:8}}>
 <View style={s.row}>{(['deferred','handovers'] as const).map(f=><Pressable key={f} accessibilityRole="button" accessibilityState={{selected:f===filter}} onPress={()=>{setFilter(f);setDetail(null)}} style={[s.filter,f===filter&&{backgroundColor:'#322137',borderColor:accent}]}><Text style={{color:d.text,fontWeight:'800',fontSize:12,textAlign:'center'}}>{f==='deferred'?'Pembayaran di akhir':'Laundry yang diambil'}</Text><Text style={{color:d.muted,fontSize:11,textAlign:'center'}}>{report[f].length} order</Text></Pressable>)}</View>
 {rows.length?rows.map(o=><NotaTransactionRow key={o.id} o={o} expanded={detail===o.id} onToggle={()=>setDetail(detail===o.id?null:o.id)} connection={connection} outletId={shift.outletId} staticOnly/>):<Text style={{color:d.muted,fontSize:12}}>Tidak ada order.</Text>}
 </View>}
 {!open&&<View style={s.row}>{(['deferred','handovers'] as const).map(f=><Pressable key={f} accessibilityRole="button" style={[s.card,{flex:1,minHeight:44}]} onPress={()=>{setFilter(f);setDetail(null);setOpen(true)}}><Text style={s.small}>{f==='deferred'?'Pembayaran di akhir':'Laundry yang diambil'}</Text><Text style={[s.value,{color:accent}]}>{report[f].length} order ⌄</Text></Pressable>)}</View>}
 <View style={[s.card,s.row]}><Text style={s.value}>Sisa petty cash</Text><Text style={s.value}>{rp(report.pettyBalance)}</Text></View>
 </>}
 </View>;
}
const s=StyleSheet.create({card:{borderWidth:1,borderColor:c.border,borderRadius:11,backgroundColor:c.input,padding:10,gap:5},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},name:{fontSize:17,fontWeight:'800',color:c.text},small:{fontSize:12,color:c.muted},value:{fontSize:13,color:c.text,fontWeight:'800'},big:{fontSize:28,fontWeight:'900',color:c.text},filter:{flex:1,borderRadius:9,borderWidth:1,borderColor:d.border,padding:8,minHeight:48,justifyContent:'center',gap:4}});
