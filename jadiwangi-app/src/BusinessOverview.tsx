import {LocalizedNumberInput} from './LocalizedNumberInput';
import {expenseCategories,unresolvedExpenseLabel} from './expenseCategories';
import {useEffect,useState} from 'react';
import {ActivityIndicator,Pressable,StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import type {Book,MonthRecord} from './data';
import type {LedgerEntry} from './finance';
import {moveMonth} from './expenseReport';
import type {MonthlyReport} from './ReportScreen';
import {calcBusinessReport,volumeFromPayroll,type MonthlySettings} from './businessReport';
import {formatPayrollRupiah as rp,payrollColors as c} from './PayrollScreen';
import {parsePayrollNumber} from './payroll';
import {monthlyDetergentSummary} from './detergentCycle';
import {detailColors as d,detailSurface} from './detailTheme';

type Props={cogsOnly?:boolean;initialDetails?:boolean;row:MonthlyReport;book:Book;outletId?:string;demo:boolean;refreshKey:string;load?: (outletId:string,start:string,end:string)=>Promise<LedgerEntry[]>;save?:(record:MonthRecord)=>Promise<void>};
const amount=(n:number|null)=>n===null?'Belum ada data':rp(n);
const percent=(n:number|null)=>n===null?'—':new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format(n)+'%';
const val=(n:number|null|undefined)=>n==null?'':String(n);
function Row({label,value,pct,strong=false}:{label:string;value:number|null;pct?:number|null;strong?:boolean}){
 return <View style={[s.line,strong&&s.strong,s.detailLine]}><Text style={[s.label,s.detailText]}>{label}</Text><View style={{alignItems:'flex-end',flexShrink:0}}><Text style={[s.money,s.detailText,strong&&{fontWeight:'800',color:value===null?d.muted:value>=0?c.positive:d.danger}]}>{amount(value)}</Text>{pct!==undefined&&<Text style={[s.muted,s.detailMuted]}>{percent(pct)} omzet</Text>}</View></View>;
}
export function BusinessOverview({cogsOnly=false,initialDetails=false,row,book,outletId,demo,refreshKey,load,save}:Props){
 const existing=book.months.find(m=>m.month===row.month);
 const historical=book.summaries?.find(m=>m.month===row.month);
 const earlier=book.months.filter(m=>m.month<row.month).sort((a,b)=>b.month.localeCompare(a.month));
 const annualRent=existing?.annualRent??earlier.find(m=>m.annualRent!=null)?.annualRent??null;
 const settings:MonthlySettings={annualRent};
 const scope=(outletId??'')+'|'+row.month;
 const [result,setResult]=useState<{scope:string;rows:LedgerEntry[]}|null>(null),[failure,setFailure]=useState<{scope:string;message:string}|null>(null),[retry,setRetry]=useState(0),[loading,setLoading]=useState(false),[contentHeight,setContentHeight]=useState(0);
 const data=demo?(book.ledger??[]):result?.scope===scope?result.rows:null;const error=failure?.scope===scope?failure.message:'';
 const [editing,setEditing]=useState(false),[saving,setSaving]=useState(false),[message,setMessage]=useState('');
 const [form,setForm]=useState({revenue:'',rent:'',complete:false});
 const [showMaterials,setShowMaterials]=useState(false);
 const [showMonthly,setShowMonthly]=useState(initialDetails);
 const [showCogsDetails,setShowCogsDetails]=useState(initialDetails);
 useEffect(()=>{setEditing(false);setShowMaterials(false);},[scope]);
 useEffect(()=>{let active=true;
 if(historical||demo||!load||!outletId)return;
 setFailure(null);setLoading(true);
 load(outletId,row.month+'-01',moveMonth(row.month,1)+'-01').then(v=>{if(active)setResult({scope,rows:v})}).catch(e=>{if(active)setFailure({scope,message:e instanceof Error?e.message:'Laporan gagal dimuat.'})}).finally(()=>{if(active)setLoading(false)});
 return()=>{active=false};
 },[demo,outletId,row.month,load,refreshKey,retry,book.ledger,historical]);
 function edit(){setForm({revenue:val(row.revenue),rent:val(settings.annualRent),complete:row.payrollComplete});setMessage('');setEditing(true);}
 async function submit(){
 if(!save||saving)return;
 const integer=(v:string)=>v.trim()?parsePayrollNumber(v):null;
 const revenue=integer(form.revenue),rent=integer(form.rent);
 if([[form.revenue,revenue],[form.rent,rent]].some(([v,n])=>String(v).trim()&&(n===null||!Number.isSafeInteger(n)))){setMessage('Isi omzet dan sewa dalam rupiah bulat, nol atau lebih.');return;}
 setSaving(true);setMessage('');
 try{await save({month:row.month,revenue,payrollComplete:form.complete,annualRent:rent});setEditing(false);}catch(e){setMessage(e instanceof Error?e.message:'Data belum tersimpan.');}finally{setSaving(false);}
 }
 if(!outletId)return <Text style={s.muted}>Pilih atau buat outlet terlebih dahulu.</Text>;
 if(historical&&cogsOnly)return <Text style={s.muted}>Rincian COGS tidak tersedia pada ringkasan historis.</Text>;
 if(historical){const net=historical.received-historical.expenses;return <View style={s.wrap}><View style={s.hero}><Text style={s.muted}>Pendapatan bersih · ringkasan historis</Text><Text style={[s.heroValue,{color:net>0?c.positive:c.danger}]}>{rp(net)}</Text><Text style={s.muted}>{historical.source==='pdf'?'Executive Summary PDF':'Ringkasan manual'}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={showMonthly?'Sembunyikan detail ringkasan bulanan':'Tampilkan detail ringkasan bulanan'} style={s.btn} accessibilityState={{expanded:showMonthly}} onPress={()=>setShowMonthly(v=>!v)}><Text style={s.btnText}>{showMonthly?'Sembunyikan detail ▲':'Detail ringkasan bulanan ▼'}</Text></Pressable>{showMonthly&&<View style={s.detailPanel}><Row label="Omzet" value={historical.turnover}/><Row label="Revenue diterima" value={historical.received}/><Row label="Pengeluaran total" value={historical.expenses}/><Row label="Pendapatan bersih" value={net} strong/><Text style={[s.muted,s.detailMuted]}>Angka histori merupakan total bulanan. Rincian kategori, slip gaji, dan COGS tidak tersedia dari ringkasan ini. Edit di Setelan → Data ringkasan bulanan.</Text></View>}</View>;}
 if(error&&!data)return <View style={[s.box,{minHeight:contentHeight||100}]}><Text style={{color:c.danger}}>{error}</Text><Pressable accessibilityRole="button" onPress={()=>setRetry(x=>x+1)} style={s.btn}><Text style={s.btnText}>Muat ulang</Text></Pressable></View>;
 if(!data)return <View style={[s.box,{minHeight:contentHeight||100}]}><ActivityIndicator color={c.accent}/><Text style={s.muted}>Memuat semua transaksi bulan ini…</Text></View>;
 const volume=volumeFromPayroll(book,row.month,parsePayrollNumber);
 const fmtKg=(v:number|null,unit="kg")=>v===null?"Belum ada data":new Intl.NumberFormat("id-ID",{maximumFractionDigits:2}).format(v)+" "+unit;
 const detergent=monthlyDetergentSummary(data,row.month);
 const equivalent=volume.selectedKg===null||volume.washingPieces===null?null:volume.selectedKg+volume.washingPieces;
 const report=calcBusinessReport({month:row.month,rows:data,revenue:row.revenue,payrollNet:row.payrollNet,payrollComplete:row.payrollComplete,settings,laundryVolumeKg:volume.missing===0&&row.payrollComplete?equivalent:null});
 const cogsPanel=(<View style={s.box}><Text style={s.heading}>COGS bulanan</Text><Text style={[s.heroValue,{color:c.accent}]}>{amount(report.cogsPerKg)}{report.cogsPerKg!==null?' / kg ekuiv.':''}</Text>
 <Pressable accessibilityRole="button" accessibilityLabel={showCogsDetails?'Sembunyikan detail COGS':'Detail COGS'} accessibilityState={{expanded:showCogsDetails}} style={s.btn} onPress={()=>setShowCogsDetails(v=>!v)}><Text style={s.btnText}>{showCogsDetails?'Sembunyikan detail ▲':'Detail ▼'}</Text></Pressable>
 {showCogsDetails&&<View style={s.detailPanel}>

 <View style={[s.line,s.detailLine]}><Text style={[s.label,s.detailText]}>Total cuci kiloan</Text><Text style={[s.money,s.detailText]}>{fmtKg(volume.washingKg)}</Text></View>
 <View style={[s.line,s.detailLine]}><Text style={[s.label,s.detailText]}>Total setrika</Text><Text style={[s.money,s.detailText]}>{fmtKg(volume.ironingKg)}</Text></View>
 <View style={[s.line,s.strong,s.detailLine]}><Text style={[s.label,s.detailText]}>Kg kiloan yang dipakai</Text><Text style={[s.money,{color:c.accent}]}>{fmtKg(volume.selectedKg)}</Text></View>
 <Text style={[s.muted,s.detailMuted]}>{volume.source===null?'Simpan slip gaji terlebih dahulu agar volume tersedia.':volume.source==='washing'?'Cuci kiloan lebih besar.':volume.source==='ironing'?'Setrika lebih besar.':'Cuci dan setrika sama.'} Diambil otomatis dari semua slip gaji outlet dan bulan ini, bukan dijumlahkan dua kali.</Text>
 {!!volume.missing&&<Text style={{color:d.danger}}>Volume {volume.missing} slip lama belum dapat dibaca; COGS/kg belum bisa dihitung secara lengkap.</Text>}
 {!!volume.missingPieces&&<Text style={{color:d.danger}}>Jumlah pcs pada {volume.missingPieces} slip belum tersedia. Lengkapi slip Gaji; COGS/kg belum dihitung.</Text>}
 {!row.payrollComplete&&volume.recorded>0&&<Text style={[s.muted,s.detailMuted]}>Tandai gaji lengkap setelah seluruh slip tercatat agar COGS/kg dapat dihitung.</Text>}
 <View style={[s.line,s.detailLine]}><Text style={[s.label,s.detailText]}>Cuci satuan (terpisah)</Text><Text style={[s.money,s.detailText]}>{fmtKg(volume.washingPieces,'pcs')}</Text></View>
 <View style={[s.line,s.strong,s.detailLine]}><Text style={[s.label,s.detailText]}>Total kg ekuivalen</Text><Text style={[s.money,{color:c.accent}]}>{fmtKg(equivalent,'kg ekuiv.')}</Text></View>
 <Text style={[s.muted,s.detailMuted]}>1 pcs = 1 kg ekuivalen.</Text>
 <Row label="Bahan laundry (pembelian aktual)" value={report.costs['Bahan laundry']}/>
 <Pressable accessibilityRole="button" accessibilityState={{expanded:showMaterials}} style={s.btn} onPress={()=>setShowMaterials(v=>!v)}><Text style={s.btnText}>{showMaterials?'Tutup rincian pembelian':'Lihat '+report.materialPurchases.length+' pembelian bahan'}</Text></Pressable>
 {showMaterials&&<View style={{gap:5}}>{report.materialPurchases.length===0?<Text style={[s.muted,s.detailMuted]}>Belum ada pembelian bahan tercatat.</Text>:report.materialPurchases.map(r=><View key={r.id} style={[s.line,s.detailLine]}><View style={{flex:1}}><Text style={[s.label,s.detailText]}>{r.note||r.category}</Text><Text style={[s.muted,s.detailMuted]}>{r.business_date.split('-').reverse().join('-')}</Text></View><Text style={[s.money,s.detailText]}>{rp(r.amount)}</Text></View>)}</View>}
 <Text style={[s.muted,s.detailMuted]}>Nominal mengikuti Detergen, Pewangi, Plastik & Hanger, Dettol, dan Kertas Print pada outlet dan periode yang dipilih.</Text>
 <Row label="Total gaji bersih pegawai" value={report.productionLabor}/>
 <Row label="Listrik & PAM (pengeluaran aktual)" value={report.productionUtility}/>
 <Row label="Total biaya produksi (basis gaji bersih)" value={row.payrollComplete?report.cogs:null} pct={row.payrollComplete?report.pct(report.cogs):null} strong/>
 <Text style={[s.muted,s.detailMuted]}>COGS bulanan berbasis pembelian dan gaji bersih: (bahan laundry + gaji bersih + listrik/PAM) ÷ kg ekuivalen dari Gaji. Tidak ada pengisian volume per siklus atau penghitungan ulang bahan.</Text>
 <Text style={[s.heading,s.detailText]}>Detergen bulan ini</Text>
 <Row label="Pembelian detergen tercatat" value={detergent.amount}/>
 <View style={[s.line,s.detailLine]}><Text style={[s.label,s.detailText]}>Jumlah jerigen dibeli</Text><Text style={[s.money,s.detailText]}>{detergent.jerrycans===null?'Belum lengkap':fmtKg(detergent.jerrycans,'jerigen')}</Text></View>
 <View style={[s.line,s.detailLine]}><Text style={[s.label,s.detailText]}>Sisa saat order berikutnya</Text><Text style={[s.money,s.detailText]}>{detergent.reorderStock} jerigen</Text></View>
 <Text style={[s.muted,s.detailMuted]}>Reorder point: 1 jerigen (asumsi tetap saat pembelian berikutnya, bukan stok saat ini). Nilai bahan mengikuti pembelian bulan ini, bukan nilai pemakaian persediaan.</Text>
 {detergent.mixed&&<Text style={[s.muted,s.detailMuted]}>Pembelian gabungan bahan lain termasuk dalam nominal transaksi, belum dipisahkan.</Text>}
 </View> }
 </View>);
 if(cogsOnly)return <View style={s.wrap}>{cogsPanel}</View>;
 return <View style={s.wrap} onLayout={event=>{const height=Math.ceil(event.nativeEvent.layout.height);if(height!==contentHeight)setContentHeight(height);}}>
 <View style={s.hero}><Text style={s.muted}>Sisa setelah gaji bersih & pengeluaran</Text><Text accessibilityLiveRegion="polite" style={[s.heroValue,{color:report.operating===null?c.muted:report.operating>=0?c.positive:c.danger}]}>{amount(report.operating)}</Text><Text style={s.muted}>{report.operating===null?'Lengkapi omzet dan slip gaji.':loading?'Memperbarui data bulan ini…':error?'Data terakhir ditampilkan; gagal memperbarui.':row.payrollComplete?'Berdasarkan biaya tercatat, sebelum cadangan dan pajak.':'Sementara · data gaji belum ditandai lengkap.'}</Text></View>
 <Pressable accessibilityRole="button" accessibilityLabel={showMonthly?'Sembunyikan detail ringkasan bulanan':'Tampilkan detail ringkasan bulanan'} accessibilityState={{expanded:showMonthly}} style={s.btn} onPress={()=>{if(!saving)setShowMonthly(v=>!v)}}><Text style={s.btnText}>{showMonthly?'Sembunyikan detail ▲':'Detail ringkasan bulanan ▼'}</Text></Pressable>
 {showMonthly&&<View style={s.detailPanel}>
 {!!error&&<Pressable accessibilityRole="button" onPress={()=>setRetry(x=>x+1)} style={s.btn}><Text style={s.btnText}>Muat ulang transaksi</Text></Pressable>}
 <Row label="Omzet" value={report.turnover}/><Text style={[s.muted,s.detailMuted]}>{report.incomeSource==='manual'?'Omzet manual dipakai; pemasukan transaksi tidak ditambahkan lagi.':report.incomeSource==='ledger'?'Total pemasukan yang tercatat bulan ini.':'Masukkan omzet atau catat pemasukan.'}</Text>
 <Row label="Total gaji bersih pegawai" value={report.payrollNet} pct={report.pct(report.payrollNet)}/>
 <Row label="Omzet setelah gaji bersih" value={report.afterPayroll} strong/>
 <Text style={[s.muted,s.detailMuted]}>Gaji bersih diambil dari slip setelah kasbon dan potongan terlambat. Laporan menggunakan gaji bersih, bukan total biaya tenaga kerja sebelum kasbon.</Text>
 <Text style={[s.heading,s.detailText]}>Pengeluaran & proporsi omzet</Text>
 {expenseCategories.map(category=>{const value=category==='Kasbon'?report.kasbonRecorded:report.expenseBreakdown.find(g=>g.category===category)?.amount??0;return <Row key={category} label={category==='Kasbon'?'Kasbon (terpisah)':category} value={value} pct={report.pct(value)}/>})}
 {report.expenseBreakdown.filter(g=>g.category===unresolvedExpenseLabel).map(g=><Row key={g.category} label={g.category} value={g.amount} pct={report.pct(g.amount)}/>)}
 <Row label="Total pengeluaran selain gaji" value={report.expenses} pct={report.pct(report.expenses)} strong/>
 {!!report.salaryTransactions&&<Text style={[s.muted,s.detailMuted]}>Kasbon dan pembayaran gaji lama sebesar {rp(report.salaryTransactions)} dipisahkan dari laporan berbasis gaji bersih. Cocokkan dengan slip.</Text>}
 {!!report.costs['Petty cash']&&<Text style={[s.muted,s.detailMuted]}>Petty cash dihitung sebagai pengeluaran sesuai praktikmu. Jangan catat ulang transaksi yang sudah dibiayai dari penarikan tersebut.</Text>}
 <View style={s.box}><Text style={[s.heading,s.detailText]}>Saving sewa ruko</Text>
 <Row label="Target sewa per tahun" value={settings.annualRent??null}/>
 <Row label="Target tabungan per bulan" value={report.targetRent} pct={report.pct(report.targetRent)}/>
 <Row label="Tabungan tercatat" value={report.reserves}/>
 <Row label="Alokasi yang dipakai" value={report.reserve} pct={report.pct(report.reserve)}/>
 <Row label="Sisa setelah saving sewa" value={report.available} strong/>
 <Text style={[s.muted,s.detailMuted]}>Target tahunan ÷ 12. Alokasi memakai nilai terbesar antara target dan tabungan tercatat, tidak dihitung dua kali. Saving bukan biaya operasional.</Text>
 </View>
 {cogsPanel}


 {save&&(editing?<View style={s.box}><Text style={[s.heading,s.detailText]}>Input bulanan</Text>
 {([['revenue','Omzet manual (Rp)','Kosong = pemasukan tercatat'],['rent','Sewa ruko per tahun (Rp)','Contoh 36.000.000']] as const).map(([key,label,placeholder])=><View key={key} style={{gap:5}}><Text style={s.label}>{label}</Text><LocalizedNumberInput accessibilityLabel={label} style={s.input} editable={!saving} placeholder={placeholder} placeholderTextColor={c.muted} value={form[key]} onChangeText={v=>setForm(x=>({...x,[key]:v}))}/></View>)}
 <View style={s.line}><Text style={s.label}>Data gaji bulan ini lengkap</Text><Switch accessibilityLabel="Data gaji bulan ini lengkap" value={form.complete} disabled={saving} onValueChange={v=>setForm(x=>({...x,complete:v}))}/></View>
 {!!message&&<Text accessibilityRole="alert" style={{color:c.danger}}>{message}</Text>}
 <View style={{flexDirection:'row',gap:10}}><Pressable accessibilityRole="button" disabled={saving} style={s.btn} onPress={()=>setEditing(false)}><Text style={s.btnText}>Batal</Text></Pressable><Pressable accessibilityRole="button" disabled={saving} style={s.btn} onPress={()=>void submit()}><Text style={s.btnText}>{saving?'Menyimpan…':'Simpan data bulan'}</Text></Pressable></View>
 </View>:<Pressable accessibilityRole="button" style={s.btn} onPress={edit}><Text style={s.btnText}>Input omzet & target sewa</Text></Pressable>)}
 </View>}
 </View>;
}
const s=StyleSheet.create({detailPanel:{...detailSurface,padding:10,gap:8},detailText:{color:d.text},detailMuted:{color:d.muted},detailLine:{borderBottomColor:d.border},wrap:{gap:10},hero:{backgroundColor:'#17332A',borderRadius:14,padding:14,gap:6},heroValue:{fontSize:25,fontWeight:'800',color:c.text},heading:{color:c.text,fontWeight:'800',fontSize:17,marginTop:6},label:{fontSize:13,color:c.text,flex:1,flexShrink:1},muted:{color:c.muted,fontSize:12,lineHeight:17},money:{color:c.text,fontSize:14,fontWeight:'700'},line:{flexDirection:'row',alignItems:'center',gap:8,paddingVertical:6,borderBottomWidth:1,borderBottomColor:c.border},strong:{borderColor:'#366b59',paddingVertical:10},box:{padding:12,borderRadius:12,borderWidth:1,borderColor:c.border,backgroundColor:c.input,gap:7},btn:{padding:12,borderRadius:10,borderColor:'#65518C',borderWidth:1,alignItems:'center',backgroundColor:'#251C3A'},btnText:{fontWeight:'700',color:'#DDCCFF',fontSize:14},input:{minHeight:44,padding:10,backgroundColor:c.surface,color:c.text,borderColor:c.border,borderWidth:1,borderRadius:8}});
