import {LocalizedNumberInput} from './LocalizedNumberInput';
import {useEffect,useRef,useState} from 'react';
import {Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import {parseStockQuantity,stockStatus,type DetergentStock} from './detergentStock';
import {payrollColors as c} from './PayrollScreen';

type Props={outletId?:string;stock?:DetergentStock|null;latestPurchaseFingerprint:string;save?:(quantity:number,purchaseFingerprint:string)=>Promise<void>;demo?:boolean};
const format=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
const dateFormat=new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'});

export function DetergentStockPanel({outletId,stock,latestPurchaseFingerprint,save,demo=false}:Props){
 const [editing,setEditing]=useState(false),[quantity,setQuantity]=useState(''),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const inFlight=useRef(false);
 const status=stockStatus(stock,latestPurchaseFingerprint),last=status.last;
 useEffect(()=>{setEditing(false);setQuantity('');setError('')},[outletId]);
 function edit(){setQuantity('');setEditing(true);setError('');}
 async function submit(){
  if(!save||!outletId||demo||inFlight.current)return;
  const n=parseStockQuantity(quantity);
  if(n===null){setError('Isi jumlah stok aktual, nol atau lebih, maksimal 2 angka desimal. Contoh: 0,5.');return;}
  inFlight.current=true;setSaving(true);setError('');
  try{await save(n,latestPurchaseFingerprint);setEditing(false);setQuantity('');}
  catch(e){setError(e instanceof Error?e.message:'Stok belum tersimpan. Coba lagi.');}
  finally{inFlight.current=false;setSaving(false);}
 }
 return <View style={s.box}>
  <Text accessibilityRole="header" style={s.title}>Stok fisik detergen · reorder point 1 jerigen</Text>
  {!outletId?<Text style={s.muted}>Pilih outlet terlebih dahulu.</Text>:<>
   {demo&&<Text style={s.muted}>Mode demo, bukan hitungan stok aktual.</Text>}
   <View style={[s.status,status.reorder&&s.warning]}>
    <Text accessibilityLiveRegion="polite" style={[s.statusTitle,{color:status.reorder?c.danger:status.confirmed?c.positive:'#FFC98A'}]}>{!status.confirmed?'Stok belum dikonfirmasi':status.reorder?'Perlu reorder detergen':'Belum mencapai reorder point'}</Text>
    {last&&<><Text style={s.stock}>{format.format(last.quantity)} jerigen</Text><Text style={s.muted}>Hitungan fisik terakhir: {dateFormat.format(new Date(last.checkedAt))} WIB</Text></>}
    {!last?<Text style={s.muted}>Hitung sisa detergen yang benar-benar ada di outlet, termasuk jerigen sebagian.</Text>:!status.confirmed?<Text style={s.muted}>Ada perubahan pembelian sejak hitungan terakhir. Hitung kembali stok fisik sebelum mengambil keputusan.</Text>:status.reorder?<Text style={s.muted}>Stok terakhir ≤1 jerigen. Siapkan pembelian berikutnya.</Text>:<Text style={s.muted}>Stok terakhir di atas 1 jerigen. Hitung ulang saat diperlukan; stok dapat berkurang setelah pengecekan.</Text>}
   </View>
   {save&&!demo&&(editing?<View style={s.form}>
     <Text style={s.label}>Sisa stok fisik (jerigen)</Text><LocalizedNumberInput decimal accessibilityLabel="Sisa stok fisik detergen" style={s.input} editable={!saving} value={quantity} onChangeText={setQuantity} placeholder="Contoh 1,5" placeholderTextColor={c.muted} maxLength={18}/>
     <Text style={s.muted}>Masukkan jumlah yang benar-benar dihitung sekarang, bukan perkiraan dari pembelian.</Text>
     {!!error&&<Text accessibilityRole="alert" style={{color:c.danger}}>{error}</Text>}
     <View style={s.actions}><Pressable accessibilityRole="button" accessibilityState={{disabled:saving}} disabled={saving} onPress={()=>void submit()} style={[s.button,s.primary,saving&&s.disabled]}><Text style={s.primaryText}>{saving?'Menyimpan…':'Simpan stok fisik'}</Text></Pressable><Pressable accessibilityRole="button" disabled={saving} onPress={()=>{setEditing(false);setError('')}} style={[s.button,saving&&s.disabled]}><Text style={s.buttonText}>Batal</Text></Pressable></View>
    </View>:<Pressable accessibilityRole="button" onPress={edit} style={[s.button,s.primary]}><Text style={s.primaryText}>Catat hitungan stok fisik</Text></Pressable>)}
    <Text style={s.muted}>Keputusan berdasarkan hitungan fisik yang terakhir disimpan.</Text>
  </>}
 </View>;
}
const s=StyleSheet.create({
 box:{padding:12,borderRadius:12,borderWidth:1,borderColor:c.border,backgroundColor:c.input,gap:10},
 title:{color:c.text,fontSize:17,fontWeight:'800'},label:{color:c.text,fontSize:14,fontWeight:'700'},muted:{color:c.muted,fontSize:12,lineHeight:18},
 status:{padding:12,borderRadius:12,backgroundColor:c.surface,gap:5,borderWidth:1,borderColor:c.border},warning:{borderColor:'#A95368'},statusTitle:{fontSize:17,fontWeight:'800'},stock:{color:c.text,fontSize:24,fontWeight:'800'},
 form:{gap:8},input:{minHeight:46,padding:10,borderRadius:8,borderWidth:1,borderColor:c.border,color:c.text,backgroundColor:c.surface,fontSize:16},actions:{flexDirection:'row',flexWrap:'wrap',gap:8},button:{padding:12,borderRadius:10,borderWidth:1,borderColor:'#65518C',backgroundColor:'#251C3A',minHeight:44,justifyContent:'center'},primary:{backgroundColor:'#BC9AFF',borderColor:'#BC9AFF'},buttonText:{color:'#DDCCFF',fontWeight:'700'},primaryText:{color:'#14101d',fontWeight:'800'},disabled:{opacity:.45}
});
