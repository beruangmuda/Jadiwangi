import React,{useEffect,useRef,useState} from 'react';
import {AppState,Platform,Pressable,StyleSheet,Text,TextInput,View} from 'react-native';
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { File } from 'expo-file-system';
import * as Speech from 'expo-speech';
import {type LedgerDraft,type Outlet,jakartaDate} from './finance';
import {applyExpense,startExpense,nextQuestion,questionText,toExpenseDraft,methodLabel,type ExpenseState} from './voiceExpense';
import {formatPayrollRupiah as rp,payrollColors as c} from './PayrollScreen';
type Message={from:'assistant'|'user';text:string};
type Props={outletName:string;outlets:Outlet[];demo:boolean;disabled:boolean;onSave:(d:LedgerDraft,outletId:string)=>Promise<void>;onTranscribe?:(audio:ArrayBuffer,mime:string)=>Promise<string>;onClose:()=>void;onBusy?:(value:boolean)=>void};
const seed='Sebutkan pengeluaranmu, misalnya: beli 2 jerigen deterjen 45 ribu bayar tunai.';
function Btn({label,action,primary=false,disabled=false}:{label:string;action:()=>void;primary?:boolean;disabled?:boolean}){
return <Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={[s.button,primary&&s.primary,disabled&&{opacity:.45}]}><Text style={[s.action,primary&&{color:'#171026'}]}>{label}</Text></Pressable>;
}
export function VoiceExpense({outletName,outlets,demo,disabled,onSave,onTranscribe,onClose,onBusy}:Props){
 const today=jakartaDate(),[draft,setDraft]=useState<ExpenseState>(startExpense(today)),[messages,setMessages]=useState<Message[]>([{from:'assistant',text:seed}]),[text,setText]=useState(''),[speech,setSpeech]=useState(true),[recording,setRecording]=useState(false),[working,setWorking]=useState(false),[pendingSave,setPendingSave]=useState(false),[saved,setSaved]=useState(false),[error,setError]=useState('');
 const recorder=useAudioRecorder(RecordingPresets.HIGH_QUALITY);const lock=useRef(false),recordingRef=useRef(false),alive=useRef(true),timer=useRef<ReturnType<typeof setTimeout>|null>(null),pending=useRef<{draft:LedgerDraft;outlet:Outlet}|null>(null),stateRef=useRef(draft);
 function respond(message:string){if(!alive.current)return;setMessages(old=>[...old,{from:'assistant',text:message}]);if(speech){try{void Speech.stop().catch(()=>{});Speech.speak(message,{language:'id-ID',rate:.93});}catch{/* Displayed text remains available if TTS is unsupported. */}}}
 function setRecordingSafe(v:boolean){recordingRef.current=v;if(alive.current)setRecording(v);onBusy?.(v||lock.current||!!pending.current);}
 function setWork(v:boolean){lock.current=v;if(alive.current)setWorking(v);onBusy?.(v||recordingRef.current||!!pending.current);}
 async function save(record:{draft:LedgerDraft;outlet:Outlet}){
   const {draft:d,outlet}=record;pending.current=record;setPendingSave(true);
   try{await onSave(d,outlet.id);if(!alive.current)return;pending.current=null;setPendingSave(false);setSaved(true);respond('Tercatat'+(demo?' di demo':'')+': '+rp(d.amount)+' untuk '+d.note+', kategori '+d.category+', '+methodLabel(d.method)+', outlet '+outlet.name+'.');}
   catch(e){if(alive.current){setError(e instanceof Error?e.message:'Penyimpanan belum terkonfirmasi.');respond('Belum terkonfirmasi. Coba simpan ulang menggunakan transaksi yang sama.');}}
 }
 async function process(utterance:string){
   const value=utterance.trim();if(!value||!alive.current||saved||pending.current)return;
   setText('');setError('');setMessages(old=>[...old,{from:'user',text:value}]);
   const next=applyExpense(stateRef.current,value,today,outletName,outlets);stateRef.current=next;setDraft(next);
   if(nextQuestion(next)==='complete'){
     const d=toExpenseDraft(next,Date.now()+'-voice-'+Math.random().toString(36).slice(2));
     if(!next.outlet)throw Error('Outlet belum dipilih.');await save({draft:d,outlet:next.outlet});
   }else respond(questionText(next,outletName,outlets));
 }
 async function submit(value:string){if(lock.current||recordingRef.current||!value.trim()||disabled||pending.current)return;setWork(true);try{await process(value);}finally{setWork(false);}}
 function reset(){if(lock.current||recordingRef.current||pending.current)return;const next=startExpense(jakartaDate());stateRef.current=next;setDraft(next);setMessages([{from:'assistant',text:seed}]);setText('');setError('');setSaved(false);}
 async function retry(){if(lock.current||!pending.current)return;setWork(true);try{setError('');await save(pending.current);}finally{setWork(false);}}
 async function discardAudio(){try{if(recordingRef.current){await recorder.stop();const uri=recorder.uri;if(uri&&Platform.OS!=='web'){const f=new File(uri);if(f.exists)f.delete();}}}catch{}finally{setRecordingSafe(false);await setAudioModeAsync({allowsRecording:false}).catch(()=>{});}}
 async function stopRecording(){
   if(!recordingRef.current||lock.current)return;
   setWork(true);if(timer.current){clearTimeout(timer.current);timer.current=null;}let uri:string|null=null;
   try{await recorder.stop();uri=recorder.uri;setRecordingSafe(false);await setAudioModeAsync({allowsRecording:false});if(!uri||!onTranscribe)throw Error('Perekaman tidak tersedia.');
     let bytes:ArrayBuffer,mime:string;
     if(Platform.OS==='web'){const blob=await (await fetch(uri)).blob();bytes=await blob.arrayBuffer();mime=blob.type.split(';')[0]||'audio/webm';}
     else {const f=new File(uri);if(f.size>2*1024*1024)throw Error('Rekaman terlalu panjang.');bytes=await f.arrayBuffer();mime='audio/mp4';}
     if(!alive.current)return;
     const transcript=await onTranscribe(bytes,mime);if(alive.current)await process(transcript);
   }catch(e){if(alive.current)setError(e instanceof Error?e.message:'Suara tidak berhasil diproses.');}
   finally{if(uri){try{if(Platform.OS==='web')URL.revokeObjectURL(uri);else{const f=new File(uri);if(f.exists)f.delete();}}catch{}}setRecordingSafe(false);setWork(false);}
 }
 async function startRecording(){
   if(!onTranscribe||lock.current||recordingRef.current||pending.current||disabled)return;
   setWork(true);setError('');
   try{await Speech.stop();const p=await AudioModule.requestRecordingPermissionsAsync();if(!p.granted)throw Error('Izin mikrofon belum diberikan. Kamu bisa memakai dikte keyboard.');
     await setAudioModeAsync({playsInSilentMode:true,allowsRecording:true});
     await recorder.prepareToRecordAsync();if(!alive.current){await setAudioModeAsync({allowsRecording:false});return;}recorder.record();setRecordingSafe(true);timer.current=setTimeout(()=>void stopRecording(),29_000);
   }catch(e){setError(e instanceof Error?e.message:'Mikrofon belum bisa digunakan.');await setAudioModeAsync({allowsRecording:false}).catch(()=>{});}
   finally{setWork(false);}
 }
 useEffect(()=>{alive.current=true;const sub=AppState.addEventListener('change',st=>{if(st!=='active'&&recordingRef.current){if(timer.current)clearTimeout(timer.current);void discardAudio();}});return()=>{alive.current=false;sub.remove();if(timer.current)clearTimeout(timer.current);void discardAudio();void Speech.stop();onBusy?.(false);};},[]);
 const cancelled=nextQuestion(draft)==='cancelled',done=saved||cancelled,available=!done&&!pendingSave&&!working&&!recording&&!disabled;
 return <View style={s.wrap}>
 <View style={s.top}><View style={{flex:1}}><Text accessibilityRole="header" style={s.title}>Catat dengan suara</Text><Text style={s.muted}>{demo?'DEMO · data contoh, tidak tersimpan permanen':'Outlet wajib dipilih · tanggal transaksi sesuai ucapan, default hari ini'}</Text></View><Btn label="Tutup" disabled={working||recording||pendingSave} action={onClose}/></View>
 <View style={s.top}><Text style={s.muted}>{speech?'Umpan balik suara aktif':'Umpan balik suara mati'}</Text><Btn label={speech?'Matikan suara':'Aktifkan suara'} action={()=>{setSpeech(!speech);void Speech.stop();}}/></View>
 {messages.map((item,i)=><View key={i} style={[s.bubble,item.from==='user'?s.user:s.assistant]}><Text style={s.who}>{item.from==='user'?'Kamu':'Jadiwangi'}</Text><Text selectable style={s.message}>{item.text}</Text></View>)}
 <View style={s.summary}><Text style={s.summaryLabel}>Informasi transaksi</Text><Text style={s.message}>Outlet: {draft.outlet?.name??'Belum disebutkan'}</Text><Text style={s.message}>Nominal: {draft.amount?rp(draft.amount):'Belum disebutkan'}</Text><Text style={s.muted}>Kategori: {draft.category??'—'} · Metode: {draft.method?methodLabel(draft.method):'—'}</Text>{draft.jerrycans!==undefined&&<Text style={s.muted}>Jerigen detergen: {draft.jerrycans??'belum diketahui'}</Text>}<Text style={s.muted}>Keperluan: {draft.description??'—'} · Tanggal: {draft.date}</Text></View>
 {!done&&!pendingSave&&<>
 {onTranscribe?<><Text style={s.muted}>Saat berhenti merekam, audio dikirim ke layanan transkripsi OpenAI melalui Supabase. Tidak disimpan sebagai rekaman di database. Maksimal 30 detik.</Text><Btn primary label={recording?'■ Selesai bicara':'🎙 Mulai bicara'} disabled={working||disabled} action={()=>void(recording?stopRecording():startRecording())}/></>:<Text style={s.muted}>Gunakan mikrofon pada keyboard HP untuk mendikte, lalu tekan Kirim. Mikrofon dalam aplikasi tersedia setelah layanan transkripsi dikonfigurasi.</Text>}
 {nextQuestion(draft)==='outlet'&&<View style={s.actions}>{outlets.map(o=><Btn key={o.id} label={o.name} disabled={!available} action={()=>void submit(o.name)}/>)}</View>}
 <TextInput accessibilityLabel="Ucapan atau jawaban" value={text} onChangeText={setText} placeholder="Katakan atau ketik jawabanmu…" placeholderTextColor={c.muted} style={s.input} editable={available} onSubmitEditing={()=>void submit(text)} returnKeyType="send" maxLength={500}/>
 <View style={s.actions}><Btn primary label="Kirim ucapan" disabled={!available||!text.trim()} action={()=>void submit(text)}/>{demo&&messages.length===1&&<Btn label="Coba contoh" disabled={!available} action={()=>void submit('Beli deterjen 45 ribu')}/>}</View></>}
 {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
 {pendingSave&&<><Text style={s.muted}>Jangan masukkan transaksi baru sebelum status penyimpanan jelas.</Text><Btn primary label="Coba simpan transaksi yang sama" disabled={working} action={()=>void retry()}/></>}
 {working&&<Text accessibilityLiveRegion="polite" style={s.muted}>Memproses…</Text>}
 {done&&<Btn primary label="Catat pengeluaran baru" action={reset}/>}
 </View>;
}
const s=StyleSheet.create({wrap:{gap:12,padding:14,borderRadius:16,borderWidth:1,borderColor:'#594183',backgroundColor:'#171226'},top:{flexDirection:'row',alignItems:'center',gap:8,justifyContent:'space-between'},title:{fontSize:21,fontWeight:'800',color:c.text},muted:{fontSize:13,lineHeight:19,color:c.muted},button:{paddingHorizontal:12,minHeight:44,borderRadius:10,borderWidth:1,borderColor:'#6F579D',backgroundColor:'#2A2040',justifyContent:'center',alignSelf:'flex-start'},primary:{backgroundColor:'#BC9AFF',borderColor:'#BC9AFF'},action:{fontSize:14,fontWeight:'700',color:'#E2D5FF'},bubble:{padding:12,borderRadius:14,maxWidth:'96%',gap:4},assistant:{backgroundColor:'#27213B',alignSelf:'flex-start'},user:{backgroundColor:'#3A2B56',alignSelf:'flex-end'},who:{fontSize:11,fontWeight:'800',color:'#CCB4FF'},message:{fontSize:15,color:c.text,lineHeight:21},summary:{gap:5,padding:12,borderWidth:1,borderColor:c.border,borderRadius:12,backgroundColor:c.surface},summaryLabel:{fontSize:12,fontWeight:'800',color:'#BC9AFF'},input:{backgroundColor:c.input,borderWidth:1,borderColor:c.border,borderRadius:12,minHeight:48,padding:12,color:c.text,fontSize:15},actions:{flexDirection:'row',gap:8,flexWrap:'wrap'},error:{color:c.danger,fontSize:14}});
