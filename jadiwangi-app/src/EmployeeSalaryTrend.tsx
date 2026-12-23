import {useState} from 'react';
import {StyleSheet,Text,View} from 'react-native';
import type {Book} from './data';
import {employeeSalaryTrend,employeeTrendOptions} from './employeeSalaryTrend';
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
export function EmployeeSalaryTrend({book,year}:{book:Book;year:number}){
 const [selected,setSelected]=useState(''),[open,setOpen]=useState(false);
 const options=employeeTrendOptions(book),employee=options.find(o=>o.value===selected)??options[0];
 const rows=employee?employeeSalaryTrend(book,year,employee.value):[];
 const recorded=rows.filter(row=>row.net!==null);
 const total=recorded.reduce((sum,row)=>sum+(row.net??0),0),max=Math.max(1,...recorded.map(row=>Math.abs(row.net??0)));
 const last=recorded.at(-1);
 const previousLabel=last?months[Number(last.month.slice(5))-1]:'';
 return <View style={s.card}>
  <Text accessibilityRole="header" style={s.title}>Tren gaji pegawai</Text>
  <Text style={s.muted}>Gaji bersih yang diterima setelah kasbon dan potongan. Bandingkan setiap bulan pada {year}.</Text>
  <Text style={s.label}>Pilih pegawai</Text>
  <FilterDropdown label="Pilih pegawai" value={employee?.value} options={options} expanded={open} onExpandedChange={setOpen} onChange={setSelected} placeholder="Belum ada pegawai"/>
  {!employee?<Text style={s.muted}>Daftarkan pegawai atau simpan slip gaji untuk melihat tren.</Text>:<>
   <View style={s.summary}>
    <View style={s.metric}><Text style={s.muted}>Total gaji tercatat</Text><Text style={s.big}>{recorded.length?rp(total):'—'}</Text><Text style={s.muted}>{recorded.length} dari 12 bulan</Text></View>
    <View style={s.metric}><Text style={s.muted}>Rata-rata per bulan tercatat</Text><Text style={s.big}>{recorded.length?rp(Math.round(total/recorded.length)):'—'}</Text><Text style={s.muted}>Bulan tanpa data tidak dihitung</Text></View>
   </View>
   {last&&<View style={s.latest}><Text style={s.label}>{previousLabel} · {rp(last.net??0)}</Text><Text style={[s.change,last.change!==null&&last.change>0?s.up:last.change!==null&&last.change<0?s.down:s.muted]}>{changeLabel(last.change,last.percent)}</Text><Text style={s.muted}>Dibandingkan bulan sebelumnya</Text></View>}
   {!recorded.length&&<Text style={s.muted}>Belum ada slip gaji tercatat untuk pegawai ini pada {year}.</Text>}
   {rows.map((row,i)=>{
      const tone=row.change===null?c.muted:row.change>0?c.positive:row.change<0?c.danger:c.muted;
      const width=(Math.abs(row.net??0)/max*100)+'%' as `${number}%`;
      return <View key={row.month} style={s.row}>
       <View style={s.rowTop}><Text style={s.label}>{months[i]}</Text><Text style={[s.amount,row.net===null&&s.muted]}>{row.net===null?'Belum ada data':rp(row.net)}</Text></View>
       {row.net!==null&&<><View accessibilityElementsHidden importantForAccessibility="no" style={s.track}><View style={[s.bar,{width,backgroundColor:row.net<0?c.danger:c.accent}]}/></View><Text style={[s.change,{color:tone}]}>{changeLabel(row.change,row.percent)}</Text></>}
      </View>;
   })}
   <Text style={s.muted}>Perubahan dihitung dari bulan tepat sebelumnya, termasuk Desember tahun lalu untuk Januari. Persentase hanya tersedia jika gaji sebelumnya lebih dari Rp0. Bulan tanpa slip tidak dianggap Rp0.</Text>
  </>}
 </View>;
}
const s=StyleSheet.create({
 card:{backgroundColor:c.surface,borderRadius:18,borderWidth:1,borderColor:c.border,padding:16,gap:12},
 title:{color:c.text,fontSize:22,fontWeight:'800'},label:{color:c.text,fontSize:14,fontWeight:'700'},muted:{color:c.muted,fontSize:13,lineHeight:19},
 summary:{gap:8,flexDirection:'row',flexWrap:'wrap'},metric:{flexGrow:1,flexBasis:140,backgroundColor:c.input,borderRadius:12,padding:12,gap:6},big:{color:c.text,fontWeight:'800',fontSize:20},latest:{padding:12,gap:5,borderRadius:12,borderWidth:1,borderColor:c.border},
 row:{borderTopWidth:1,borderTopColor:c.border,paddingTop:10,gap:6},rowTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:8},
 amount:{fontSize:15,color:c.text,fontWeight:'800',textAlign:'right',flexShrink:1},change:{fontSize:13,fontWeight:'700',lineHeight:18},up:{color:c.positive},down:{color:c.danger},track:{height:7,backgroundColor:c.input,borderRadius:8,overflow:'hidden'},bar:{height:7,borderRadius:8}
});
