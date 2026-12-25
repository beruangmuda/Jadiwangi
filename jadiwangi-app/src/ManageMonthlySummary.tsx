import {LocalizedNumberInput} from './LocalizedNumberInput';
import React,{useEffect,useState} from 'react';
import {Pressable,Text,TextInput,View,StyleSheet} from 'react-native';
import {FilterDropdown} from './FilterDropdown';
import {formatPayrollMonth,formatPayrollRupiah as rp,payrollColors as c} from './PayrollScreen';
import {jakartaMonth,type Book} from './data';
import type {Outlet} from './finance';
import {parseSummaryAmount,validateMonthlySummary,type MonthlySummary} from './monthlySummary';
type Props={outlet:Outlet;book:Book;busy:boolean;save:(row:MonthlySummary,create:boolean)=>Promise<void>};
const months=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
function Action({label,onPress,disabled=false,primary=false}:{label:string;onPress:()=>void;disabled?:boolean;primary?:boolean}){
 return <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={[s.button,primary&&s.primary,disabled&&{opacity:.45}]}><Text style={[s.buttonText,primary&&{color:'#25162B'}]}>{label}</Text></Pressable>;
}
export function ManageMonthlySummary({outlet,book,busy,save}:Props){
 const today=jakartaMonth(),cy=Number(today.slice(0,4)),records=book.summaries??[];
 const [expanded,setExpanded]=useState(false),[year,setYear]=useState(cy),[month,setMonth]=useState(()=>Array.from({length:12},(_,i)=>cy+'-'+String(i+1).padStart(2,'0')).find(m=>m<=today&&!records.some(r=>r.month===m))??today),[menu,setMenu]=useState(false);
 const existing=records.find(r=>r.month===month),[form,setForm]=useState({turnover:'',received:'',expenses:'',rent:''}),[error,setError]=useState(''),[notice,setNotice]=useState(''),[confirm,setConfirm]=useState(false),[saving,setSaving]=useState(false);
 const applicableRent=[...records.map(r=>({month:r.month,rent:r.annualRent})),...book.months.map(r=>({month:r.month,rent:r.annualRent}))].filter(r=>r.month<=year+'-12'&&r.rent!=null).sort((a,b)=>b.month.localeCompare(a.month))[0]?.rent??null;
 const options=months.map((label,i)=>({value:year+'-'+String(i+1).padStart(2,'0'),label})).filter(o=>o.value<=today).map(o=>({...o,label:o.label+(records.some(r=>r.month===o.value)?' · Terisi':' · Belum diisi')}));
 useEffect(()=>{setForm({turnover:existing?String(existing.turnover):'',received:existing?String(existing.received):'',expenses:existing?String(existing.expenses):'',rent:existing?.annualRent!=null?String(existing.annualRent):applicableRent!=null?String(applicableRent):''});setError('');setConfirm(false);},[month,existing?.turnover,existing?.received,existing?.expenses,existing?.annualRent,applicableRent]);
 function changeYear(y:number){setYear(y);setMonth(y===cy?today:y+'-01');setNotice('');setMenu(false);}
 function validated():MonthlySummary{
  const turnover=parseSummaryAmount(form.turnover),received=parseSummaryAmount(form.received),expenses=parseSummaryAmount(form.expenses),rent=form.rent.trim()?parseSummaryAmount(form.rent):null;
  if(turnover===null||received===null||expenses===null||(form.rent.trim()&&rent===null))throw Error('Isi omzet, revenue diterima dan pengeluaran total. Gunakan 0 hanya jika memang nol.');
  return validateMonthlySummary({month,turnover,received,expenses,annualRent:rent,source:'manual'},today);
 }
 function prepare(){try{validated();setError('');setConfirm(true);}catch(e){setError(e instanceof Error?e.message:'Periksa isian.');}}
 async function submit(){if(busy||saving)return;setSaving(true);setError('');try{await save(validated(),!existing);setConfirm(false);setNotice('Ringkasan tersimpan untuk '+formatPayrollMonth(month)+'.');}catch(e){setError(e instanceof Error?e.message:'Ringkasan belum tersimpan.');}finally{setSaving(false)}}
 const blocked=busy||saving;const received=parseSummaryAmount(form.received),expenses=parseSummaryAmount(form.expenses);
 return <View style={s.card}><Pressable accessibilityRole="button" accessibilityState={{expanded}} disabled={blocked} onPress={()=>{setExpanded(v=>!v);setConfirm(false)}} style={s.top}><View style={{flex:1}}><Text style={s.title}>Data ringkasan bulanan</Text><Text style={s.muted}>Tambah atau edit angka histori</Text></View><Text style={s.chevron}>{expanded?'−':'+'}</Text></Pressable>
 {expanded&&<><Text style={s.muted}>Outlet aktif: {outlet.name}</Text><View style={s.top}><Action label="‹" disabled={blocked||year<=1900} onPress={()=>changeYear(year-1)}/><Text style={s.title}>{year}</Text><Action label="›" disabled={blocked||year>=cy} onPress={()=>changeYear(year+1)}/></View><Text style={s.label}>Bulan ({options.filter(o=>records.some(r=>r.month===o.value)).length}/{options.length} terisi)</Text><FilterDropdown label="Bulan ringkasan" value={month} options={options} expanded={menu} onExpandedChange={setMenu} onChange={m=>{setMonth(m);setNotice('')}} disabled={blocked}/>
 {existing&&<Text style={s.muted}>{existing.source==='pdf'?'Data dari Executive Summary PDF':'Ringkasan manual tersimpan'}</Text>}
 {([['turnover','Omzet'],['received','Revenue diterima'],['expenses','Pengeluaran total'],['rent','Target sewa ruko per tahun (opsional)']] as const).map(([key,label])=><View key={key} style={{gap:5}}><Text style={s.label}>{label} (Rp)</Text><LocalizedNumberInput accessibilityLabel={label} style={s.input} value={form[key]} placeholder="Isi nominal" placeholderTextColor={c.muted} editable={!blocked&&!confirm} onChangeText={v=>setForm(f=>({...f,[key]:v}))}/></View>)}
 <View style={s.total}><Text style={s.label}>Pendapatan bersih</Text><Text style={[s.title,{color:received!==null&&expenses!==null&&received-expenses<0?c.danger:c.positive}]}>{received===null||expenses===null?'—':rp(received-expenses)}</Text></View>
 <Text style={s.muted}>Ringkasan ini akan dipakai untuk laporan tahunan bulan tersebut, bukan ditambahkan ke transaksi/gaji. Rincian transaksi tetap tersimpan.</Text>
 {confirm?<View style={s.confirm}><Text style={s.label}>Simpan angka ringkasan {formatPayrollMonth(month)} untuk {outlet.name}?</Text><View style={s.actions}><Action label="Ya, simpan" primary disabled={blocked} onPress={()=>void submit()}/><Action label="Batal" disabled={blocked} onPress={()=>setConfirm(false)}/></View></View>:<Action label={existing?'Simpan revisi ringkasan':'Tambah ringkasan'} primary disabled={blocked} onPress={prepare}/>}
 {!!error&&<Text accessibilityRole="alert" style={{color:c.danger}}>{error}</Text>}{!!notice&&<Text accessibilityLiveRegion="polite" style={{color:c.positive}}>{notice}</Text>}</>}
 </View>;
}
const s=StyleSheet.create({card:{padding:16,gap:11,width:'100%',maxWidth:700,alignSelf:'center',backgroundColor:c.surface,borderWidth:1,borderColor:c.border,borderRadius:18},top:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10,minHeight:44},title:{fontSize:20,fontWeight:'800',color:c.text},muted:{fontSize:12,lineHeight:18,color:c.muted},chevron:{fontSize:24,color:'#F6ACD2',fontWeight:'800'},label:{fontSize:14,fontWeight:'700',color:c.text},input:{minHeight:44,padding:11,fontSize:16,borderWidth:1,borderColor:c.border,borderRadius:10,backgroundColor:c.input,color:c.text},button:{minHeight:44,paddingHorizontal:12,justifyContent:'center',alignItems:'center',backgroundColor:'#251C3A',borderWidth:1,borderColor:'#65518C',borderRadius:10},buttonText:{fontWeight:'700',fontSize:14,color:c.text},primary:{backgroundColor:'#F6ACD2',borderColor:'#F6ACD2'},actions:{flexDirection:'row',gap:8,flexWrap:'wrap'},total:{backgroundColor:c.input,padding:12,borderRadius:12,gap:6},confirm:{gap:10,borderWidth:1,borderColor:'#F6ACD2',padding:12,borderRadius:12}});
