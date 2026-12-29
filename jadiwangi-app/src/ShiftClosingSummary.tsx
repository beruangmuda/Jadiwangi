import React,{useState} from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import {NotaTransactionRow} from './NotaTransactionRow';
import {detailColors as d,detailSurface} from './detailTheme';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import type {Connection} from './supabase';
import {paymentTimingLabel,shiftPaymentBreakdown,type ShiftClosing,type ShiftNote,type PaymentGroup} from './shiftClosing';
const accent='#F6ACD2';
const time=(iso:string)=>new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso));
const count=(n:number)=>n.toLocaleString('id-ID');
const names:Record<PaymentGroup,string>={qris:'QRIS',cash:'Tunai',other:'Lainnya'};
type Section=PaymentGroup|'unpaid'|'handovers'|'internal';
export function ShiftClosingSummary({shift,connection,hideHeader=false}:{shift:ShiftClosing;connection:Connection;hideHeader?:boolean}){
 const [section,setSection]=useState<Section|null>(null),[detail,setDetail]=useState<string|null>(null);
 const report=shift.report;
 const breakdown=report?shiftPaymentBreakdown(report):null;
 function toggle(next:Section){setSection(prev=>prev===next?null:next);setDetail(null)}
 function list(rows:ShiftNote[],paymentGroup=false){return <View style={[detailSurface,{padding:8,gap:8}]}>
 {rows.length?rows.map(o=><NotaTransactionRow key={o.id} o={paymentGroup&&'createdInShift' in o?{...o,paidInPeriod:true,orderInPeriod:o.createdInShift===true}:o} finance={paymentGroup} expanded={detail===o.id} onToggle={()=>setDetail(detail===o.id?null:o.id)} connection={connection} outletId={shift.outletId} staticOnly paymentTimingLabel={paymentTimingLabel(o.paymentTiming)}/>):<Text style={[s.small,{color:d.muted}]}>Tidak ada order.</Text>}
 </View>}
 function header(k:'unpaid'|'handovers'|'internal',title:string,rows:ShiftNote[]){return <><Pressable accessibilityRole="button" accessibilityState={{expanded:section===k}} accessibilityLabel={title+' '+count(rows.length)+' order'} onPress={()=>toggle(k)} style={[s.card,s.row,{minHeight:46}]}><Text style={[s.value,{flex:1}]}>{title}</Text><Text style={[s.value,{color:accent}]}>{count(rows.length)} order {section===k?'⌃':'⌄'}</Text></Pressable>{section===k&&list(rows)}</>}
 return <View style={{gap:8}}>
 {!hideHeader&&<View style={s.card}><View style={s.row}><Text style={[s.name,{flex:1}]}>{shift.staffLabel}</Text><Text style={[s.small,{color:shift.closedAt?c.positive:c.muted}]}>{shift.closedAt?'Tersimpan':'Belum closing'}</Text></View><Text style={s.small}>{time(shift.startedAt)}{shift.closedAt?'–'+time(shift.closedAt):''} WIB</Text></View>}
 {report&&breakdown&&<>
 <View style={s.card}>
 <Text style={s.small}>Order masuk</Text>
 <View style={s.row}><View style={{flex:1,gap:4}}><View style={{flexDirection:'row',alignItems:'baseline',gap:5,flexWrap:'wrap'}}><Text style={[s.big,{color:accent}]}>{count(report.orderCount)}</Text><Text style={[s.small,{color:accent}]}>order</Text></View>
 <Text style={s.small}>{count(report.newPaid.qris)} QRIS · {count(report.newPaid.cash)} Tunai{report.newPaid.other>0?' · '+count(report.newPaid.other)+' Lainnya':''}{(report.newPaid.ownerInternal??0)>0?' · '+count(report.newPaid.ownerInternal??0)+' Link Aja':''}</Text></View>
 <View style={{flex:2,borderLeftWidth:1,borderColor:d.border,paddingLeft:12,gap:4}}><View style={s.countRow}><Text style={[s.count,{color:c.positive}]}>{count(breakdown.newPaidTotal)}</Text><Text style={[s.value,{color:c.positive,flex:1}]}>Lunas</Text></View><View style={s.countRow}><Text style={[s.count,{color:c.danger}]}>{count(report.unpaid.length)}</Text><Text style={[s.value,{color:c.danger,flex:1}]}>Belum Lunas</Text></View></View></View>
 </View>
 <View style={s.card}>
 <Text style={s.small}>Total pembayaran shift</Text><Text style={s.big}>{rp(report.totalPayment)}</Text>
 <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{(['qris','cash','other'] as const).filter(k=>k!=='other'||breakdown.groups.other.length>0).map(k=><Pressable key={k} accessibilityRole="button" accessibilityState={{expanded:section===k}} accessibilityLabel={'Lihat pembayaran '+names[k]} onPress={()=>toggle(k)} style={[s.paymentButton,section===k&&{borderColor:accent}]}><Text style={s.small}>{names[k]} ({count(breakdown.groups[k].length)}) {section===k?'⌃':'⌄'}</Text><Text style={s.value}>{rp(report[k])}</Text></Pressable>)}</View>
 {breakdown.priorSettlement>0&&<View style={[s.row,{borderTopWidth:1,borderColor:d.border,paddingTop:7}]}><Text style={[s.small,{flex:1}]}>Termasuk pelunasan order lama</Text><Text style={s.value}>{rp(breakdown.priorSettlement)}</Text></View>}
 </View>
 {section&&(section==='qris'||section==='cash'||section==='other')&&list(breakdown.groups[section],true)}
 {(report.internalOrders?.length??0)>0&&header('internal','Link Aja · tanpa dana masuk',report.internalOrders??[])}
 {header('unpaid','Belum Lunas',report.unpaid)}
 {header('handovers','Laundry yang diambil',report.handovers)}
 <View style={[s.card,s.row]}><Text style={s.value}>Sisa petty cash</Text><Text style={s.value}>{rp(report.pettyBalance)}</Text></View>
 </>}
 </View>;
}
const s=StyleSheet.create({
 card:{borderWidth:1,borderColor:d.border,borderRadius:11,backgroundColor:d.fill,padding:10,gap:5},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},countRow:{flexDirection:'row',alignItems:'baseline',gap:8},name:{fontSize:17,fontWeight:'800',color:d.text},small:{fontSize:12,color:d.muted},value:{fontSize:13,color:d.text,fontWeight:'800'},big:{fontSize:28,fontWeight:'900',color:d.text},count:{fontSize:22,fontWeight:'900',minWidth:30},paymentButton:{flex:1,minWidth:90,minHeight:44,borderWidth:1,borderColor:d.border,borderRadius:8,padding:7,gap:3}
});
