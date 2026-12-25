import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,x-client-info,apikey,content-type','access-control-allow-methods':'POST,OPTIONS'};
const reply=(body:object,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'content-type':'application/json'}});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return reply({error:'METHOD_NOT_ALLOWED'},405);
 const authorization=req.headers.get('authorization')??'';
 if(!authorization.startsWith('Bearer '))return reply({error:'LOGIN_REQUIRED'},401);
 const url=Deno.env.get('SUPABASE_URL')??'',anon=Deno.env.get('SUPABASE_ANON_KEY')??'',service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??'';
 if(!url||!anon||!service)return reply({error:'CONFIG_REQUIRED'},503);
 try{
  const {outletId}=await req.json();
  if(typeof outletId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(outletId))return reply({error:'INVALID_OUTLET'},400);
  const user=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
  const verified=await user.auth.getUser(authorization.slice(7));if(verified.error||!verified.data.user)return reply({error:'LOGIN_REQUIRED'},401);
  const {data,error}=await user.rpc('jwpos_expired_photos',{p_outlet:outletId});
  if(error)return reply({error:'OUTLET_FORBIDDEN'},403);
  const paths=(Array.isArray(data)?data:[]).filter((p):p is string=>typeof p==='string'&&p.startsWith(outletId+'/'));
  if(!paths.length)return reply({removed:0});
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const removed=await admin.storage.from('jwpos-shared-evidence').remove(paths);
  if(removed.error)return reply({error:'PURGE_FAILED'},503);
  return reply({removed:removed.data?.length??0});
 }catch{return reply({error:'PURGE_FAILED'},503)}
});
