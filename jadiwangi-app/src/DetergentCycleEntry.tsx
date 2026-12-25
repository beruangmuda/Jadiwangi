import {LocalizedNumberInput} from './LocalizedNumberInput';
import {useState,useRef} from 'react';
import {Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import type {CycleActual,DetergentCycle,MonthlyActual,ActualVolume} from './detergentCycle';
import {cycleSegments} from './detergentCycle';
import {parsePayrollNumber} from './payroll';
import {parseStockQuantity} from './detergentStock';
import {payrollColors as c} from './PayrollScreen';
const display=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
const date=(v:string)=>v.split('-').reverse().join('-');
type Props={cycle:DetergentCycle;outletName?:string;lookup:(month:string)=>MonthlyActual;actual?:CycleActual;onSave:(record:CycleActual)=>Promise<void>;onCancel:()=>void};
export function DetergentCycleEntry({cycle,outletName,lookup,actual,onSave,onCancel}:Props){
 const segments=cycleSegments(cycle,lookup,actual);
 const [values,setValues]=useState<Record<string,{washingKg:string;ironingKg:string;pcs:string}>>(()=>Object.fromEntries(segments.filter(s=>!s.automatic).map(s=>[s.key,{washingKg:s.volume==null?'':String(s.volume.washingKg),ironingKg:s.volume==null?'':String(s.volume.ironingKg),pcs:s.volume==null?'':String(s.volume.pcs)}])));
 const [stock,setStock]=useState(actual?.stockBeforeNext===undefined?'':String(actual.stockBeforeNext));
 const [busy,setBusy]=useState(false),[error,setError]=useState('');const lock=useRef(false);
 async function submit(){
  if(lock.current||!cycle.end)return;
  const left=parseStockQuantity(stock);if(left===null){setError('Isi sisa jerigen fisik tepat sebelum order berikutnya.');return;}
  const manualSegments:Record<string,Partial<ActualVolume>>={};
  for(const seg of segments.filter(s=>!s.automatic)){
   const v=values[seg.key];const manual:Partial<ActualVolume>={};
   for(const key of ['washingKg','ironingKg','pcs'] as const){
    if(seg.auto[key]!==undefined)continue;
    const text=v?.[key];if(!text?.trim()){setError('Lengkapi jumlah aktual yang belum tersedia. Isi 0 jika tidak ada.');return;}
    const n=parsePayrollNumber(text);
    if(n===null||n>100000000||(key==='pcs'&&!Number.isSafeInteger(n))){setError('Isi kg nol atau lebih dan jumlah pcs bulat yang valid.');return;}
    manual[key]=n;
   }
   manualSegments[seg.key]=manual;
  }
  setError('');setBusy(true);lock.current=true;try{await onSave({startDate:cycle.date,endDate:cycle.end,manualSegments,stockBeforeNext:left});}catch(e){setError(e instanceof Error?e.message:'Data belum tersimpan.');}finally{lock.current=false;setBusy(false);}
 }
 return <View style={s.box}>
 <Text accessibilityRole="header" style={s.title}>Lengkapi volume detergen aktual</Text>
 {outletName&&<Text style={s.muted}>{outletName}</Text>}
 <Text style={s.label}>{date(cycle.date)} sampai sebelum {cycle.end?date(cycle.end):'pembelian berikutnya'}</Text>
 <Text style={s.muted}>Bulan penuh dengan slip gaji lengkap otomatis ditarik dari Gaji. Isi hanya rentang yang belum tersedia. Tidak ada pembagian berdasarkan jumlah hari.</Text>
 {segments.map(seg=><View key={seg.key} style={s.section}>
   <Text style={s.label}>{date(seg.start)} – sebelum {date(seg.end)}</Text>
   {seg.automatic&&seg.volume?<View><Text style={s.good}>Otomatis dari slip gaji lengkap</Text><Text style={s.muted}>Cuci {display.format(seg.volume.washingKg)} kg · Setrika {display.format(seg.volume.ironingKg)} kg · {display.format(seg.volume.pcs)} pcs</Text></View>:<>
   <Text style={s.muted}>Masukkan jumlah aktual untuk rentang tanggal ini:</Text>
   {([['washingKg','Cuci kiloan aktual (kg)'],['ironingKg','Setrika aktual (kg)'],['pcs','Cuci satuan aktual (pcs)']] as const).map(([key,label])=>seg.auto[key]!==undefined?<View key={key}><Text style={s.good}>{label}: {display.format(seg.auto[key]!)}</Text><Text style={s.muted}>Otomatis dari slip gaji</Text></View>:<View key={key}><Text style={s.label}>{label}</Text><LocalizedNumberInput decimal={key!=='pcs'} accessibilityLabel={label+' '+seg.start} style={s.input} value={values[seg.key]?.[key]??''} editable={!busy} onChangeText={v=>setValues(old=>({...old,[seg.key]:{...old[seg.key],[key]:v}}))}/></View>)}</>}
 </View>)}
 <Text style={s.label}>Sisa jerigen fisik sebelum order berikutnya</Text>
 <LocalizedNumberInput decimal accessibilityLabel="Sisa jerigen sebelum order" style={s.input} value={stock} onChangeText={setStock} editable={!busy} placeholder="Isi hasil cek fisik" placeholderTextColor={c.muted}/>
 <Text style={s.muted}>Reorder point 1 jerigen. Jangan isi 1 jika jumlah nyata berbeda.</Text>
 {!!error&&<Text accessibilityRole="alert" style={{color:c.danger}}>{error}</Text>}
 <View style={s.actions}><Pressable accessibilityRole="button" disabled={busy} style={s.button} onPress={()=>void submit()}><Text style={s.btnText}>{busy?'Menyimpan…':'Simpan siklus aktual'}</Text></Pressable><Pressable accessibilityRole="button" disabled={busy} style={s.button} onPress={onCancel}><Text style={s.btnText}>Isi nanti</Text></Pressable></View>
 </View>;
}
const s=StyleSheet.create({box:{backgroundColor:c.surface,padding:16,borderRadius:14,borderWidth:1,borderColor:c.border,gap:10},title:{fontSize:20,fontWeight:'800',color:c.text},label:{color:c.text,fontWeight:'700',fontSize:14,marginBottom:4},muted:{color:c.muted,fontSize:13,lineHeight:18},good:{color:c.positive,fontWeight:'700'},section:{borderWidth:1,borderColor:c.border,borderRadius:10,padding:12,gap:8},input:{minHeight:44,color:c.text,backgroundColor:c.input,borderRadius:8,borderWidth:1,borderColor:c.border,padding:10,fontSize:16},actions:{flexDirection:'row',gap:8,flexWrap:'wrap'},button:{padding:12,borderRadius:9,backgroundColor:'#39265B',minHeight:44,justifyContent:'center'},btnText:{color:'#DDCCFF',fontWeight:'700'}});
