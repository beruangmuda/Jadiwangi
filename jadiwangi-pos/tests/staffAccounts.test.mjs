import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

test('POS username provisioning atomic, scope and role constrained, retry safe, no leaked email/password', async()=>{
 const db=new PGlite();
 const q=(s,p=[])=>db.query(s,p);
 const owner=randomUUID(),otherOwner=randomUUID(),staff=randomUUID(),admin=randomUUID(),A=randomUUID(),B=randomUUID(),C=randomUUID();
 const login=async uid=>{await db.exec('reset role; set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[uid]);};
 const rpc=async(o,action,d={})=>(await q('select public.jwpos_staff_accounts($1,$2,$3) as result',[o,action,JSON.stringify(d)])).rows[0].result;
 const sync=async(o,action,d={})=>(await q('select public.jwpos_sync($1,$2,$3) as result',[o,action,JSON.stringify(d)])).rows[0].result;
 const prepare=(o,username,role,requestId)=>rpc(o,'prepare',{username,role,requestId});
 const insertAuth=async(id,username,actor,outletId,role,requestId)=>{
  await db.exec('reset role');
  const metadata={jwpos_provision_v1:{username,actor,outletId,role,requestId}};
  // Mirror GoTrue adminUserCreate: INSERT then UpdateAppMetaData before commit.
  return db.transaction(async tx=>{
   await tx.query('insert into auth.users(id,email,raw_app_meta_data) values ($1,$2,$3)',[id,username+'@pos.jadiwangi.invalid',JSON.stringify({provider:'email'})]);
   await tx.query('update auth.users set raw_app_meta_data=$1 where id=$2',[JSON.stringify(metadata),id]);
  });
 };
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb,raw_user_meta_data jsonb,encrypted_password text);
 create unique index auth_email_unique on auth.users(lower(email));
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,service_role;
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text,owner_id text,created_at timestamptz default now());alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select,insert on storage.objects to authenticated;`);
 const base='../jadiwangi-app/supabase/migrations';for(const f of fs.readdirSync(base).sort())await db.exec(fs.readFileSync(base+'/'+f,'utf8'));
 await q('insert into auth.users(id,email) values($1,$5),($2,$6),($3,$7),($4,$8)',[owner,otherOwner,staff,admin,'owner@test.invalid','other@test.invalid','staff@test.invalid','admin@test.invalid']);
 await q('insert into public.jw2_owner_access(owner_id) values($1),($2)',[owner,otherOwner]);
 await q("insert into public.jw2_outlets(id,owner_id,name) values($1,$4,'Pulomas'),($2,$4,'Kalimulya'),($3,$5,'Other')",[A,B,C,owner,otherOwner]);
 for(const f of ['pos_pulomas_service_catalog.sql','pos_pulomas_softener.sql'])await db.exec(fs.readFileSync('supabase/catalog/'+f,'utf8'));
 for(const f of ['jwpos_shared_v1.sql','jwpos_shared_admin_v2.sql','jwpos_staff_username_v6.sql','jwpos_staff_password_reset_v7.sql'])await db.exec(fs.readFileSync('supabase/integration/'+f,'utf8'));
 await login(owner);
 await sync(A,'member',{email:'staff@test.invalid',role:'pegawai',active:true});
 await sync(A,'member',{email:'admin@test.invalid',role:'super_admin',active:true});
 const legacy=await rpc(A,'list');assert.equal(legacy.length,2);assert.equal(legacy.every(x=>x.legacy&&x.username===null&& !('email' in x)),true);
 const id=randomUUID(),req=randomUUID();
 assert.deepEqual(await prepare(A,'Kasir_01','pegawai',req),{alreadyCreated:false});
 await assert.rejects(prepare(A,'x@y.com','pegawai',req));
 await assert.rejects(prepare(C,'kasir_01','pegawai',req));
 await insertAuth(id,'kasir_01',owner,A,'pegawai',req);
 await login(owner);
 assert.deepEqual(await prepare(A,'kasir_01','pegawai',req),{alreadyCreated:true});
 await assert.rejects(prepare(A,'kasir_01','pegawai',randomUUID()),/USERNAME_UNAVAILABLE/);
 await assert.rejects(prepare(B,'kasir_01','pegawai',req),/USERNAME_UNAVAILABLE/);
 const prior=await rpc(A,'list'),created=prior.find(x=>x.userId===id);
 assert.deepEqual(created,{userId:id,username:'kasir_01',legacy:false,role:'pegawai',active:true});
 assert.equal(prior.some(x=>'email' in x||'password' in x),false);
 await login(id);assert.equal((await sync(null,'outlets')).length,1);
 await assert.rejects(rpc(A,'list'),/POS_ACCOUNT_FORBIDDEN/);
 await assert.rejects(rpc(A,'active',{userId:admin,active:false}));
 await login(owner);
 await rpc(A,'active',{userId:id,active:false});await login(id);assert.equal((await sync(null,'outlets')).length,0);await assert.rejects(sync(A,'get'));
 await login(owner);assert.deepEqual(await prepare(A,'kasir_01','pegawai',req),{alreadyCreated:true});assert.equal((await rpc(A,'list')).find(x=>x.userId===id).active,false);
 await rpc(A,'active',{userId:id,active:true});
 await login(admin);
 await assert.rejects(prepare(A,'admin2','super_admin',randomUUID()),/FORBIDDEN/);
 await assert.rejects(prepare(B,'b_staff','pegawai',randomUUID()),/FORBIDDEN/);
 await assert.rejects(rpc(A,'active',{userId:admin,active:false}));
 const approved=randomUUID();assert.deepEqual(await prepare(A,'employee2','pegawai',approved),{alreadyCreated:false});
 await login(owner);await rpc(A,'active',{userId:admin,active:false});
 const disallowed=randomUUID();await assert.rejects(insertAuth(disallowed,'employee2',admin,A,'pegawai',approved),/POS_PROVISION_FORBIDDEN/);
 assert.equal((await q('select count(*)::int as n from auth.users where id=$1',[disallowed])).rows[0].n,0);
 const forged=randomUUID();await assert.rejects(q('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)',[forged,'spoof@pos.jadiwangi.invalid',JSON.stringify({jwpos_provision_v1:{username:'spoof',actor:owner,outletId:A,role:'super_admin',requestId:randomUUID()}})]),/INVALID_POS_PROVISION/);
 await assert.rejects(insertAuth(randomUUID(),'forbidden',otherOwner,A,'pegawai',randomUUID()),/FORBIDDEN/);
 await assert.rejects(q('update auth.users set email=$1 where id=$2',['changed@example.com',id]),/POS_USERNAME_IMMUTABLE/);
 await assert.rejects(q('update auth.users set email=$1 where id=$2',['new@pos.jadiwangi.invalid',staff]),/POS_USERNAME_IMMUTABLE/);
 // Ordinary accounts still register normally and existing member access remains intact.
 await q('insert into auth.users(id,email) values($1,$2)',[randomUUID(),'normal@example.com']);
 // Reset is Owner-only, permitted for an inactive username account without changing rights.
 const reset=async(o,action,target,requestId,attemptId)=>(await q('select public.jwpos_staff_password_reset($1,$2,$3) as r',[o,action,JSON.stringify({userId:target,requestId,attemptId})])).rows[0].r;
 const resetAuth=async(target,actor,o,req,attempt,dummyHash='synthetic_hash_1')=>{
  await db.exec('reset role');
  return db.transaction(async tx=>{
   await tx.query('update auth.users set encrypted_password=$2 where id=$1',[target,dummyHash]);
   await tx.query("update auth.users set raw_app_meta_data=coalesce(raw_app_meta_data,'{}'::jsonb)||$2::jsonb where id=$1",[target,JSON.stringify({jwpos_staff_reset_v1:{actor,outletId:o,requestId:req,attemptId:attempt}})]);
  });
 };
 await login(owner);
 await assert.rejects(reset(A,'claim',owner,randomUUID(),randomUUID()),/FORBIDDEN/);
 await assert.rejects(reset(A,'claim',staff,randomUUID(),randomUUID()),/FORBIDDEN/);
 await assert.rejects(reset(B,'claim',id,randomUUID(),randomUUID()),/FORBIDDEN/);
 await db.exec('reset role');await q('update jwpos_shared.members set active=true where outlet_id=$1 and user_id=$2',[A,admin]);
 await login(admin);await assert.rejects(reset(A,'claim',id,randomUUID(),randomUUID()),/FORBIDDEN/);
 await login(id);await assert.rejects(reset(A,'claim',id,randomUUID(),randomUUID()),/FORBIDDEN/);
 await assert.rejects(q('update auth.users set encrypted_password=$1 where id=$2',['unauthorized',id]));
 await login(owner);await rpc(A,'active',{userId:id,active:false});
 const resetReq=randomUUID(),resetAttempt=randomUUID();
 assert.deepEqual(await reset(A,'claim',id,resetReq,resetAttempt),{state:'claimed'});
 assert.deepEqual(await reset(A,'claim',id,resetReq,randomUUID()),{state:'pending'});
 assert.deepEqual(await reset(A,'claim',id,randomUUID(),randomUUID()),{state:'pending'});
 await resetAuth(id,owner,A,resetReq,resetAttempt);
 await login(owner);assert.deepEqual(await reset(A,'status',id,resetReq,resetAttempt),{state:'completed'});
 assert.deepEqual(await reset(A,'claim',id,resetReq,randomUUID()),{state:'completed'});
 assert.deepEqual((await rpc(A,'list')).find(m=>m.userId===id),{userId:id,username:'kasir_01',legacy:false,role:'pegawai',active:false});
 await db.exec('reset role');assert.equal((await q('select encrypted_password from auth.users where id=$1',[id])).rows[0].encrypted_password,'synthetic_hash_1');
 const resetAudit=await q("select actor,action,record_id from jwpos_shared.audit where action='staff_password_reset'");
 assert.deepEqual(resetAudit.rows,[{actor:owner,action:'staff_password_reset',record_id:id}]);
 await login(owner);const crossReq=randomUUID(),crossAttempt=randomUUID();
 assert.deepEqual(await reset(A,'claim',id,crossReq,crossAttempt),{state:'claimed'});
 await db.exec('reset role');await q("insert into jwpos_shared.members(outlet_id,user_id,role,active) values($1,$2,'pegawai',false)",[C,id]);
 await assert.rejects(resetAuth(id,owner,A,crossReq,crossAttempt,'synthetic_hash_2'),/POS_RESET_FORBIDDEN/);
 assert.equal((await q('select encrypted_password from auth.users where id=$1',[id])).rows[0].encrypted_password,'synthetic_hash_1');
 await login(owner);await assert.rejects(reset(A,'claim',id,randomUUID(),randomUUID()),/FORBIDDEN/);
 await login(otherOwner);await assert.rejects(reset(C,'claim',id,randomUUID(),randomUUID()),/FORBIDDEN/);
 await db.exec('reset role');await q('delete from jwpos_shared.members where outlet_id=$1 and user_id=$2',[C,id]);
 await login(owner);assert.deepEqual(await reset(A,'release',id,crossReq,crossAttempt),{state:'released'});
 await assert.rejects(resetAuth(id,owner,A,crossReq,crossAttempt,'late_hash'),/INVALID_RESET/);
 assert.equal((await q('select encrypted_password from auth.users where id=$1',[id])).rows[0].encrypted_password,'synthetic_hash_1');
 await db.exec('set role anon');await assert.rejects(rpc(A,'list'));await assert.rejects(reset(A,'claim',id,randomUUID(),randomUUID()));

 }finally{await db.close()}
});
