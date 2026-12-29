import React from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import {payrollColors as c,formatPayrollRupiah as rp} from './PayrollScreen';
import {QrisPaymentEvidence} from './QrisPaymentEvidence';
import {detailColors as d} from './detailTheme';
import type {Connection} from './supabase';
import type {PosTransaction} from './liveReports';
const accent='#F6ACD2';
const qty=(n:number)=>new Intl.NumberFormat('id-ID',{maximumFractionDigits:3}).format(n);
const timeWib=(s:string)=>new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Jakarta'}).format(new Date(s));
const wib=(s:string)=>new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Jakarta'}).format(new Date(s));
function Row({label,value,detail=false}:{label:string;value:string;detail?:boolean}){return <View style={s.row}><Text style={[s.muted,detail&&s.detailMuted,{flex:1}]}>{label}</Text><Text style={[s.value,detail&&s.detailValue,{textAlign:'right',flexShrink:1}]}>{value}</Text></View>}
export function NotaTransactionRow({o,expanded,onToggle,connection,outletId,finance=false,transactionReport=false,staticOnly=false,paymentTimingLabel}:{o:PosTransaction;expanded:boolean;onToggle:()=>void;connection?:Connection;outletId?:string;finance?:boolean;transactionReport?:boolean;staticOnly?:boolean;paymentTimingLabel?:string|null}){
 const internal=o.method==='owner_internal'||o.ownerInternal===true;
 const methodName=o.method==='qris'?'QRIS':o.method==='cash'?'Tunai':o.method==='owner_internal'?'Link Aja':null;
 return <View style={[s.block,s.noteEntry]}>
 <Pressable accessibilityRole="button" accessibilityLabel={'Buka nota '+o.number+' '+rp(o.total)} accessibilityState={{expanded:expanded}} onPress={()=>onToggle()}>
 <View style={s.row}><View style={{flex:1,minWidth:0,gap:3}}><Text style={[s.value,s.detailValue,internal&&{color:d.ownerName}]}>{o.customer}</Text><Text style={[s.muted,s.detailMuted]}>{o.number}</Text><Text style={[s.muted,s.detailMuted]}>{finance||transactionReport?timeWib(o.createdAt):wib(o.createdAt)} · {o.status==='HANDED_OVER'?'Selesai':'Aktif'}</Text>
 {finance&&o.paidInPeriod&&!o.orderInPeriod&&<Text style={[s.muted,{color:accent}]}>Pelunasan {o.paidAt?wib(o.paidAt):''}</Text>}
 </View><View style={{alignItems:'flex-end',gap:3,flexShrink:1}}><Text style={[s.value,s.detailValue,{fontSize:15}]}>{rp(o.total)}</Text><Text style={[s.muted,{color:o.payment==='PAID'?c.positive:d.danger}]}>{o.payment==='PAID'?(internal?'Lunas · Link Aja':(finance||transactionReport)&&methodName?'Lunas · '+methodName:'Lunas'):'Belum lunas'} {expanded?'⌃':'⌄'}</Text></View></View>
 </Pressable>
 {expanded&&<View style={{gap:8}}><View style={{height:1,backgroundColor:d.border}}/>
 {o.items.map((i,j)=><View key={j} style={{gap:3,paddingVertical:5}}><Row detail label={i.label+(i.speed==='express'?' · Express':'')} value={rp(i.amount)}/><Text style={[s.muted,s.detailMuted]}>{qty(i.actual)} {i.unit}{i.actual!==i.billable?' aktual · '+qty(i.billable)+' '+i.unit+' ditagih':''}{typeof i.price==='number'?' · '+rp(i.price)+'/'+i.unit:''}</Text>
 {(i.dettol||i.softener)&&<Text style={[s.muted,s.detailMuted]}>{[i.dettol?'Dettol'+(typeof i.addonPrice==='number'?' '+rp(i.addonPrice)+'/'+i.unit:''):'',i.softener?'Softener'+(typeof i.softenerPrice==='number'?' '+rp(i.softenerPrice)+'/'+i.unit:''):''].filter(Boolean).join(' · ')}</Text>}</View>)}
 {o.total-o.items.reduce((sum,i)=>sum+i.amount,0)>0&&<Row detail label="Ongkir" value={rp(o.total-o.items.reduce((sum,i)=>sum+i.amount,0))}/>}
 <View style={{height:1,backgroundColor:d.border}}/><Row detail label={internal?"Nilai tarif (internal)":"Total nota"} value={rp(o.total)}/>
 {o.handedAt&&<Row detail label="Diserahkan" value={wib(o.handedAt)}/>}
 {internal&&<Row detail label="Pembayaran" value="Link Aja · tanpa dana masuk"/>}
 {!internal&&finance&&o.payment==='PAID'&&<Row detail label="Sudah dibayar" value={rp(o.total)}/>}
 {transactionReport&&<Row detail label="Status pembayaran" value={o.payment==='PAID'?(methodName?'Lunas · '+methodName:'Lunas'):'Belum Lunas'}/>}
 {!internal&&o.paidAt&&<Row detail label="Dibayar" value={finance?timeWib(o.paidAt)+' WIB':wib(o.paidAt)+(methodName?' · '+methodName:'')}/>}
 {!internal&&finance&&methodName&&<Row detail label="Metode" value={methodName}/>}
 {!internal&&finance&&o.method==='cash'&&typeof o.cashReceived==='number'&&<Row detail label="Tunai diterima" value={rp(o.cashReceived)}/>}
 {!internal&&finance&&o.method==='cash'&&typeof o.cashChange==='number'&&<Row detail label="Kembalian" value={rp(o.cashChange)}/>}
 {!internal&&finance&&o.confirmedBy&&<Row detail label="Dikonfirmasi oleh" value={o.confirmedBy}/>}
 {!internal&&o.payment==='PAID'&&paymentTimingLabel&&<View style={s.row}><Text style={[s.muted,s.detailMuted,{flex:1}]}>Waktu pembayaran</Text><Text style={[s.value,{color:c.positive,textAlign:'right',flexShrink:1}]}>{paymentTimingLabel}</Text></View>}
 {!internal&&o.payment==='PAID'&&o.method==='qris'&&(!staticOnly||o.paymentSource==='qris_static')&&connection&&outletId&&<QrisPaymentEvidence connection={connection} outletId={outletId} orderId={o.id} expected={o.paymentSource==='qris_static'}/>}
 </View>}
 </View>;
}
const s=StyleSheet.create({noteEntry:{backgroundColor:d.fill,borderColor:d.border},detailMuted:{color:d.muted},detailValue:{color:d.text},muted:{fontSize:12,color:c.muted,lineHeight:17},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},value:{fontSize:13,color:c.text,fontWeight:'800'},block:{gap:6,borderWidth:1,borderColor:c.border,borderRadius:11,padding:10,backgroundColor:c.input}});
