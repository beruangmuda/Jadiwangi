import {formatIntegerInput} from './numberInput';
import {LocalizedNumberInput} from './LocalizedNumberInput';
import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {formatPayrollRupiah as rp,payrollColors as c} from './PayrollScreen';
import {jakartaDate,parseAmount,type LedgerEntry,type Outlet} from './finance';
import {historicalExpenseCategory,displayLedgerCategory} from './expenseCategories';
import {ledgerCategories,ledgerMethods,ledgerChanges,validateLedgerChanges,type LedgerChanges} from './ledgerManagement';
import {formatReportDate,reportPeriod,moveMonth,dateInputValue,formatDateInput,parseReportDate} from './expenseReport';
import {FilterDropdown} from './FilterDropdown';
import {parseJerrycans,parseJerrycanAnswer,withJerrycanNote} from './detergentCycle';
type Props={outlet:Outlet;busy:boolean;load:(start:string,end:string)=>Promise<LedgerEntry[]>;revise:(old:LedgerEntry,change:LedgerChanges|null)=>Promise<LedgerEntry|null>};
const accent='#F6ACD2',danger='#FF829D';
function Action({label,onPress,disabled=false,destructive=false,primary=false}:{label:string;onPress:()=>void;disabled?:boolean;destructive?:boolean;primary?:boolean}){
 return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.action,primary&&s.primary,destructive&&s.destructive,disabled&&s.disabled]}><Text style={[s.actionText,primary&&{color:'#29172B'},destructive&&{color:danger}]}>{label}</Text></Pressable>;
}
function Editor({row,busy,onSave,onCancel}:{row:LedgerEntry;busy:boolean;onSave:(c:LedgerChanges)=>void;onCancel:()=>void}){
 const [form,setForm]=useState(()=>({...ledgerChanges(row),category:row.kind==='expense'?historicalExpenseCategory(row)??'':row.category})),[amount,setAmount]=useState(String(row.amount)),[date,setDate]=useState(dateInputValue(row.business_date));
 const [qty,setQty]=useState(()=>String(parseJerrycans(row.note)??'')),[open,setOpen]=useState<'category'|'method'|''>(''),[error,setError]=useState('');
 const detergent=form.kind==='expense'&&form.category==='Detergen',options=form.kind==='expense'?[...ledgerCategories.expense]:[...new Set([...ledgerCategories.income,form.category])];
 function save(){
  try{const business_date=parseReportDate(date),n=parseAmount(amount);if(!business_date||!n)throw Error('Periksa tanggal dan nominal transaksi.');
   let note=form.note.trim();
   if(detergent){const q=parseJerrycanAnswer(qty);if(q===null&&!/^(tidak tahu|belum tahu|bukan jerigen)$/i.test(qty.trim())&&!(!qty.trim()&&parseJerrycans(row.note)===null&&row.category===form.category&&row.note===form.note))throw Error('Isi jumlah jerigen atau ketik tidak tahu.');
    if(q!==null||qty.trim())note=withJerrycanNote(note||'Pembelian detergen',q);
   }
   onSave(validateLedgerChanges({...form,business_date,amount:n,note,method:form.kind==='expense'?(row.kind==='expense'?row.method:'other'):form.method},jakartaDate()));setError('');
  }catch(e){setError(e instanceof Error?e.message:'Data belum valid.');}
 }
 return <View style={s.editor}><Text style={s.title}>Revisi transaksi</Text>
 <Text style={s.label}>Jenis transaksi</Text><View style={s.actions}>{(['income','expense'] as const).map(kind=><Pressable key={kind} accessibilityRole="button" accessibilityState={{selected:kind===form.kind}} disabled={busy} onPress={()=>{if(kind!==form.kind)setForm(v=>({...v,kind,category:kind==='expense'?'':ledgerCategories[kind][0],method:kind==='expense'?'other':'cash'}))}} style={[s.segment,kind===form.kind&&s.active]}><Text style={s.actionText}>{kind==='income'?'Pemasukan':'Pengeluaran'}</Text></Pressable>)}</View>
 <Text style={s.label}>Tanggal (DD-MM-YYYY)</Text><TextInput accessibilityLabel="Tanggal transaksi" style={s.input} value={date} onChangeText={v=>setDate(formatDateInput(v))} keyboardType="number-pad" editable={!busy}/>
 <Text style={s.label}>Nominal (Rp)</Text><LocalizedNumberInput accessibilityLabel="Nominal revisi" style={s.input} value={amount} onChangeText={setAmount} editable={!busy}/>
 <Text style={s.label}>Kategori</Text><FilterDropdown label="Kategori transaksi" value={form.category} options={options.map(v=>({value:v,label:v}))} expanded={open==='category'} onExpandedChange={v=>setOpen(v?'category':'')} onChange={category=>setForm(v=>({...v,category}))} disabled={busy}/>
 {form.kind==='income'&&<><Text style={s.label}>Metode pembayaran</Text><FilterDropdown label="Metode pembayaran" value={form.method} options={ledgerMethods.map(([value,label])=>({value,label}))} expanded={open==='method'} onExpandedChange={v=>setOpen(v?'method':'')} onChange={method=>setForm(v=>({...v,method}))} disabled={busy}/></>}
 {detergent&&<><Text style={s.label}>Jumlah jerigen detergen</Text><TextInput accessibilityLabel="Jumlah jerigen revisi" style={s.input} value={qty} onChangeText={v=>setQty(/^[0-9.]*$/.test(v)?formatIntegerInput(v,qty):v)} placeholder="Jumlah atau tidak tahu" placeholderTextColor={c.muted} editable={!busy}/></>}
 <Text style={s.label}>Catatan</Text><TextInput accessibilityLabel="Catatan revisi" style={s.input} value={form.note} onChangeText={note=>setForm(v=>({...v,note}))} maxLength={500} editable={!busy} multiline/>
 {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}<View style={s.actions}><Action label="Simpan revisi" primary onPress={save} disabled={busy}/><Action label="Batal" onPress={onCancel} disabled={busy}/></View></View>
}
export function ManageTransactions({outlet,busy,load,revise}:Props){
 const today=jakartaDate(),[expanded,setExpanded]=useState(false),[month,setMonth]=useState(today.slice(0,7)),[filter,setFilter]=useState<'all'|'income'|'expense'>('all'),[query,setQuery]=useState('');
 const [rows,setRows]=useState<LedgerEntry[]>([]),[loading,setLoading]=useState(false),[loaded,setLoaded]=useState(''),[retry,setRetry]=useState(0),[editing,setEditing]=useState<string|null>(null),[deleting,setDeleting]=useState<string|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[saving,setSaving]=useState(false),[limit,setLimit]=useState(20);const lock=useRef(false);
 const period=reportPeriod(today,'month',month);
 useEffect(()=>{if(!expanded)return;let live=true;setLoading(true);setError('');setLoaded('');load(period.start,period.end).then(r=>{if(live){setRows(r);setLoaded(month);}}).catch(e=>{if(live)setError(e instanceof Error?e.message:'Daftar belum dapat dimuat.');}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[expanded,month,retry,load,period.start,period.end]);
 const blocked=busy||saving||loading;
 function move(step:number){setEditing(null);setDeleting(null);setNotice('');setLimit(20);setMonth(m=>moveMonth(m,step));}
 async function mutate(row:LedgerEntry,change:LedgerChanges|null){if(lock.current||blocked||loaded!==month)return;lock.current=true;setSaving(true);setError('');setNotice('');
  try{const saved=await revise(row,change);setRows(old=>[...old.filter(r=>r.id!==row.id),...(saved&&saved.business_date.slice(0,7)===month?[saved]:[])].sort((a,b)=>b.business_date.localeCompare(a.business_date)||b.id.localeCompare(a.id)));setEditing(null);setDeleting(null);setNotice(change?'Revisi tersimpan.':'Transaksi dihapus.');}
  catch(e){setError((e instanceof Error?e.message:'Operasi belum terkonfirmasi.')+' Muat ulang sebelum melanjutkan.');setLoaded('');setEditing(null);setDeleting(null);}
  finally{setSaving(false);lock.current=false;}
 }
 const search=query.trim().toLowerCase(),filtered=loaded===month?rows.filter(r=>(filter==='all'||r.kind===filter)&&(!search||(displayLedgerCategory(r)+' '+r.category+' '+r.note+' '+r.amount+' '+rp(r.amount)).toLowerCase().includes(search))):[];
 return <View style={s.card}><Pressable accessibilityRole="button" accessibilityState={{expanded}} disabled={saving} onPress={()=>{setExpanded(v=>!v);setEditing(null);setDeleting(null);setNotice('');}} style={s.header}><View style={{flex:1}}><Text style={s.title}>Kelola transaksi</Text><Text style={s.muted}>Revisi atau hapus transaksi</Text></View><Text style={s.chevron}>{expanded?'−':'+'}</Text></Pressable>
 {expanded&&<><Text style={s.muted}>Outlet aktif: {outlet.name}</Text><View style={s.actions}><Action label="‹" onPress={()=>move(-1)} disabled={blocked||month<='1900-01'}/><View style={{flex:1,justifyContent:'center',alignItems:'center'}}><Text style={s.label}>{period.label}</Text></View><Action label="›" onPress={()=>move(1)} disabled={blocked||month>=today.slice(0,7)}/></View>
 <View style={s.actions}>{(['all','expense','income'] as const).map(k=><Pressable key={k} accessibilityRole="button" accessibilityState={{selected:filter===k}} disabled={saving} onPress={()=>{setFilter(k);setEditing(null);setDeleting(null);setLimit(20)}} style={[s.segment,filter===k&&s.active]}><Text style={s.actionText}>{k==='all'?'Semua':k==='expense'?'Pengeluaran':'Pemasukan'}</Text></Pressable>)}</View>
 <TextInput accessibilityLabel="Cari transaksi" placeholder="Cari kategori, catatan, nominal" placeholderTextColor={c.muted} style={s.input} value={query} editable={!saving} onChangeText={v=>{setQuery(v);setEditing(null);setDeleting(null);setLimit(20)}}/>
 {loading?<ActivityIndicator color={accent}/>:!!error?<><Text accessibilityRole="alert" style={s.error}>{error}</Text><Action label="Muat ulang transaksi" disabled={blocked} onPress={()=>setRetry(v=>v+1)}/></>:<Text style={s.muted}>{filtered.length} transaksi</Text>}
 {!!notice&&<Text accessibilityLiveRegion="polite" style={s.success}>{notice}</Text>}
 {loaded===month&&filtered.slice(0,limit).map(row=><View key={row.id} style={s.row}><View style={s.rowTop}><View style={{flex:1,minWidth:0}}><Text style={s.label}>{displayLedgerCategory(row)}</Text><Text style={s.muted}>{formatReportDate(row.business_date)} · {row.kind==='expense'?'Pengeluaran':'Pemasukan'}</Text>{!!row.note&&<Text style={s.muted}>{row.note}</Text>}</View><Text style={[s.amount,{color:row.kind==='expense'?danger:c.positive}]}>{row.kind==='expense'?'−':'+'}{rp(row.amount)}</Text></View>
 {editing===row.id?<Editor row={row} busy={blocked} onSave={change=>void mutate(row,change)} onCancel={()=>setEditing(null)}/>:deleting===row.id?<View style={s.editor}><Text style={s.error}>Hapus transaksi {rp(row.amount)}? Data tidak dapat dikembalikan dan laporan akan berubah.</Text><View style={s.actions}><Action label="Ya, hapus" destructive disabled={blocked} onPress={()=>void mutate(row,null)}/><Action label="Batal" disabled={blocked} onPress={()=>setDeleting(null)}/></View></View>:<View style={s.actions}><Action label="Edit" disabled={blocked} onPress={()=>{setEditing(row.id);setDeleting(null);setNotice('')}}/><Action label="Hapus" destructive disabled={blocked} onPress={()=>{setDeleting(row.id);setEditing(null);setNotice('')}}/></View>}</View>)}
 {filtered.length>limit&&<Action label="Tampilkan lebih banyak" disabled={saving} onPress={()=>setLimit(v=>v+20)}/>}</>}
 </View>
}
const s=StyleSheet.create({card:{backgroundColor:c.surface,borderWidth:1,borderColor:c.border,borderRadius:18,padding:16,gap:12,maxWidth:700,width:'100%',alignSelf:'center'},header:{flexDirection:'row',alignItems:'center',gap:12,minHeight:44},title:{fontSize:20,fontWeight:'800',color:c.text},chevron:{fontSize:24,fontWeight:'700',color:accent},muted:{fontSize:12,color:c.muted,lineHeight:18},label:{fontSize:14,fontWeight:'700',color:c.text},row:{borderTopWidth:1,borderTopColor:c.border,paddingTop:12,gap:10},rowTop:{flexDirection:'row',alignItems:'flex-start',gap:8},amount:{fontSize:15,fontWeight:'800'},actions:{flexDirection:'row',gap:7,alignItems:'center',flexWrap:'wrap'},action:{minHeight:40,paddingHorizontal:12,borderWidth:1,borderColor:c.border,borderRadius:10,justifyContent:'center',alignItems:'center',backgroundColor:c.input},primary:{backgroundColor:accent,borderColor:accent},destructive:{borderColor:'#694050'},actionText:{fontSize:13,fontWeight:'700',color:c.text,textAlign:'center'},disabled:{opacity:.45},segment:{flex:1,minWidth:0,minHeight:44,paddingHorizontal:3,alignItems:'center',justifyContent:'center',borderRadius:10,borderWidth:1,borderColor:c.border},active:{borderColor:accent,backgroundColor:'#39263A'},editor:{padding:12,borderRadius:12,backgroundColor:c.paper,gap:9},input:{minHeight:44,padding:10,fontSize:15,color:c.text,backgroundColor:c.input,borderWidth:1,borderColor:c.border,borderRadius:10},error:{color:danger,fontSize:13,lineHeight:19},success:{color:c.positive,fontSize:13}});
