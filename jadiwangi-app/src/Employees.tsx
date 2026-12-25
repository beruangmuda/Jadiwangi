import {LocalizedNumberInput} from './LocalizedNumberInput';
import { useState } from 'react';
import { View, Text, TextInput, Switch, Pressable, StyleSheet } from 'react-native';
import { components, newProfile, normalizeProfile, type Profile } from './profiles';
import { parsePayrollNumber } from './payroll';
const rates = [
  ['baseSalary','Gaji pokok per bulan','baseSalary'], ['allowance','Tunjangan per bulan','allowance'],
  ['mealDays','Uang makan per hari','mealPerDay'], ['ironingKg','Setrika per kg','ironingPerKg'],
  ['washingKg','Cuci kiloan per 10 kg','washingPerKg'], ['washingPieces','Cuci satuan per pcs','washingPerPiece'], ['deliveryTrips','Antar jemput per trip','deliveryPerTrip'],
] as const;
function Button({label, onPress, disabled=false}: {label:string; onPress:()=>void; disabled?:boolean}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={s.button}><Text style={s.action}>{label}</Text></Pressable>;
}
export function Employees({profiles, selected, select, save, settings=false}: {profiles:Profile[]; selected?:Profile;
  settings?:boolean; select:(name:string)=>void; save:(profile:Profile, create:boolean)=>Promise<void>}) {
  const [draft, setDraft] = useState<Profile|null>(null);
  const [numbers,setNumbers] = useState<Record<string,string>>({});
  const [creating,setCreating] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  function edit(profile:Profile,create:boolean) {
    profile=normalizeProfile(profile);
    const values:Record<string,string> = {};
    for(const [, ,key] of rates) {
      const value = key==='baseSalary'||key==='allowance' ? profile[key] : Number(profile.rates[key]??0);
      values[key] = String(key==='washingPerKg' ? Math.round(value*10) : value);
    }
    setCreating(create); setDraft(profile); setNumbers(values); setError('');
  }
  async function submit() {
    if(!draft || busy) return;
    const p = {...draft, name:draft.name.trim(), position:draft.position.trim(), rates:{...draft.rates}};
    if(!p.name || !p.position || !p.enabled.length) { setError('Isi nama, jabatan, dan pilih komponen gaji.'); return; }
    for(const [component,label,key] of rates) {
      const value = p.enabled.includes(component) ? parsePayrollNumber(numbers[key]) : 0;
      if(value===null || !Number.isSafeInteger(value)) {setError('Isi '+label+' dalam rupiah bulat.'); return;}
      if(key==='baseSalary'||key==='allowance') p[key]=value;
      else p.rates[key]=key==='washingPerKg' ? value/10 : value;
    }
    setBusy(true); setError('');
    try { await save(p,creating); select(p.name); setDraft(null); }
    catch(e) {setError(e instanceof Error ? e.message : 'Profil gagal disimpan.');}
    finally {setBusy(false);}
  }
  return <View style={s.card}>{!settings&&<Text style={s.heading}>Karyawan</Text>}
    {!draft ? <>{profiles.length===0&&<Text style={s.label}>Belum ada pegawai di outlet ini.</Text>}<View style={s.row}>{profiles.map(p=><Button key={p.name} label={(selected?.name===p.name?'✓ ':'')+p.name} onPress={()=>select(p.name)}/>)}</View>
    <View style={s.row}><Button label="+ Daftarkan karyawan" onPress={()=>edit(newProfile(),true)}/>{selected && <Button label={settings?"Edit profil pegawai":"Atur komposisi"} onPress={()=>edit(selected,false)}/>}</View></> :
    <><Text style={s.label}>{creating?'Daftarkan karyawan':settings?'Edit profil pegawai':'Atur komposisi gaji'}</Text>
      {(['name','position'] as const).map((key,i)=><View key={key}><Text style={s.label}>{i?'Jabatan':'Nama karyawan'}</Text>
        <TextInput accessibilityLabel={i?'Jabatan':'Nama karyawan'} style={s.input} editable={!busy && (creating || key!=='name')} value={draft[key]} onChangeText={v=>setDraft({...draft,[key]:v})}/></View>)}
      {!creating&&<Text style={s.label}>Nama tidak dapat diubah karena menjadi identitas slip gaji. Jabatan, komponen, dan tarif dapat diubah tanpa mengubah slip yang telah tersimpan.</Text>}
      {components.map(([key,label])=><View key={key} style={s.toggle}><Text style={s.label}>{label}</Text>
        <Switch accessibilityLabel={label} disabled={busy} value={draft.enabled.includes(key)} onValueChange={v=>setDraft({...draft,enabled:v?[...draft.enabled,key]:draft.enabled.filter(k=>k!==key)})}/></View>)}
      {rates.filter(([key])=>draft.enabled.includes(key)).map(([,label,key])=><View key={key}><Text style={s.label}>{label} (Rp)</Text>
        <LocalizedNumberInput accessibilityLabel={label} style={s.input} editable={!busy} value={numbers[key]} onChangeText={v=>setNumbers({...numbers,[key]:v})}/></View>)}
      {!!error && <Text accessibilityRole="alert" style={{color:'#ff9bac'}}>{error}</Text>}
      <View style={s.row}><Button disabled={busy} label={busy?'Menyimpan…':'Simpan profil'} onPress={()=>void submit()}/><Button disabled={busy} label="Batal" onPress={()=>setDraft(null)}/></View></>}
  </View>;
}
const s=StyleSheet.create({card:{backgroundColor:'#111624',padding:16,borderRadius:16,gap:10},heading:{fontSize:20,fontWeight:'700',color:'#fff'},label:{color:'#d8e5f8',fontSize:15},input:{color:'#fff',borderWidth:1,borderColor:'#38506c',minHeight:44,borderRadius:8,padding:8},row:{flexDirection:'row',flexWrap:'wrap',gap:8},toggle:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},button:{padding:12,borderRadius:9,backgroundColor:'#193348'},action:{color:'#84deff',fontWeight:'700'}});
