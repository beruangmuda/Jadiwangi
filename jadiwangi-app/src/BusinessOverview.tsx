import {useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import type {Book,MonthRecord} from './data';
import type {LedgerEntry} from './finance';
import {moveMonth} from './expenseReport';
import type {MonthlyReport} from './ReportScreen';
import {calcBusinessReport,costCategories,type MonthlySettings} from './businessReport';
import {formatPayrollRupiah as rp,payrollColors as c} from './PayrollScreen';
import {parsePayrollNumber} from './payroll';

type Props={row:MonthlyReport;book:Book;outletId?:string;demo:boolean;refreshKey:string;load?: (outletId:string,start:string,end:string)=>Promise<LedgerEntry[]>;save?:(record:MonthRecord)=>Promise<void>};
const amount=(n:number|null)=>n===null?'Belum ada data':rp(n);
const percent=(n:number|null)=>n===null?'—':new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format(n)+'%';
const val=(n:number|null|undefined)=>n==null?'':String(n);
function Row({label,value,pct,strong=false}:{label:string;value:number|null;pct?:number|null;strong?:boolean}){
 return <View style={[s.line,strong&&s.strong]}><Text style={s.label}>{label}</Text><View style={{alignItems:'flex-end',flexShrink:0}}><Text style={[s.money,strong&&{fontWeight:'800',color:value===null?c.muted:value>=0?c.positive:c.danger}]}>{amount(value)}</Text>{pct!==undefined&&<Text style={s.muted}>{percent(pct)} omzet</Text>}</View></View>;
}
export function BusinessOverview({row,book,outletId,demo,refreshKey,load,save}:Props){
 const existing=book.months.find(m=>m.month===row.month);
 const earlier=book.months.filter(m=>m.month<row.month).sort((a,b)=>b.month.localeCompare(a.month));
 const inherited=(key:'annualRent'|'productionLaborPct'|'productionUtilityPct')=>existing?.[key]??earlier.find(m=>m[key]!=null)?.[key]??null;
 const settings:MonthlySettings={laundryKg:existing?.laundryKg??null,annualRent:inherited('annualRent'),productionLaborPct:inherited('productionLaborPct'),productionUtilityPct:inherited('productionUtilityPct')};
 const [data,setData]=useState<LedgerEntry[]|null>(demo?(book.ledger??[]):null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const [editing,setEditing]=useState(false),[saving,setSaving]=useState(false),[message,setMessage]=useState('');
 const [form,setForm]=useState({revenue:'',kg:'',rent:'',labor:'',utility:'',complete:false});
 useEffect(()=>{let active=true;setError('');setEditing(false);
 if(demo){setData(book.ledger??[]);return;}
 setData(null);if(!load||!outletId)return;
 load(outletId,row.month+'-01',moveMonth(row.month,1)+'-01').then(v=>{if(active)setData(v)}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Laporan gagal dimuat.');});
 return()=>{active=false};
 },[demo,outletId,row.month,load,refreshKey,retry,demo?book.ledger:undefined]);
 function edit(){setForm({revenue:val(row.revenue),kg:val(settings.laundryKg),rent:val(settings.annualRent),labor:val(settings.productionLaborPct??100),utility:val(settings.productionUtilityPct??100),complete:row.payrollComplete});setMessage('');setEditing(true);}
 async function submit(){
 if(!save||saving)return;
 const integer=(v:string)=>v.trim()?parsePayrollNumber(v):null;
 const revenue=integer(form.revenue),kg=integer(form.kg),rent=integer(form.rent),labor=integer(form.labor),utility=integer(form.utility);
 if([[form.revenue,revenue],[form.rent,rent]].some(([v,n])=>String(v).trim()&&(n===null||!Number.isSafeInteger(n)))){setMessage('Isi omzet dan sewa dalam rupiah bulat, nol atau lebih.');return;}
 if(form.kg.trim()&&(kg===null||kg>100000000||Math.abs(kg*100-Math.round(kg*100))>1e-6)){setMessage('Isi kg cucian dengan maksimal dua angka desimal.');return;}
 if([[form.labor,labor],[form.utility,utility]].some(([v,n])=>String(v).trim()&&(n===null||Number(n)>100||!Number.isInteger(n)))){setMessage('Persentase produksi harus berupa angka bulat 0–100.');return;}
 setSaving(true);setMessage('');
 try{await save({month:row.month,revenue,payrollComplete:form.complete,laundryKg:kg,annualRent:rent,productionLaborPct:labor,productionUtilityPct:utility});setEditing(false);}catch(e){setMessage(e instanceof Error?e.message:'Data belum tersimpan.');}finally{setSaving(false);}
 }
 if(!outletId)return <Text style={s.muted}>Pilih atau buat outlet terlebih dahulu.</Text>;
 if(error)return <View style={s.box}><Text style={{color:c.danger}}>{error}</Text><Pressable accessibilityRole="button" onPress={()=>setRetry(x=>x+1)} style={s.btn}><Text style={s.btnText}>Muat ulang</Text></Pressable></View>;
 if(!data)return <View style={s.box}><ActivityIndicator color={c.accent}/><Text style={s.muted}>Memuat semua transaksi bulan ini…</Text></View>;
 const report=calcBusinessReport({month:row.month,rows:data,revenue:row.revenue,payrollCost:row.payrollCost??row.payrollGross,payrollNet:row.payrollNet,payrollComplete:row.payrollComplete,settings});
 return <View style={s.wrap}>
 <View style={s.hero}><Text style={s.muted}>Sisa setelah gaji & pengeluaran</Text><Text accessibilityLiveRegion="polite" style={[s.heroValue,{color:report.operating===null?c.muted:report.operating>=0?c.positive:c.danger}]}>{amount(report.operating)}</Text><Text style={s.muted}>{report.operating===null?'Lengkapi omzet dan slip gaji.':row.payrollComplete?'Berdasarkan biaya tercatat, sebelum cadangan dan pajak.':'Sementara · data gaji belum ditandai lengkap.'}</Text></View>
 <Row label="Omzet" value={report.turnover}/><Text style={s.muted}>{report.incomeSource==='manual'?'Omzet manual dipakai; pemasukan transaksi tidak ditambahkan lagi.':report.incomeSource==='ledger'?'Total pemasukan yang tercatat bulan ini.':'Masukkan omzet atau catat pemasukan.'}</Text>
 <Row label="Total biaya gaji pegawai" value={report.payrollCost} pct={report.pct(report.payrollCost)}/>
 <Row label="Gaji bersih dibayarkan" value={report.payrollNet}/>
 <Row label="Omzet setelah gaji" value={report.afterPayroll} strong/>
 <Text style={s.muted}>Biaya gaji = gaji kotor dikurangi potongan terlambat; kasbon adalah pembayaran di muka, bukan pengurang biaya. Gaji bersih adalah nominal slip setelah kasbon.</Text>
 <Text style={s.heading}>Pengeluaran & proporsi omzet</Text>
 {costCategories.filter(k=>k!=='Tabungan sewa ruko'&&k!=='Pembayaran gaji/kasbon').map(k=><Row key={k} label={k} value={report.costs[k]} pct={report.pct(report.costs[k])}/>)}
 <Row label="Total pengeluaran selain gaji" value={report.expenses} pct={report.pct(report.expenses)} strong/>
 {!!report.salaryTransactions&&<Text style={s.muted}>Pembayaran gaji/kasbon tercatat {rp(report.salaryTransactions)} dipisahkan, tidak ditambahkan lagi ke biaya gaji. Cocokkan dengan slip.</Text>}
 {!!report.costs['Petty cash']&&<Text style={s.muted}>Petty cash dihitung sebagai pengeluaran sesuai praktikmu. Jangan catat ulang transaksi yang sudah dibiayai dari penarikan tersebut.</Text>}
 <View style={s.box}><Text style={s.heading}>Saving sewa ruko</Text>
 <Row label="Target sewa per tahun" value={settings.annualRent??null}/>
 <Row label="Target tabungan per bulan" value={report.targetRent} pct={report.pct(report.targetRent)}/>
 <Row label="Tabungan tercatat" value={report.reserves}/>
 <Row label="Alokasi yang dipakai" value={report.reserve} pct={report.pct(report.reserve)}/>
 <Row label="Sisa setelah saving sewa" value={report.available} strong/>
 <Text style={s.muted}>Target tahunan ÷ 12. Alokasi memakai nilai terbesar antara target dan tabungan tercatat, tidak dihitung dua kali. Saving bukan biaya operasional.</Text>
 </View>
 <View style={s.box}><Text style={s.heading}>Estimasi COGS</Text><Text style={[s.heroValue,{color:c.accent}]}>{amount(report.cogsPerKg)}{report.cogsPerKg!==null?' / kg':''}</Text>
 <View style={s.line}><Text style={s.label}>Jumlah cucian</Text><Text style={s.money}>{settings.laundryKg==null?'Belum diisi':new Intl.NumberFormat('id-ID').format(settings.laundryKg)+' kg'}</Text></View>
 <Row label="Bahan laundry (pembelian)" value={report.costs['Bahan laundry']}/>
 <Row label={'Gaji produksi ('+report.laborPct+'%)'} value={report.productionLabor}/>
 <Row label={'Listrik & PAM produksi ('+report.utilityPct+'%)'} value={report.productionUtility}/>
 <Row label="Total estimasi COGS" value={report.cogs} pct={report.pct(report.cogs)} strong/>
 <Text style={s.muted}>Estimasi pembelian bahan + alokasi gaji dan utilitas produksi. Isi kg aktual untuk COGS/kg; bukan harga pokok akuntansi final (belum ada mutasi stok). Porsi 100% adalah asumsi awal yang bisa disesuaikan.</Text>
 </View>
 {save&&(editing?<View style={s.box}><Text style={s.heading}>Input bulanan</Text>
 {([['revenue','Omzet manual (Rp)','Kosong = pemasukan tercatat'],['kg','Cucian selesai (kg)','Contoh 2000'],['rent','Sewa ruko per tahun (Rp)','Contoh 36.000.000'],['labor','Porsi gaji produksi (%)','0–100'],['utility','Porsi listrik & PAM produksi (%)','0–100']] as const).map(([key,label,placeholder])=><View key={key} style={{gap:5}}><Text style={s.label}>{label}</Text><TextInput accessibilityLabel={label} style={s.input} inputMode="decimal" keyboardType="decimal-pad" editable={!saving} placeholder={placeholder} placeholderTextColor={c.muted} value={form[key]} onChangeText={v=>setForm(x=>({...x,[key]:v}))}/></View>)}
 <View style={s.line}><Text style={s.label}>Data gaji bulan ini lengkap</Text><Switch accessibilityLabel="Data gaji bulan ini lengkap" value={form.complete} disabled={saving} onValueChange={v=>setForm(x=>({...x,complete:v}))}/></View>
 {!!message&&<Text accessibilityRole="alert" style={{color:c.danger}}>{message}</Text>}
 <View style={{flexDirection:'row',gap:10}}><Pressable accessibilityRole="button" disabled={saving} style={s.btn} onPress={()=>setEditing(false)}><Text style={s.btnText}>Batal</Text></Pressable><Pressable accessibilityRole="button" disabled={saving} style={s.btn} onPress={()=>void submit()}><Text style={s.btnText}>{saving?'Menyimpan…':'Simpan data bulan'}</Text></Pressable></View>
 </View>:<Pressable accessibilityRole="button" style={s.btn} onPress={edit}><Text style={s.btnText}>Input omzet, kg & target sewa</Text></Pressable>)}
 </View>;
}
const s=StyleSheet.create({wrap:{gap:10},hero:{backgroundColor:'#17332A',borderRadius:14,padding:14,gap:6},heroValue:{fontSize:25,fontWeight:'800',color:c.text},heading:{color:c.text,fontWeight:'800',fontSize:17,marginTop:6},label:{fontSize:13,color:c.text,flex:1,flexShrink:1},muted:{color:c.muted,fontSize:12,lineHeight:17},money:{color:c.text,fontSize:14,fontWeight:'700'},line:{flexDirection:'row',alignItems:'center',gap:8,paddingVertical:6,borderBottomWidth:1,borderBottomColor:c.border},strong:{borderColor:'#366b59',paddingVertical:10},box:{padding:12,borderRadius:12,borderWidth:1,borderColor:c.border,backgroundColor:c.input,gap:7},btn:{padding:12,borderRadius:10,borderColor:'#65518C',borderWidth:1,alignItems:'center',backgroundColor:'#251C3A'},btnText:{fontWeight:'700',color:'#DDCCFF',fontSize:14},input:{minHeight:44,padding:10,backgroundColor:c.surface,color:c.text,borderColor:c.border,borderWidth:1,borderRadius:8}});
