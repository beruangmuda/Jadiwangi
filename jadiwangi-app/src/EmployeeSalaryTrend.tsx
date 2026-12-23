import {useState} from 'react';
import {Pressable,StyleSheet,Text,View} from 'react-native';
import type {Book} from './data';
import {employeeSalaryTrend,employeeTrendOptions,salaryChartGeometry,type SalaryTrendMonth} from './employeeSalaryTrend';
import {FilterDropdown} from './FilterDropdown';
import {formatPayrollRupiah as rp,payrollColors as c} from './PayrollScreen';

const months=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const percent=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1,minimumFractionDigits:1});
const signed=(value:number)=>value>0?'+':value<0?'−':'';
function changeLabel(change:number|null,pct:number|null){
 if(change===null)return 'Belum bisa dibandingkan';
 if(change===0)return '→ Tetap · Rp0';
 return (change>0?'↑ Naik ':'↓ Turun ')+rp(Math.abs(change))+(pct===null?'':' ('+signed(pct)+percent.format(Math.abs(pct))+'%)');
}
const shortMonths=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const chartHeight=146;
const colorOf=(row:SalaryTrendMonth)=>row.change===null?'#B798FF':row.change>0?c.positive:row.change<0?c.danger:'#B798FF';
function axisLabel(n:number){
 const f=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});
 return Math.abs(n)>=1000000?'Rp'+f.format(n/1000000)+' jt':Math.abs(n)>=1000?'Rp'+f.format(n/1000)+' rb':rp(n);
}
export function EmployeeSalaryTrend({book,year}:{book:Book;year:number}){
 const [selected,setSelected]=useState(''),[open,setOpen]=useState(false);
 const [point,setPoint]=useState<{employee:string;year:number;index:number}|null>(null);
 const [showRows,setShowRows]=useState(false);
 const options=employeeTrendOptions(book),employee=options.find(o=>o.value===selected)??options[0];
 const rows=employee?employeeSalaryTrend(book,year,employee.value):[];
 const recorded=rows.filter(row=>row.net!==null);
 const total=recorded.reduce((sum,row)=>sum+(row.net??0),0);
 const last=rows.map(row=>row.net!==null).lastIndexOf(true);
 const active=point?.employee===employee?.value&&point?.year===year?point.index:Math.max(0,last);
 const chosen=rows[active];
 const geometry=salaryChartGeometry(rows,chartHeight);
 const selectPoint=(index:number)=>{if(employee&&index>=0&&index<12)setPoint({employee:employee.value,year,index});};
 return <View style={s.card}>
  <Text accessibilityRole="header" style={s.title}>Tren gaji pegawai</Text>
  <Text style={s.muted}>Gaji bersih per bulan · {year}</Text>
  <Text style={s.label}>Pilih pegawai</Text>
  <FilterDropdown label="Pilih pegawai" value={employee?.value} options={options} expanded={open} onExpandedChange={setOpen} onChange={v=>{setSelected(v);setPoint(null);setShowRows(false)}} placeholder="Belum ada pegawai"/>
  {!employee?<Text style={s.muted}>Daftarkan pegawai atau simpan slip gaji untuk melihat tren.</Text>:<>
   <View style={s.summary}>
    <View style={s.metric}><Text style={s.muted}>Total gaji tercatat</Text><Text style={s.big}>{recorded.length?rp(total):'—'}</Text><Text style={s.muted}>{recorded.length} dari 12 bulan</Text></View>
    <View style={s.metric}><Text style={s.muted}>Rata-rata / bulan</Text><Text style={s.big}>{recorded.length?rp(Math.round(total/recorded.length)):'—'}</Text><Text style={s.muted}>Bulan tercatat saja</Text></View>
   </View>
   {!recorded.length?<Text style={s.muted}>Belum ada slip gaji tercatat untuk pegawai ini pada {year}.</Text>:<>
    <View style={s.chartCard}>
     <View style={s.chartHeader}><Text style={s.label}>Gaji bersih Januari–Desember</Text><Text style={s.muted}>Ketuk bulan</Text></View>
     <View style={s.chartRow}>
      <View style={s.axis}>{geometry.ticks.map(t=><Text key={t.value} numberOfLines={1} style={[s.tick,{top:Math.max(-6,Math.min(chartHeight-8,t.y-7))}]}>{axisLabel(t.value)}</Text>)}</View>
      <View style={s.plot}>
       <View pointerEvents="none" style={[StyleSheet.absoluteFill,{height:chartHeight}]}>{geometry.ticks.map(t=><View key={t.value} style={[s.grid,{top:Math.min(chartHeight-1,t.y)}]}/>)}<View style={[s.baseline,{top:Math.min(chartHeight-1,geometry.zero)}]}/></View>
       <View style={s.columns}>{rows.map((row,i)=>{
        const bar=geometry.bars[i],selectedBar=i===active;
        return <Pressable key={row.month} accessibilityRole="button" accessibilityState={{selected:selectedBar}} accessibilityLabel={months[i]+' '+(row.net===null?'belum ada data':rp(row.net)+', '+changeLabel(row.change,row.percent))} onPress={()=>selectPoint(i)} style={s.column}>
         <View style={[s.lane,selectedBar&&s.selectedLane]}>{bar&&<View style={[s.chartBar,{top:bar.top,height:bar.height,backgroundColor:colorOf(row)},selectedBar&&s.selectedBar]}/>}</View>
         <Text numberOfLines={1} style={[s.monthLabel,selectedBar&&s.selectedLabel]}>{shortMonths[i]}</Text>
        </Pressable>;
       })}</View>
      </View>
     </View>
     <View style={s.legend}>{[['Naik',c.positive],['Turun',c.danger],['Tetap / awal','#B798FF']].map(([label,color])=><View key={label} style={s.legendItem}><View style={[s.dot,{backgroundColor:color}]}/><Text style={s.legendText}>{label}</Text></View>)}</View>
     <Text style={s.muted}>Bulan kosong = belum ada data.</Text>
    </View>
    {chosen&&<View style={s.latest}>
     <View style={s.detailHeader}>
      <Pressable accessibilityRole="button" accessibilityLabel="Bulan tren sebelumnya" disabled={active===0} onPress={()=>selectPoint(active-1)} style={[s.arrow,active===0&&s.disabled]}><Text style={s.arrowText}>‹</Text></Pressable>
      <View style={{flex:1,gap:4}}><Text style={s.muted}>{months[active]} {year}</Text><Text accessibilityLiveRegion="polite" style={s.big}>{chosen.net===null?'Belum ada data':rp(chosen.net)}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Bulan tren berikutnya" disabled={active===11} onPress={()=>selectPoint(active+1)} style={[s.arrow,active===11&&s.disabled]}><Text style={s.arrowText}>›</Text></Pressable>
     </View>
     <Text style={[s.change,chosen.change!==null&&chosen.change>0?s.up:chosen.change!==null&&chosen.change<0?s.down:s.muted]}>{chosen.net===null?'Belum ada slip bulan ini':changeLabel(chosen.change,chosen.percent)}</Text>
     {chosen.net!==null&&<Text style={s.muted}>Dibandingkan bulan sebelumnya</Text>}
    </View>}
   </>}
   <Pressable accessibilityRole="button" accessibilityState={{expanded:showRows}} onPress={()=>setShowRows(v=>!v)} style={s.detailButton}><Text style={s.detailButtonText}>{showRows?'Sembunyikan rincian ▲':'Rincian 12 bulan ▼'}</Text></Pressable>
   {showRows&&<>{rows.map((row,i)=><View key={row.month} style={s.row}>
     <View style={s.rowTop}><Text style={s.label}>{months[i]}</Text><Text style={[s.amount,row.net===null&&s.muted]}>{row.net===null?'Belum ada data':rp(row.net)}</Text></View>
     {row.net!==null&&<Text style={[s.change,{color:row.change===null?c.muted:colorOf(row)}]}>{changeLabel(row.change,row.percent)}</Text>}
   </View>)}
   <Text style={s.muted}>Perubahan dibandingkan bulan tepat sebelumnya, termasuk Desember tahun lalu untuk Januari. Persentase tersedia bila gaji sebelumnya lebih dari Rp0.</Text></>}
  </>}
 </View>;
}
const s=StyleSheet.create({
 card:{backgroundColor:c.surface,borderRadius:18,borderWidth:1,borderColor:c.border,padding:16,gap:12},
 title:{color:c.text,fontSize:22,fontWeight:'800'},label:{color:c.text,fontSize:14,fontWeight:'700'},muted:{color:c.muted,fontSize:12,lineHeight:17},
 summary:{gap:8,flexDirection:'row',flexWrap:'wrap'},metric:{flexGrow:1,flexBasis:135,backgroundColor:c.input,borderRadius:12,padding:12,gap:5},big:{color:c.text,fontWeight:'800',fontSize:20},
 chartCard:{backgroundColor:c.input,borderRadius:14,borderWidth:1,borderColor:c.border,padding:10,gap:10},
 chartHeader:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:4},
 chartRow:{flexDirection:'row',gap:4,paddingTop:9},axis:{width:47,height:chartHeight,position:'relative'},tick:{color:c.muted,fontSize:10,position:'absolute',right:0},
 plot:{flex:1,minWidth:0,position:'relative'},grid:{position:'absolute',height:1,left:0,right:0,backgroundColor:c.border},baseline:{position:'absolute',height:1,left:0,right:0,backgroundColor:'#65708D'},
 columns:{flexDirection:'row',gap:1},column:{flex:1,minWidth:0,alignItems:'stretch',gap:5},lane:{height:chartHeight,position:'relative',borderRadius:5},selectedLane:{backgroundColor:'#35294B'},
 chartBar:{position:'absolute',left:'18%',right:'18%',borderRadius:5,minWidth:4},selectedBar:{borderColor:c.text,borderWidth:1.5},
 monthLabel:{fontSize:9,textAlign:'center',color:c.muted},selectedLabel:{fontWeight:'800',color:c.text},
 legend:{flexDirection:'row',flexWrap:'wrap',gap:10},legendItem:{flexDirection:'row',alignItems:'center',gap:4},dot:{width:8,height:8,borderRadius:4},legendText:{color:c.muted,fontSize:11},
 latest:{padding:12,gap:5,borderRadius:12,borderWidth:1,borderColor:c.border},detailHeader:{flexDirection:'row',alignItems:'center',gap:10},arrow:{width:44,height:44,borderRadius:10,borderWidth:1,borderColor:c.border,backgroundColor:c.input,alignItems:'center',justifyContent:'center'},arrowText:{color:c.accent,fontSize:25,fontWeight:'700'},disabled:{opacity:.35},
 detailButton:{backgroundColor:'#251C3A',borderWidth:1,borderColor:'#65518C',padding:12,borderRadius:10,alignItems:'center'},detailButtonText:{color:'#DDCCFF',fontWeight:'700',fontSize:14},
 row:{borderTopWidth:1,borderTopColor:c.border,paddingTop:10,gap:6},rowTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},
 amount:{fontSize:15,color:c.text,fontWeight:'800',textAlign:'right',flexShrink:1},change:{fontSize:13,fontWeight:'700',lineHeight:18},up:{color:c.positive},down:{color:c.danger}
});
