import React,{useEffect,useState} from 'react';
import {AccessibilityInfo,Modal,Pressable,ScrollView,StyleSheet,Text,View,useWindowDimensions} from 'react-native';
import {calendarDays,formatReportDate,moveMonth,reportPeriod} from './expenseReport';
import {payrollColors as c} from './PayrollScreen';
const accent='#BC9AFF';
type Props={visible:boolean;target:'start'|'end';start:string;end:string;today:string;onSelect:(iso:string)=>void;onClose:()=>void};
const weekdays=['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
/** Same date field for expense, finance and transaction reports. */
export function ReportDateField({target,date,onPress}:{target:'start'|'end';date:string;onPress:()=>void}){
 const label=target==='start'?'Tanggal mulai':'Tanggal sampai';
 return <View style={s.dateField}><Text style={s.fieldLabel}>{label}</Text><Pressable accessibilityRole="button" accessibilityLabel={'Pilih '+label.toLowerCase()} accessibilityValue={{text:formatReportDate(date)}} onPress={onPress} style={({pressed})=>[s.dateButton,pressed&&s.datePressed]}><Text style={s.fieldValue}>{formatReportDate(date)}</Text><View accessibilityElementsHidden importantForAccessibility="no" style={s.calendarGlyph}><View style={s.calendarGlyphLine}/><View style={s.calendarGlyphRingLeft}/><View style={s.calendarGlyphRingRight}/></View></Pressable></View>
}
export function ReportCalendar({visible,target,start,end,today,onSelect,onClose}:Props){
 const selected=target==='start'?start:end, [month,setMonth]=useState(selected.slice(0,7)),[reduceMotion,setReduceMotion]=useState(true);
 const {width,height}=useWindowDimensions();
 const minDate=target==='end'?start:'1900-01-01',minMonth=minDate.slice(0,7),maxMonth=today.slice(0,7);
 useEffect(()=>{if(visible)setMonth(selected.slice(0,7));},[visible,target,selected]);
 useEffect(()=>{let live=true;AccessibilityInfo.isReduceMotionEnabled().then(v=>{if(live)setReduceMotion(v);}).catch(()=>{});const sub=AccessibilityInfo.addEventListener('reduceMotionChanged',v=>setReduceMotion(v));return()=>{live=false;sub.remove();};},[]);
 const size=Math.min(44,Math.max(32,Math.floor((Math.min(width-32,420)-24)/7)));
 return <Modal visible={visible} animationType={reduceMotion?'none':'slide'} transparent onRequestClose={onClose} presentationStyle="overFullScreen" statusBarTranslucent>
 <View style={s.overlay}>
 <Pressable accessibilityRole="button" accessibilityLabel="Tutup kalender" onPress={onClose} style={StyleSheet.absoluteFill}/>
 <View accessibilityViewIsModal style={[s.panel,{maxWidth:420,maxHeight:height-32}]}><ScrollView bounces={false} style={{flexGrow:0}} contentContainerStyle={s.panelBody}>
 <View style={s.header}><View style={{flex:1,gap:4}}><Text style={s.kicker}>PILIH TANGGAL</Text><Text accessibilityRole="header" style={s.heading}>{target==='start'?'Tanggal mulai':'Tanggal sampai'}</Text><Text style={s.muted}>{formatReportDate(selected)}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Batal pilih tanggal" onPress={onClose} style={s.nav}><Text style={s.navText}>✕</Text></Pressable></View>
 <View style={s.header}>
 <Pressable accessibilityRole="button" accessibilityLabel="Bulan sebelumnya" disabled={month<=minMonth} style={[s.nav,month<=minMonth&&s.disabled]} onPress={()=>setMonth(m=>moveMonth(m,-1))}><Text style={s.navText}>‹</Text></Pressable>
 <Text style={s.month}>{reportPeriod(today,'month',month).label}</Text>
 <Pressable accessibilityRole="button" accessibilityLabel="Bulan berikutnya" disabled={month>=maxMonth} style={[s.nav,month>=maxMonth&&s.disabled]} onPress={()=>setMonth(m=>moveMonth(m,1))}><Text style={s.navText}>›</Text></Pressable>
 </View>
 <View style={s.grid}>{weekdays.map(day=><View key={day} style={{width:size,height:26,alignItems:'center',justifyContent:'center'}}><Text style={s.week}>{day}</Text></View>)}</View>
 <View style={[s.grid,{width:size*7}]}>{calendarDays(month).map((iso,i)=>{const unavailable=!iso||iso<minDate||iso>today,chosen=iso===selected,endpoint=iso===start||iso===end,between=!!iso&&iso>=start&&iso<=end;
 return iso?<Pressable key={iso} accessibilityRole="button" accessibilityLabel={formatReportDate(iso)} accessibilityState={{selected:chosen,disabled:unavailable}} disabled={unavailable} onPress={()=>onSelect(iso)} style={[s.day,{width:size,height:size},between&&s.inRange,endpoint&&s.endpoint,iso===today&&!endpoint&&s.today,unavailable&&s.disabled]}><Text style={[s.dayText,endpoint&&{color:'#130D20',fontWeight:'800'}]}>{Number(iso.slice(-2))}</Text></Pressable>:<View key={'blank-'+i} style={{width:size,height:size}}/>;})}</View>
 <View style={s.legend}><Text style={s.muted}>Tanggal mendatang tidak tersedia.</Text><Pressable accessibilityRole="button" disabled={today<minDate} onPress={()=>onSelect(today)} style={s.quick}><Text style={s.quickText}>Hari ini</Text></Pressable></View>
 </ScrollView></View></View></Modal>;
}
const s=StyleSheet.create({dateField:{flex:1,minWidth:0,gap:6},fieldLabel:{fontSize:13,color:c.text,fontWeight:'700'},dateButton:{minHeight:46,borderWidth:1,borderColor:c.border,borderRadius:10,paddingVertical:9,paddingHorizontal:12,backgroundColor:c.input,flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},datePressed:{borderColor:accent},fieldValue:{color:c.text,fontWeight:'700',fontSize:14,flexShrink:1},calendarGlyph:{width:20,height:19,borderWidth:1.6,borderColor:accent,borderRadius:4,position:'relative'},calendarGlyphLine:{position:'absolute',top:5,left:0,right:0,height:1.5,backgroundColor:accent},calendarGlyphRingLeft:{position:'absolute',width:2,height:4,top:-3,left:4,borderRadius:1,backgroundColor:accent},calendarGlyphRingRight:{position:'absolute',width:2,height:4,top:-3,right:4,borderRadius:1,backgroundColor:accent},overlay:{flex:1,backgroundColor:'rgba(7,6,14,0.66)',alignItems:'center',justifyContent:'center',padding:16},panel:{width:'100%',backgroundColor:c.surface,borderRadius:24,borderWidth:1,borderColor:c.border},panelBody:{padding:12,gap:12},header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,paddingHorizontal:4},kicker:{fontSize:11,letterSpacing:1,fontWeight:'800',color:accent},heading:{fontSize:22,fontWeight:'800',color:c.text},muted:{fontSize:12,color:c.muted,lineHeight:18},nav:{width:44,height:44,borderWidth:1,borderColor:c.border,borderRadius:12,alignItems:'center',justifyContent:'center'},navText:{fontSize:24,color:c.text,fontWeight:'700'},month:{fontSize:17,color:c.text,fontWeight:'800',textAlign:'center',flex:1},grid:{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',alignSelf:'center'},week:{fontSize:11,fontWeight:'700',color:c.muted},day:{borderRadius:12,alignItems:'center',justifyContent:'center'},dayText:{fontSize:15,fontWeight:'600',color:c.text},inRange:{backgroundColor:'#38265B'},endpoint:{backgroundColor:accent},today:{borderWidth:1,borderColor:accent},disabled:{opacity:.3},legend:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,paddingHorizontal:4},quick:{padding:12,borderRadius:12,borderColor:c.border,borderWidth:1,minHeight:44},quickText:{fontSize:13,color:accent,fontWeight:'800'}});
