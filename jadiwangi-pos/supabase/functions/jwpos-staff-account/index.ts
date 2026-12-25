import {createClient} from 'npm:@supabase/supabase-js@2.121.0';
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'authorization,x-client-info,apikey,content-type','access-control-allow-methods':'POST,OPTIONS'};
const reply=(body:object,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'content-type':'application/json','cache-control':'no-store'}});
const isUuid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const safeError=(message:string)=>message.includes('USERNAME_UNAVAILABLE')?reply({error:'USERNAME_UNAVAILABLE'},409):message.includes('FORBIDDEN')?reply({error:'FORBIDDEN'},403):reply({error:'CREATE_FAILED'},503);
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return reply({error:'METHOD_NOT_ALLOWED'},405);
 const authorization=req.headers.get('authorization')??'';
 if(!authorization.startsWith('Bearer '))return reply({error:'LOGIN_REQUIRED'},401);
 const url=Deno.env.get('SUPABASE_URL')??'',anon=Deno.env.get('SUPABASE_ANON_KEY')??'',service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')??'';
 if(!url||!anon||!service)return reply({error:'CONFIG_REQUIRED'},503);
 try{
  const user=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
  const verified=await user.auth.getUser(authorization.slice(7));
  if(verified.error||!verified.data.user)return reply({error:'LOGIN_REQUIRED'},401);
  // Request body contains credentials. Never log it, echo it or store the raw password.
  const raw=await req.text();if(raw.length>2000)return reply({error:'INVALID_ACCOUNT'},400);
  let data;try{data=JSON.parse(raw)}catch{return reply({error:'INVALID_ACCOUNT'},400)}
  if(!data||typeof data!=='object'||Array.isArray(data))return reply({error:'INVALID_ACCOUNT'},400);
  if(data.action==='reset_password'){
   const {outletId,requestId,userId,password}=data;
   if(!isUuid(outletId)||!isUuid(requestId)||!isUuid(userId)||typeof password!=='string'||password.length<8||password.length>64||new TextEncoder().encode(password).length>72||!password.trim())return reply({error:'INVALID_PASSWORD'},400);
   const attemptId=crypto.randomUUID();
   const args={p_outlet:outletId,p_action:'claim',p_data:{userId,requestId,attemptId}};
   const claim=await user.rpc('jwpos_staff_password_reset',args);
   if(claim.error)return safeError(claim.error.message);
   if(claim.data?.state==='completed')return reply({ok:true});
   if(claim.data?.state==='pending')return reply({error:'RESET_PENDING'},409);
   if(claim.data?.state!=='claimed')return reply({error:'RESET_FAILED'},503);
   const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
   // No email is sent. The deferred SQL trigger rechecks all membership owners
   // and writes the reset receipt/audit atomically with GoTrue's password update.
   const result=await admin.auth.admin.updateUserById(userId,{password,app_metadata:{jwpos_staff_reset_v1:{actor:verified.data.user.id,outletId,requestId,attemptId}}});
   const status=await user.rpc('jwpos_staff_password_reset',{...args,p_action:'status'});
   if(!status.error&&status.data?.state==='completed')return reply({ok:true});
   if(status.error)return safeError(status.error.message);
   // Release only a definite rejected request; a timeout/unknown outcome remains
   // pending until verification or the lease expires. Never echo Auth error details.
   if(result.error&&['weak_password','validation_failed','user_not_found'].includes(result.error.code??'')){
    await user.rpc('jwpos_staff_password_reset',{...args,p_action:'release'});
    return reply({error:result.error.code==='weak_password'?'INVALID_PASSWORD':'RESET_FAILED'},400);
   }
   return reply({error:'RESET_PENDING'},409);
  }
  if(data.action!==undefined&&data.action!=='create')return reply({error:'INVALID_ACCOUNT'},400);
  const {outletId,requestId,role,password}=data,username=typeof data.username==='string'?data.username.trim().toLowerCase():'';
  if(!isUuid(outletId)||!isUuid(requestId)||!['pegawai','super_admin'].includes(role)||!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(username)||
   typeof password!=='string'||password.length<8||password.length>64||new TextEncoder().encode(password).length>72||!password.trim())return reply({error:'INVALID_ACCOUNT'},400);
  const args={p_outlet:outletId,p_action:'prepare',p_data:{username,role,requestId}};
  const before=await user.rpc('jwpos_staff_accounts',args);
  if(before.error)return safeError(before.error.message);
  if(before.data?.alreadyCreated===true)return reply({ok:true});
  if(before.data?.alreadyCreated!==false)return reply({error:'CREATE_FAILED'},503);
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  // Auth Admin uses a reserved non-routable login address and confirms it without sending email.
  // The DB trigger atomically creates the outlet access; the actor comes from verified Auth.
  const result=await admin.auth.admin.createUser({email:username+'@pos.jadiwangi.invalid',password,email_confirm:true,app_metadata:{jwpos_provision_v1:{actor:verified.data.user.id,outletId,requestId,role,username}}});
  // Verify through user-scoped RPC even if Auth reported a timeout / duplicate race. Do not
  // delete an existing account or retry with a different request ID on uncertain outcome.
  const after=await user.rpc('jwpos_staff_accounts',args);
  if(!after.error&&after.data?.alreadyCreated===true)return reply({ok:true});
  if(after.error)return safeError(after.error.message);
  if(result.error&&['email_exists','user_already_exists'].includes(result.error.code??''))return reply({error:'USERNAME_UNAVAILABLE'},409);
  return reply({error:'CREATE_FAILED'},503);
 }catch{return reply({error:'CREATE_FAILED'},503)}
});
