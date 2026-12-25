import test from 'node:test';import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import fs from 'node:fs';import {randomUUID} from 'node:crypto';
const db=new PGlite(),owner=randomUUID(),staff=randomUUID(),other=randomUUID(),admin=randomUUID(),A=randomUUID(),B=randomUUID();
const q=(s,p=[])=>db.query(s,p);const login=async uid=>{await db.exec('reset role; set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[uid]);};
const adminCall=async(outlet,action,data={})=>(await q('select public.jwpos_admin($1,$2,$3) as result',[outlet,action,JSON.stringify(data)])).rows[0].result;
const call=async(outlet,action,data={})=>(await q('select public.jwpos_sync($1,$2,$3) as result',[outlet,action,JSON.stringify(data)])).rows[0].result;
test('shared POS: authenticated owner/staff isolation, exact catalog, receipt settings, real cash, photo and idempotent closing',async()=>{
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,service_role;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text,owner_id text,created_at timestamptz default now());alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select,insert on storage.objects to authenticated;`);
 const base='../jadiwangi-app/supabase/migrations';for(const f of fs.readdirSync(base).sort())await db.exec(fs.readFileSync(base+'/'+f,'utf8'));
 await q('insert into auth.users values($1,$5),($2,$6),($3,$7),($4,$8)',[owner,staff,other,admin,'owner@test.invalid','staff@test.invalid','other@test.invalid','admin@test.invalid']);
 await q('insert into public.jw2_owner_access(owner_id) values($1)',[owner]);await q("insert into public.jw2_outlets(id,owner_id,name) values($1,$3,'Pulomas'),($2,$3,'Kalimulya')",[A,B,owner]);
 await db.exec(fs.readFileSync('supabase/catalog/pos_pulomas_service_catalog.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/catalog/pos_pulomas_softener.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/integration/jwpos_shared_v1.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_shared_admin_v2.sql','utf8'));await db.exec('create publication supabase_realtime');await db.exec(fs.readFileSync('supabase/integration/jwpos_owner_realtime_v3.sql','utf8'));
 await login(owner);assert.equal((await call(null,'outlets')).length,2);
 await call(A,'member',{email:'staff@test.invalid',role:'pegawai',active:true});await call(A,'member',{email:'admin@test.invalid',role:'super_admin',active:true});
 await call(A,'settings',{identity:{phone:'081000000001',address:'Alamat uji',terms:'Ketentuan uji'},messages:{ownerPhone:'081000000002',promoEnabled:true,promoText:'Promo uji'}});
 await call(A,'fund',{id:randomUUID(),amount:200000});
 await login(staff);assert.equal((await call(null,'outlets')).length,1);await assert.rejects(call(B,'get'));await assert.rejects(call(A,'settings',{}));await assert.rejects(adminCall(A,'catalog_price',{code:'cks-reg',price:1,reason:'test'}));await assert.rejects(call(A,'fund',{id:randomUUID(),amount:100}));await assert.rejects(call(A,'member',{email:'other@test.invalid',role:'pegawai'}));await assert.rejects(q('select * from jwpos_shared.orders'));
 await assert.rejects(q('select public.jwpos_owner_today($1)',[A]));assert.equal((await q('select count(*)::int as n from public.jwpos_owner_updates')).rows[0].n,0);const book=await call(A,'get');assert.equal(book.catalog.length,70);assert.equal(book.identity.terms,'Ketentuan uji');assert.equal(book.funds[0].amount,200000);assert.equal(book.members.length,0);
 const request={id:randomUUID(),customer:'Pelanggan Uji',phone:'6281000000000',consent:true,marketingConsent:false,items:[{serviceId:'cks-reg',actual:3,dettol:true}],total:57500,deliveryMode:'none'};
 await assert.rejects(call(A,'create',{...request,total:1}));
 let o=await call(A,'create',request);assert.match(o.number,/^JWPUL\/\d{8}\/001$/);assert.equal(o.total,57500);assert.equal(o.items[0].billable,5);assert.equal(o.receiptIdentity.terms,'Ketentuan uji');assert.equal((await call(A,'create',request)).id,o.id);
 await assert.rejects(call(A,'order',{...o,total:1,payment:'PAID',method:'qris'}));
 o=await call(A,'order',{...o,payment:'PAID',method:'cash',cashReceived:60000});assert.equal(o.total,57500);assert.equal(o.payment,'PAID');
 for(const stage of ['WASHING','DRYER','IRON_QUEUE','PACKING','READY'])o=await call(A,'order',{...o,status:stage==='READY'?'READY':'IN_PROGRESS',stage});assert.equal(o.status,'READY');
 o=await call(A,'order',{...o,status:'HANDED_OVER'});assert.equal(o.status,'HANDED_OVER');
 const exp=randomUUID();await assert.rejects(call(A,'expense',{id:exp,note:'Galon',amount:20000}));
 await q("insert into storage.objects values('jwpos-shared-evidence',$1,$2)",[A+'/'+exp+'.jpg',staff]);await call(A,'expense',{id:exp,note:'Galon',amount:20000});
 const close1=await call(A,'close');const close2=await call(A,'close');assert.equal(close2.revision,1);
 const s=(await call(A,'get')).closings[0];assert.equal(s.totals.transactions,1);assert.equal(s.totals.kg,3);assert.equal(s.totals.pettyBalance,180000);assert.equal('income' in s.totals,false);
 await login(owner);const summary=(await q('select public.jwpos_owner_today($1) as summary',[A])).rows[0].summary;assert.equal(summary.income,57500);assert.equal(summary.turnover,57500);assert.equal(summary.transactions,1);assert.equal(summary.pettyBalance,180000);const rev=(await q('select revision from public.jwpos_owner_updates where outlet_id=$1',[A])).rows[0].revision;assert.ok(Number(rev)>=9);assert.equal(Number((await q('select revision from public.jwpos_owner_updates where outlet_id=$1',[B])).rows[0].revision),0);const c=(await call(A,'get')).closings[0];assert.equal(c.totals.income,57500);assert.equal(c.totals.turnover,57500);assert.equal(c.totals.pettyBalance,180000);
 await login(admin);await assert.rejects(q('select public.jwpos_owner_today($1)',[A]));await adminCall(A,'catalog_price',{code:'cks-reg',price:11000,reason:'Uji harga'});assert.equal((await call(A,'get')).catalog.find(c=>c.code==='cks-reg').unit_price,11000);assert.equal((await call(A,'get')).orders[0].total,57500);await adminCall(A,'expense_revision',{id:exp,amount:25000,note:'Galon revisi',reason:'Uji koreksi'});assert.equal((await call(A,'get')).expenses[0].amount,25000);await assert.rejects(adminCall(A,'cancel_order',{id:o.id,rowVersion:o.rowVersion,reason:'Uji batal'}));await assert.rejects(call(A,'member',{email:'other@test.invalid',role:'super_admin'}));await call(A,'member',{email:'other@test.invalid',role:'pegawai',active:true});
 await login(owner);await call(A,'member',{email:'staff@test.invalid',role:'pegawai',active:false});await login(staff);await assert.rejects(call(A,'get'));
 await db.exec('reset role; set role anon');await assert.rejects(call(null,'outlets'));
 }finally{await db.close();}
});
