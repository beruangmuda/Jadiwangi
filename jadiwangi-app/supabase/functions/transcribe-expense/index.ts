import { createClient } from 'npm:@supabase/supabase-js@2';
// The function never writes a ledger row. It only transcribes one explicitly recorded utterance.
const MAX_BYTES=2*1024*1024;
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
const types:Record<string,string>={'audio/mp4':'m4a','audio/m4a':'m4a','audio/x-m4a':'m4a','audio/webm':'webm','audio/wav':'wav','audio/mpeg':'mp3','audio/ogg':'ogg'};
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return json({error:'Method not supported'},405);
 try{
  const header=req.headers.get('authorization')||'';
  if(!/^Bearer\s+\S+$/i.test(header))return json({error:'Masuk sebagai Owner terlebih dahulu.'},401);
  const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),apiKey=Deno.env.get('OPENAI_API_KEY');
  const allowed=(Deno.env.get('VOICE_ALLOWED_USER_IDS')||'').split(',').map(x=>x.trim()).filter(Boolean);
  if(!url||!anon||!apiKey||!allowed.length)return json({error:'Pengenalan suara belum dikonfigurasi.'},503);
  const supabase=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await supabase.auth.getUser(header.replace(/^Bearer\s+/i,''));
  if(error||!data.user||!allowed.includes(data.user.id))return json({error:'Akses pengenalan suara tidak diizinkan.'},403);
  const size=Number(req.headers.get('content-length')||0);
  if(size>MAX_BYTES)return json({error:'Rekaman terlalu panjang.'},413);
  const mime=(req.headers.get('content-type')||'').split(';')[0].toLowerCase();
  const ext=types[mime];if(!ext)return json({error:'Format rekaman tidak didukung.'},415);
  const reader=req.body?.getReader();if(!reader)return json({error:'Rekaman kosong.'},400);
  const chunks:Uint8Array[]=[];let bytes=0;
  while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>MAX_BYTES){await reader.cancel();return json({error:'Rekaman terlalu panjang.'},413);}chunks.push(part.value);}
  if(bytes<32)return json({error:'Rekaman terlalu pendek.'},400);
  const audio=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){audio.set(chunk,offset);offset+=chunk.byteLength;}
  const form=new FormData();form.append('file',new Blob([audio],{type:mime}),'expense.'+ext);
  form.append('model','gpt-transcribe');form.append('languages[]','id');
  // Audio is forwarded, not stored or logged. No app secrets are sent to the provider except its server key.
  const response=await fetch('https://api.openai.com/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+apiKey},body:form,signal:AbortSignal.timeout(25000)});
  if(!response.ok)return json({error:'Pengenalan suara gagal. Coba lagi atau gunakan dikte keyboard.'},502);
  const dataOut=await response.json();const text=typeof dataOut.text==='string'?dataOut.text.trim().slice(0,500):'';
  if(!text)return json({error:'Suara belum terdengar jelas.'},422);
  return json({text});
 }catch{return json({error:'Pengenalan suara tidak tersedia. Coba lagi nanti.'},500);}
});
