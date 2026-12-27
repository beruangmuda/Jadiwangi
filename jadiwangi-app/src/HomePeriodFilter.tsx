import React,{useState} from 'react';
import {Pressable,Text,View,StyleSheet} from 'react-native';
import {ReportCalendar,ReportDateField} from './ReportCalendar';
import {HOME_PERIOD_OPTIONS,homePeriod,type HomeMode,type HomeSelection} from './homePeriod';
import {payrollColors as c} from './PayrollScreen';

export function HomePeriodFilter({today,selection,onChange}:{today:string;selection:HomeSelection;onChange:(v:HomeSelection)=>void}){
 const period=homePeriod(today,selection);
 const [draft,setDraft]=useState<{start:string;end:string}|null>(null),[target,setTarget]=useState<'start'|'end'|null>(null);
 function choose(mode:HomeMode){
  if(mode==='range'){setDraft({start:period.start,end:period.end});setTarget('start');return}
  setDraft(null);setTarget(null);onChange({mode});
 }
 const active=draft?'range':selection.mode;
 return <View style={s.wrap}>
 <View style={s.row}>{HOME_PERIOD_OPTIONS.map(o=><Pressable key={o.value} accessibilityRole="button" accessibilityState={{selected:active===o.value}} onPress={()=>choose(o.value)} style={[s.chip,active===o.value&&s.selected]}><Text style={[s.label,active===o.value&&s.selectedLabel]}>{o.label}</Text></Pressable>)}</View>
 {draft&&<View style={s.form}>
 <View style={s.row}><ReportDateField target="start" date={draft.start} onPress={()=>setTarget('start')}/><ReportDateField target="end" date={draft.end} onPress={()=>setTarget('end')}/></View>
 <View style={s.row}><Pressable accessibilityRole="button" onPress={()=>{setDraft(null);setTarget(null)}} style={s.chip}><Text style={s.label}>Batal</Text></Pressable><Pressable accessibilityRole="button" disabled={draft.start>draft.end||draft.end>today} onPress={()=>{if(draft.start>draft.end||draft.end>today)return;onChange({mode:'range',...draft});setDraft(null);setTarget(null)}} style={[s.chip,s.selected]}><Text style={s.selectedLabel}>Terapkan</Text></Pressable></View>
 <ReportCalendar visible={target!==null} target={target??'start'} start={draft.start} end={draft.end} today={today} onClose={()=>setTarget(null)} onSelect={iso=>{setDraft(v=>v?(target==='start'?{start:iso,end:iso>v.end?iso:v.end}:{...v,end:iso}):null);setTarget(null)}}/>
 </View>}
 <Text style={s.date}>{period.label} · WIB</Text>
 </View>;
}
const s=StyleSheet.create({wrap:{gap:6},row:{flexDirection:'row',gap:6,alignItems:'stretch'},chip:{flex:1,minWidth:0,minHeight:44,paddingHorizontal:4,paddingVertical:9,borderRadius:11,borderWidth:1,borderColor:c.border,backgroundColor:c.input,alignItems:'center',justifyContent:'center'},selected:{backgroundColor:'#38265B',borderColor:'#BC9AFF'},label:{color:c.muted,fontSize:13,fontWeight:'700',textAlign:'center'},selectedLabel:{color:'#E2D5FF',fontSize:13,fontWeight:'800',textAlign:'center'},date:{color:c.muted,fontSize:12,paddingLeft:2},form:{backgroundColor:c.surface,borderColor:c.border,borderWidth:1,borderRadius:12,padding:9,gap:8}});
