import React from 'react';
import {StyleSheet,Text,View} from 'react-native';
import {detailColors as d,detailSurface} from './detailTheme';
import {payrollColors as c} from './PayrollScreen';
import {handoverService,type DailyClosing,type ClosingOrderRef} from './dailyClosing';
const count=(n:number|null)=>n===null?'—':n.toLocaleString('id-ID');
const time=(iso:string)=>new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso))+' WIB';
function Stat({label,value,tone=d.text,indent=false}:{label:string;value:number|null;tone?:string;indent?:boolean}){return <View style={[s.row,indent&&{paddingLeft:10}]}><Text style={[s.label,{flex:1}]}>{label}</Text><Text style={[s.value,{color:tone}]}>{count(value)}</Text></View>}
function Person({order,paid,service,method}:{order:ClosingOrderRef;paid?:boolean;service?:string|null;method?:string|null}){
 return <View style={[s.row,{paddingLeft:10,alignItems:'flex-start'}]}><View style={{flex:1,minWidth:0,gap:2}}><Text style={[s.name,method==='owner_internal'&&{color:d.ownerName,fontWeight:'800'}]}>•  {order.customer??'Nama tidak tersedia'}</Text>{order.number&&<Text style={s.muted}>{order.number}</Text>}{service&&<Text style={s.muted}>Layanan: {service}</Text>}</View>{paid!==undefined&&<Text style={[s.status,{color:paid?c.positive:d.danger}]}>{paid?(method==='owner_internal'?'Lunas · Link Aja':'Lunas'):'Belum lunas'}</Text>}</View>
}
export function DailyClosingSummary({report}:{report:DailyClosing}){
 return <View style={s.panel}>
  <Text style={s.title}>Rekap pelanggan</Text><Text style={s.muted}>{report.staffLabel} · {time(report.reportedAt)}</Text>
  <Stat label="Total pelanggan hari ini" value={report.customerCount}/><Stat label="Total order hari ini" value={report.orderCount}/>{report.customerCount===null&&<Text style={s.muted}>ID pelanggan belum lengkap.</Text>}
  <View style={s.divider}/>
  <Stat label="Lunas (order hari ini)" value={report.paidCount} tone={c.positive}/><Stat label="QRIS / TF" value={report.qrisCount} indent/><Stat label="Cash" value={report.cashCount} indent/>{report.otherPaidCount>0&&<Stat label="Lainnya" value={report.otherPaidCount} indent/>}{(report.ownerInternalCount??0)>0&&<Stat label="Link Aja · internal" value={report.ownerInternalCount??0} indent/>}
  <View style={s.divider}/>
  <Stat label="Belum bayar" value={report.unpaidCount} tone={d.danger}/>{report.unpaid.map(order=><Person key={order.orderId} order={order}/>)}
  <View style={s.divider}/>
  <Stat label="Diserahkan hari ini" value={report.handoverCount}/>{report.handovers.map(order=><Person key={order.orderId} order={order} paid={order.paid} method={order.method} service={handoverService(order.deliveryMode)}/>)}
  {report.handoverCount>0&&report.handovers.every(order=>order.paid)&&<Text style={[s.status,{color:c.positive}]}>Bayar: Semua lunas</Text>}
 </View>
}
const s=StyleSheet.create({panel:{...detailSurface,padding:12,gap:9},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},title:{fontSize:17,fontWeight:'800',color:d.text},label:{fontSize:13,color:d.muted},value:{fontSize:17,fontWeight:'900',color:d.text,fontVariant:['tabular-nums']},muted:{fontSize:11,color:d.muted,lineHeight:16},name:{fontSize:13,color:d.text},status:{fontSize:12,fontWeight:'800'},divider:{height:1,backgroundColor:d.border}});
