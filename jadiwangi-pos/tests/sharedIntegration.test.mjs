import test from 'node:test';import assert from 'node:assert/strict';import {PGlite} from '@electric-sql/pglite';import fs from 'node:fs';import {randomUUID} from 'node:crypto';
const db=new PGlite(),owner=randomUUID(),staff=randomUUID(),other=randomUUID(),admin=randomUUID(),A=randomUUID(),B=randomUUID();
const q=(s,p=[])=>db.query(s,p);const login=async uid=>{await db.exec('reset role; set role authenticated');await q("select set_config('request.jwt.claim.sub',$1,false)",[uid]);};
const adminCall=async(outlet,action,data={})=>(await q('select public.jwpos_admin($1,$2,$3) as result',[outlet,action,JSON.stringify(data)])).rows[0].result;
const call=async(outlet,action,data={})=>(await q('select public.jwpos_sync($1,$2,$3) as result',[outlet,action,JSON.stringify(data)])).rows[0].result;
test('shared POS: authenticated owner/staff isolation, exact catalog, receipt settings, real cash, photo and idempotent closing',async()=>{
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,raw_app_meta_data jsonb default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,service_role;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text,name text,owner_id text,created_at timestamptz default now(),metadata jsonb default '{}'::jsonb);alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select,insert on storage.objects to authenticated;`);
 const base='../jadiwangi-app/supabase/migrations';for(const f of fs.readdirSync(base).sort())await db.exec(fs.readFileSync(base+'/'+f,'utf8'));
 await q('insert into auth.users values($1,$5),($2,$6),($3,$7),($4,$8)',[owner,staff,other,admin,'owner@test.invalid','staff@test.invalid','other@test.invalid','admin@test.invalid']);
 await q('insert into public.jw2_owner_access(owner_id) values($1)',[owner]);await q("insert into public.jw2_outlets(id,owner_id,name) values($1,$3,'Pulomas'),($2,$3,'Kalimulya')",[A,B,owner]);
 await db.exec(fs.readFileSync('supabase/catalog/pos_pulomas_service_catalog.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/catalog/pos_pulomas_softener.sql','utf8'));
 await db.exec(fs.readFileSync('supabase/integration/jwpos_shared_v1.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_shared_admin_v2.sql','utf8'));await db.exec('create publication supabase_realtime');await db.exec(fs.readFileSync('supabase/integration/jwpos_owner_realtime_v3.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_owner_reports_v4.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_owner_period_v5.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_staff_username_v6.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_closing_day_v8.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_finance_notes_v9.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_payment_filter_v10.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_static_qris_v11.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_home_income_v12.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_static_qris_display_v13.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_checkout_draft_v14.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_production_worker_v15.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_production_range_v16.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_my_production_v17.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_customer_directory_v17a.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_historical_customer_reports_v17b.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_customer_parent_v17c.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_owner_closing_report_v18.sql','utf8'));
 await login(owner);assert.equal((await call(null,'outlets')).length,2);
 await call(A,'member',{email:'staff@test.invalid',role:'pegawai',active:true});await call(A,'member',{email:'admin@test.invalid',role:'super_admin',active:true});
 await call(A,'settings',{identity:{phone:'081000000001',address:'Alamat uji',terms:'Ketentuan uji'},messages:{ownerPhone:'081000000002',promoEnabled:true,promoText:'Promo uji'}});
 await call(A,'fund',{id:randomUUID(),amount:200000});
 await login(staff);assert.equal((await call(null,'outlets')).length,1);await assert.rejects(call(B,'get'));await assert.rejects(call(A,'settings',{}));await assert.rejects(adminCall(A,'catalog_price',{code:'cks-reg',price:1,reason:'test'}));await assert.rejects(call(A,'fund',{id:randomUUID(),amount:100}));await assert.rejects(call(A,'member',{email:'other@test.invalid',role:'pegawai'}));await assert.rejects(q('select * from jwpos_shared.orders'));
 await assert.rejects(q('select public.jwpos_owner_today($1)',[A]));await assert.rejects(q('select public.jwpos_owner_report($1,2026,$2,0)',[A,'2026-12-01']));await assert.rejects(q('select public.jwpos_owner_period($1,$2,$2,0)',[A,'2026-12-01']));assert.equal((await q('select count(*)::int as n from public.jwpos_owner_updates')).rows[0].n,0);const book=await call(A,'get');assert.equal(book.catalog.length,70);assert.equal(book.identity.terms,'Ketentuan uji');assert.equal(book.funds[0].amount,200000);assert.equal(book.members.length,0);
 const request={id:randomUUID(),customer:'Pelanggan Uji',phone:'6281000000000',consent:true,marketingConsent:false,items:[{serviceId:'cks-reg',actual:3,dettol:true}],total:57500,deliveryMode:'none'};
 await assert.rejects(call(A,'create',{...request,total:1}));
 let o=await call(A,'create',request);assert.match(o.number,/^JWPUL\/\d{8}\/001$/);assert.equal(o.total,57500);assert.equal(o.items[0].billable,5);assert.equal(o.receiptIdentity.terms,'Ketentuan uji');assert.equal((await call(A,'create',request)).id,o.id);
 await assert.rejects(call(A,'order',{...o,total:1,payment:'PAID',method:'qris'}));
 o=await call(A,'order',{...o,payment:'PAID',method:'cash',cashReceived:60000});assert.equal(o.total,57500);assert.equal(o.payment,'PAID');
 for(const stage of ['WASHING','DRYER','IRON_QUEUE','PACKING','READY'])o=await call(A,'order',{...o,status:stage==='READY'?'READY':'IN_PROGRESS',stage});assert.equal(o.status,'READY');
 // Persist only the successful opening of the READY WhatsApp composer; the POS gates handover on this returned event.
 assert.ok(!o.notices.some(n=>n.event==='ready'&&n.state==='opened'));
 o=await call(A,'order',{...o,notices:[...o.notices,{event:'ready',state:'opened',at:new Date().toISOString()}]});
 assert.equal(o.status,'READY');assert.equal(o.notices.filter(n=>n.event==='ready'&&n.state==='opened').length,1);
 const readyStored=(await call(A,'get')).orders.find(x=>x.id===o.id);assert.equal(readyStored.notices.find(n=>n.event==='ready').state,'opened');
 o=await call(A,'order',{...o,status:'HANDED_OVER'});assert.equal(o.status,'HANDED_OVER');
 const exp=randomUUID();await assert.rejects(call(A,'expense',{id:exp,note:'Galon',amount:20000}));
 await q("insert into storage.objects values('jwpos-shared-evidence',$1,$2)",[A+'/'+exp+'.jpg',staff]);await call(A,'expense',{id:exp,note:'Galon',amount:20000});
 const close1=await call(A,'close');const close2=await call(A,'close');assert.equal(close2.revision,1);
 const currentDay=(await q("select ((now() at time zone 'Asia/Jakarta')::date)::text as day")).rows[0].day;
 assert.equal((await call(A,'close',{expectedDay:currentDay})).revision,1);
 await assert.rejects(call(A,'close',{expectedDay:'2000-01-01'}),/CLOSING_DAY_CHANGED/);
 const s=(await call(A,'get')).closings[0];assert.equal(s.totals.transactions,1);assert.equal(s.totals.kg,3);assert.equal(s.totals.pettyBalance,180000);assert.equal('income' in s.totals,false);
 await login(owner);const summary=(await q('select public.jwpos_owner_today($1) as summary',[A])).rows[0].summary;assert.equal(summary.income,57500);assert.equal(summary.turnover,57500);assert.equal(summary.transactions,1);assert.equal(summary.pettyBalance,180000);const rev=(await q('select revision from public.jwpos_owner_updates where outlet_id=$1',[A])).rows[0].revision;assert.ok(Number(rev)>=9);assert.equal(Number((await q('select revision from public.jwpos_owner_updates where outlet_id=$1',[B])).rows[0].revision),0);const period=summary.day.slice(0,7)+'-01',year=Number(summary.day.slice(0,4));const readReport=async()=> (await q('select public.jwpos_owner_report($1,$2,$3,0) as r',[A,year,period])).rows[0].r;let rep=await readReport();assert.equal(rep.financial.received,57500);assert.equal(rep.financial.turnover,57500);assert.equal(rep.financial.pettySpent,20000);assert.equal(rep.products[0].orders,1);assert.equal(rep.customers[0].spend,57500);assert.equal(rep.customers[0].priorSpend,null);assert.equal(rep.transactionCount,1);assert.equal(rep.transactions[0].number,o.number);assert.equal('phone' in rep.customers[0],false);const periodRpc=async(outlet,start,end,offset=0)=>(await q('select public.jwpos_owner_period($1,$2,$3,$4) as r',[outlet,start,end,offset])).rows[0].r;
 const daily=await periodRpc(A,summary.day,summary.day);assert.equal(daily.financial.received,57500);assert.equal(daily.financial.turnover,57500);assert.equal(daily.financial.pettySpent,20000);assert.deepEqual(daily.counts,{orders:1,kg:3,pcs:0,meters:0});assert.equal(daily.transactions[0].number,o.number);
 assert.deepEqual((await periodRpc(B,summary.day,summary.day)).counts,{orders:0,kg:0,pcs:0,meters:0});await assert.rejects(periodRpc(A,summary.day,'1900-01-01'));await assert.rejects(periodRpc(A,summary.day,'9999-12-31'));
 const c=(await call(A,'get')).closings[0];assert.equal(c.totals.income,57500);assert.equal(c.totals.turnover,57500);assert.equal(c.totals.pettyBalance,180000);
 await db.exec('reset role');const priorDate=(year-1)+period.slice(4),priorId=randomUUID();const previous={...o,id:priorId,number:'JWPUL/'+priorDate.replaceAll('-','')+'/001',createdAt:priorDate+'T03:00:00Z',paidAt:priorDate+'T04:00:00Z',total:20000,items:[{...o.items[0],subtotal:20000}]};await q('insert into jwpos_shared.orders(id,outlet_id,business_date,seq,snapshot) values($1,$2,$3,1,$4)',[priorId,A,priorDate,JSON.stringify(previous)]);await login(owner);rep=await readReport();assert.equal(rep.products[0].priorOrders,1);assert.equal(rep.customers[0].priorSpend,20000);assert.equal(rep.financial.received,57500);const oldRev=Number((await q('select revision from public.jwpos_owner_updates where outlet_id=$1',[A])).rows[0].revision);await q("insert into public.jw2_ledger(owner_id,outlet_id,client_id,business_date,kind,category,amount,method,note) values($1,$2,'pulse-test',$3,'expense','Detergen',1000,'other','Uji')",[owner,A,summary.day]);assert.equal(Number((await q('select revision from public.jwpos_owner_updates where outlet_id=$1',[A])).rows[0].revision),oldRev+1);
 await login(admin);await assert.rejects(q('select public.jwpos_owner_today($1)',[A]));await assert.rejects(q('select public.jwpos_owner_report($1,$2,$3,0)',[A,year,period]));await adminCall(A,'catalog_price',{code:'cks-reg',price:11000,reason:'Uji harga'});assert.equal((await call(A,'get')).catalog.find(c=>c.code==='cks-reg').unit_price,11000);assert.equal((await call(A,'get')).orders[0].total,57500);await adminCall(A,'expense_revision',{id:exp,amount:25000,note:'Galon revisi',reason:'Uji koreksi'});assert.equal((await call(A,'get')).expenses[0].amount,25000);await assert.rejects(adminCall(A,'cancel_order',{id:o.id,rowVersion:o.rowVersion,reason:'Uji batal'}));await assert.rejects(call(A,'member',{email:'other@test.invalid',role:'super_admin'}));await call(A,'member',{email:'other@test.invalid',role:'pegawai',active:true});
 await login(owner);await call(A,'member',{email:'staff@test.invalid',role:'pegawai',active:false});await login(staff);await assert.rejects(call(A,'get'));
 await db.exec('reset role');
 const d1='2025-06-01', d2='2025-06-02', d3='2025-06-03';
 const make=(d,seq,at,paid,items,status='RECEIVED')=>({id:randomUUID(),number:'TEST/'+d+'/'+seq,customer:'Uji',createdAt:at,paidAt:paid,status,payment:paid?'PAID':'UNPAID',method:paid?'cash':null,total:1000,items});
 const items=[{name:'Kiloan',unit:'kg',actual:3,billable:5,subtotal:700},{name:'Satuan',unit:'pcs',actual:2,billable:2,subtotal:200},{name:'Gorden',unit:'m',actual:1.5,billable:1.5,subtotal:100}];
 const first=make(d1,1,'2025-06-01T12:00:00Z','2025-06-01T17:00:00Z',items); // paid exactly 00:00 WIB on 2 June
 const second=make(d2,1,'2025-06-01T17:00:00Z',null,items);
 const canceled=make(d2,2,'2025-06-02T12:00:00Z',null,items,'CANCELLED');
 const outside=make(d3,1,'2025-06-02T17:00:00Z','2025-06-02T17:00:00Z',items);
 for(const [d,seq,record] of [[d1,1,first],[d2,1,second],[d2,2,canceled],[d3,1,outside]])await q('insert into jwpos_shared.orders(id,outlet_id,business_date,seq,snapshot) values($1,$2,$3,$4,$5)',[record.id,A,d,seq,JSON.stringify(record)]);
 // 25 additional order rows, then 2 pages whose order IDs never overlap.
 for(let i=3;i<28;i++){const r=make(d2,i,'2025-06-02T06:00:00Z',null,items);await q('insert into jwpos_shared.orders(id,outlet_id,business_date,seq,snapshot) values($1,$2,$3,$4,$5)',[r.id,A,d2,i,JSON.stringify(r)])}
 await login(owner);const range=await periodRpc(A,d2,d2);
 assert.equal(range.financial.received,1000);assert.equal(range.financial.cash,1000);assert.equal(range.financial.turnover,26000);assert.equal(range.financial.outstanding,26000);assert.deepEqual(range.counts,{orders:26,kg:78,pcs:52,meters:39});
 assert.equal(range.transactions.length,25);const more=await periodRpc(A,d2,d2,25);assert.equal(more.transactions.length,1);assert.equal(new Set([...range.transactions,...more.transactions].map(x=>x.id)).size,26);assert.deepEqual(more.counts,range.counts);
 assert.equal(range.financeTransactionCount,27);assert.equal(range.financeTransactions.length,25);assert.equal(more.financeTransactions.length,2);const financeNotes=[...range.financeTransactions,...more.financeTransactions];assert.equal(new Set(financeNotes.map(x=>x.id)).size,27);const priorPaid=financeNotes.find(x=>x.id===first.id);assert.equal(priorPaid.orderInPeriod,false);assert.equal(priorPaid.paidInPeriod,true);assert.equal(priorPaid.total,1000);assert.equal(priorPaid.items[0].actual,3);assert.equal(priorPaid.items[0].billable,5);assert.equal(daily.financeTransactionCount,1);assert.equal(daily.financeTransactions[0].paidInPeriod,true);assert.equal(daily.financeTransactions[0].orderInPeriod,true);
 const payments=async(outlet,method,offset=0)=>(await q('select public.jwpos_owner_payment_period($1,$2,$2,$3,$4) as r',[outlet,d2,method,offset])).rows[0].r;
 const cash=await payments(A,'cash');assert.equal(cash.paymentMethod,'cash');assert.equal(cash.financial.received,1000);assert.equal(cash.financeTransactionCount,1);assert.equal(cash.financeTransactions[0].id,first.id);assert.equal(cash.financeTransactions[0].orderInPeriod,false);assert.equal((await payments(A,'qris')).financeTransactionCount,0);
 await db.exec('reset role');
 for(let i=30;i<57;i++){const r={...make(d2,i,'2025-06-02T06:00:00Z','2025-06-02T08:00:00Z',items),method:'qris'};await q('insert into jwpos_shared.orders(id,outlet_id,business_date,seq,snapshot) values($1,$2,$3,$4,$5)',[r.id,A,d2,i,JSON.stringify(r)])}
 const late={...make(d2,58,'2025-06-02T06:00:00Z','2025-06-02T17:00:00Z',items),method:'qris'};await q('insert into jwpos_shared.orders(id,outlet_id,business_date,seq,snapshot) values($1,$2,$3,$4,$5)',[late.id,A,d2,58,JSON.stringify(late)]);
 const pending={...make(d2,59,'2025-06-02T06:00:00Z',null,items),method:'qris',payment:'PENDING'};await q('insert into jwpos_shared.orders(id,outlet_id,business_date,seq,snapshot) values($1,$2,$3,$4,$5)',[pending.id,A,d2,59,JSON.stringify(pending)]);
 await login(owner);const qr=await payments(A,'qris'),qr2=await payments(A,'qris',25);assert.equal(qr.financial.received,27000);assert.equal(qr.financial.cash,0);assert.equal(qr.financial.qris,27000);assert.equal(qr.financeTransactionCount,27);assert.equal(qr.financeTransactions.length,25);assert.equal(qr2.financeTransactions.length,2);assert.equal(new Set([...qr.financeTransactions,...qr2.financeTransactions].map(x=>x.id)).size,27);assert.ok(qr.financeTransactions.every(x=>x.method==='qris'&&x.payment==='PAID'&&x.paidInPeriod));assert.equal((await payments(B,'qris')).financeTransactionCount,0);const allPaid=await payments(A,'all');assert.equal(allPaid.financial.received,28000);assert.equal(allPaid.financial.cash,1000);assert.equal(allPaid.financial.qris,27000);assert.equal(allPaid.financeTransactionCount,28);assert.equal((await payments(A,'all',25)).financeTransactions.length,3);await assert.rejects(payments(A,'invalid'));assert.equal((await payments(A,'cash')).financial.received,1000);
 await login(staff);await assert.rejects(payments(A,'cash'));await login(other);await assert.rejects(payments(A,'qris'));await db.exec('reset role; set role anon');await assert.rejects(payments(A,'cash'));
 await login(staff);await assert.rejects(periodRpc(A,d2,d2));await login(other);await assert.rejects(periodRpc(A,d2,d2));await db.exec('reset role; set role anon');await assert.rejects(q('select public.jwpos_owner_period($1,$2,$2,0)',[A,d2]));
 // Confirm a real static QRIS-shaped payment only against synthetic local database rows.
 await login(other);
 const static1=await call(A,'create',{...request,total:60000,id:randomUUID()});const static2=await call(A,'create',{...request,total:60000,id:randomUUID()});
 const qrRequest=randomUUID(),qrPath=A+'/qris/'+qrRequest+'.jpg',qrData={id:static1.id,rowVersion:static1.rowVersion,requestId:qrRequest,reference:' local-ref-100 ',amount:static1.total,checked:true};
 await assert.rejects(call(A,'qris_static',qrData),/QRIS_PHOTO_REQUIRED/);await assert.rejects(call(A,'qris_static',{...qrData,amount:1}),/QRIS_AMOUNT_MISMATCH/);await assert.rejects(call(A,'qris_static',{...qrData,checked:false}),/QRIS_CHECK_REQUIRED/);
 await q("insert into storage.objects(bucket_id,name,owner_id,metadata) values('jwpos-shared-evidence',$1,$2,$3)",[qrPath,other,JSON.stringify({size:123000,mimetype:'image/jpeg'})]);
 let confirmed=await call(A,'qris_static',qrData);assert.equal(confirmed.payment,'PAID');assert.equal(confirmed.method,'qris');assert.equal(confirmed.paymentSource,'qris_static');assert.equal(confirmed.rowVersion,static1.rowVersion+1);
 assert.equal((await call(A,'qris_static',qrData)).rowVersion,confirmed.rowVersion);
 await assert.rejects(call(A,'qris_static',{...qrData,id:static2.id,rowVersion:static2.rowVersion}),/QRIS_REFERENCE_USED/);
 await assert.rejects(call(B,'qris_static',qrData),/OUTLET_FORBIDDEN/);
 const ownerProof=async(outlet,order)=>(await q('select public.jwpos_owner_qris_proof($1,$2) as p',[outlet,order])).rows[0].p;
 await assert.rejects(ownerProof(A,static1.id),/OWNER_ONLY/);
 assert.equal((await q("select jwpos_shared.evidence_read($1) as allowed",[qrPath])).rows[0].allowed,false);
 await login(owner);let proof=await ownerProof(A,static1.id);assert.equal(proof.reference,'LOCAL-REF-100');assert.equal(proof.amount,static1.total);assert.equal(proof.storagePath,qrPath);assert.equal(await ownerProof(B,static1.id),null);
 assert.equal((await q("select jwpos_shared.evidence_read($1) as allowed",[qrPath])).rows[0].allowed,true);
 assert.equal((await q("select public.jwpos_expired_photos($1) as paths",[A])).rows[0].paths.includes(qrPath),false);
 await db.exec('reset role');await q("update jwpos_shared.static_qris_payments set evidence_expires_at=now()-interval '1 second' where order_id=$1",[static1.id]);await login(owner);
 assert.equal((await ownerProof(A,static1.id)).storagePath,null);assert.equal((await q("select public.jwpos_expired_photos($1) as paths",[A])).rows[0].paths.includes(qrPath),true);
 assert.equal((await q("select jwpos_shared.evidence_read($1) as allowed",[qrPath])).rows[0].allowed,false);
 await db.exec('reset role; set role anon');await assert.rejects(call(A,'qris_static',qrData));await assert.rejects(ownerProof(A,static1.id));
 // Merchant-card fixture only: synthetic JPEG-like bytes, never a real payment QR.
 await db.exec('reset role');await q("insert into jwpos_shared.static_qris_display(outlet_id,image_jpeg) values($1,decode('ffd8ffe0000000000000000000000000ffd9','hex'))",[A]);
 const qrDisplay=async outlet=>(await q('select public.jwpos_static_qris_display($1) as v',[outlet])).rows[0].v;
 await login(other);const card=await qrDisplay(A);assert.equal(card.outletId,A);assert.equal(card.mimeType,'image/jpeg');assert.equal(Buffer.from(card.base64,'base64').toString('hex'),'ffd8ffe0000000000000000000000000ffd9');await assert.rejects(qrDisplay(B));await assert.rejects(q('select * from jwpos_shared.static_qris_display'));
 await login(owner);assert.equal(await qrDisplay(B),null);assert.equal((await qrDisplay(A)).outletId,A);
 await db.exec('reset role; set role anon');await assert.rejects(qrDisplay(A));
 // Drafts are not orders, do not consume a receipt number, or create turnover.
 await login(owner);const dayNow=(await q("select public.jwpos_owner_today($1) as s",[A])).rows[0].s;
 await login(other);const input={...request,id:randomUUID(),total:60000};const prepared=await call(A,'checkout_prepare',input);assert.equal(prepared.isDraft,true);assert.equal(prepared.number,'Draft pembayaran');assert.equal((await call(A,'checkout_prepare',input)).id,prepared.id);
 const getDraft=await call(A,'get_with_drafts');assert.ok(getDraft.checkoutDrafts.some(x=>x.id===prepared.id));assert.ok(!getDraft.orders.some(x=>x.id===prepared.id));
 await login(owner);const before= (await q("select public.jwpos_owner_today($1) as s",[A])).rows[0].s;assert.equal(before.turnover,dayNow.turnover);assert.equal(before.income,dayNow.income);assert.equal(before.transactions,dayNow.transactions);
 await login(other);await assert.rejects(call(A,'checkout_finalize',{id:prepared.id,rowVersion:prepared.rowVersion,mode:'cash',cashReceived:1}));assert.ok((await call(A,'checkout_drafts')).some(x=>x.id===prepared.id));assert.ok(!(await call(A,'get')).orders.some(x=>x.id===prepared.id));
 const cashDone=await call(A,'checkout_finalize',{id:prepared.id,rowVersion:prepared.rowVersion,mode:'cash',cashReceived:60000});assert.equal(cashDone.payment,'PAID');assert.equal(cashDone.isDraft,undefined);assert.match(cashDone.number,/^JWPUL\/\d{8}\/\d+$/);assert.equal((await call(A,'checkout_finalize',{id:prepared.id,rowVersion:prepared.rowVersion,mode:'cash',cashReceived:60000})).number,cashDone.number);assert.ok(!(await call(A,'checkout_drafts')).some(x=>x.id===prepared.id));
 const delayed=await call(A,'checkout_prepare',{...input,id:randomUUID()});const delayedDone=await call(A,'checkout_finalize',{id:delayed.id,rowVersion:delayed.rowVersion,mode:'deferred'});assert.equal(delayedDone.payment,'UNPAID');assert.equal(delayedDone.paymentDeferred,true);assert.match(delayedDone.number,/^JWPUL\/\d{8}\/\d+$/);assert.notEqual(delayedDone.number,cashDone.number);
 const qrDraft=await call(A,'checkout_prepare',{...input,id:randomUUID()});const rid=randomUUID(),finalQrData={id:qrDraft.id,rowVersion:qrDraft.rowVersion,mode:'qris_static',requestId:rid,amount:60000,reference:'BUKTI-POS-'+rid.toUpperCase(),checked:true};
 await assert.rejects(call(A,'checkout_finalize',finalQrData),/QRIS_PHOTO_REQUIRED/);assert.ok(!(await call(A,'get')).orders.some(x=>x.id===qrDraft.id));assert.ok((await call(A,'checkout_drafts')).some(x=>x.id===qrDraft.id));
 await q("insert into storage.objects(bucket_id,name,owner_id,metadata) values('jwpos-shared-evidence',$1,$2,$3)",[A+'/qris/'+rid+'.jpg',other,JSON.stringify({size:123000,mimetype:'image/jpeg'})]);
 const qrDone=await call(A,'checkout_finalize',finalQrData);assert.equal(qrDone.payment,'PAID');assert.equal(qrDone.method,'qris');assert.equal(qrDone.paymentSource,'qris_static');assert.equal((await call(A,'checkout_finalize',finalQrData)).number,qrDone.number);assert.ok(!(await call(A,'checkout_drafts')).some(x=>x.id===qrDraft.id));
 await login(owner);const after=(await q("select public.jwpos_owner_today($1) as s",[A])).rows[0].s;assert.equal(after.turnover-before.turnover,180000);assert.equal(after.income-before.income,120000);assert.equal(after.transactions-before.transactions,3);assert.ok((await ownerProof(A,qrDone.id)).storagePath);assert.equal((await ownerProof(A,qrDone.id)).reference,'BUKTI-POS-'+rid.toUpperCase());
 await login(other);await assert.rejects(call(B,'checkout_prepare',{...input,id:randomUUID()}));await assert.rejects(call(B,'checkout_drafts'));
 await db.exec('reset role; set role anon');await assert.rejects(call(A,'checkout_prepare',input));await assert.rejects(call(A,'checkout_drafts'));
 // A washes a mixed order, B irons after account switch; actual kg never billed minima.
 await login(owner);await call(A,'member',{email:'staff@test.invalid',role:'pegawai',active:true});
 await q("insert into public.jw2_profiles(owner_id,outlet_id,employee_key,profile) values($1,$2,'pegawai a','{}'),($1,$2,'pegawai b','{}')",[owner,A]);
 await db.exec('reset role');
 await q("insert into jwpos_shared.staff_identities(user_id,username,request_id,created_by,created_outlet,created_role) values($1,'pegawai-a',$4,$3,$6,'pegawai'),($2,'pegawai-b',$5,$3,$6,'pegawai')",[other,staff,owner,randomUUID(),randomUUID(),A]);
 await login(owner);
 const payrollMonth=(await q("select to_char(now() at time zone 'Asia/Jakarta','YYYY-MM')||'-01' as p")).rows[0].p;
 const production=async(outlet=A)=>(await q('select public.jwpos_owner_production($1,$2) as r',[outlet,payrollMonth])).rows[0].r;
 const link=async(outlet,employee,account)=>(await q('select public.jwpos_link_payroll_worker($1,$2,$3) as r',[outlet,employee,account])).rows[0].r;
 const pre=await production();const beforeA=pre.workers.find(w=>w.actorId===other),beforeB=pre.workers.find(w=>w.actorId===staff);
 assert.equal((await link(A,'pegawai a',other)).ok,true);assert.equal((await link(A,'pegawai b',staff)).ok,true);await assert.rejects(link(A,'pegawai b',other),/WORKER_ALREADY_LINKED/);await assert.rejects(link(A,'tidak ada',staff),/PROFILE_NOT_FOUND/);
 const mine=async(outlet=A)=>(await q('select public.jwpos_my_production($1) as r',[outlet])).rows[0].r;
 await login(other);const beforeMineA=await mine();await login(staff);const beforeMineB=await mine();
 await login(other);assert.equal((await call(A,'get_with_drafts')).currentWorker,'pegawai-a');await assert.rejects(production(),/OWNER_ONLY/);await assert.rejects(link(A,'pegawai a',other));await assert.rejects(q('select * from jwpos_shared.production_work'));
 let job=await call(A,'create',{...request,id:randomUUID(),items:[{serviceId:'cks-reg',actual:3},{serviceId:'lipat-reg',actual:6},{serviceId:'setrika-reg',actual:2},{serviceId:'kemeja-reg',actual:2}],total:186000});
 job=await call(A,'order',{...job,status:'IN_PROGRESS',stage:'WASHING',stageHistory:[{stage:'WASHING',worker:'FORGED'}]});assert.equal(job.stageHistory.at(-1).worker,'pegawai-a');
 await login(owner);let progress=await production();assert.equal(progress.workers.find(w=>w.actorId===other).washingKg,beforeA.washingKg);
 await login(staff);assert.equal((await call(A,'get_with_drafts')).currentWorker,'pegawai-b');job=await call(A,'order',{...job,stage:'DRYER'});assert.equal(job.stageHistory.at(-1).worker,'pegawai-b');job=await call(A,'order',{...job,stage:'IRON_QUEUE'});
 const iron=await call(A,'start_ironing',{id:job.id,rowVersion:job.rowVersion,actor:'FORGED'});assert.equal(iron.ironingWorker,'pegawai-b');assert.equal((await call(A,'start_ironing',{id:job.id,rowVersion:job.rowVersion})).rowVersion,iron.rowVersion);
 await login(owner);progress=await production();assert.equal(progress.workers.find(w=>w.actorId===other).washingKg,beforeA.washingKg+9);assert.equal(progress.workers.find(w=>w.actorId===other).washingPieces,beforeA.washingPieces+2);assert.equal(progress.workers.find(w=>w.actorId===staff).ironingKg,beforeB.ironingKg);
 await login(other);job=await call(A,'order',{...iron,stage:'PACKING'});assert.equal(job.stageHistory.at(-1).worker,'pegawai-a');job=await call(A,'order',{...job,stage:'READY',status:'READY'});
 await login(owner);const endWork=await production();const wa=endWork.workers.find(w=>w.actorId===other),wb=endWork.workers.find(w=>w.actorId===staff);assert.equal(wa.washingKg,beforeA.washingKg+9);assert.equal(wa.washingPieces,beforeA.washingPieces+2);assert.equal(wa.ironingKg,beforeA.ironingKg);assert.equal(wb.ironingKg,beforeB.ironingKg+5);assert.equal(wb.washingKg,beforeB.washingKg);assert.equal(wa.employeeKey,'pegawai a');assert.equal(wb.employeeKey,'pegawai b');assert.equal((await production(B)).workers.length,0);
 // Staff sees only their own completed daily/month-to-date physical volume.
 await login(other);const mineA=await mine();assert.equal(mineA.today.washingKg,beforeMineA.today.washingKg+9);assert.equal(mineA.monthToDate.washingPieces,beforeMineA.monthToDate.washingPieces+2);assert.equal(mineA.monthToDate.ironingKg,beforeMineA.monthToDate.ironingKg);await assert.rejects(mine(B),/OUTLET_FORBIDDEN/);
 await login(staff);const mineB=await mine();assert.equal(mineB.today.ironingKg,beforeMineB.today.ironingKg+5);assert.equal(mineB.monthToDate.washingKg,beforeMineB.monthToDate.washingKg);
 await db.exec('reset role');
 // If the current month has an earlier day, move wash to that day: monthly retained, daily zero.
 const wib=(await q("select to_char(now() at time zone 'Asia/Jakarta','DD') as day")).rows[0].day;
 if(Number(wib)>1){await q("update jwpos_shared.production_work set completed_at=completed_at-interval '1 day' where order_id=$1 and kind='wash'",[job.id]);await login(other);const history=await mine();assert.equal(history.today.washingKg,beforeMineA.today.washingKg);assert.equal(history.monthToDate.washingKg,beforeMineA.monthToDate.washingKg+9);}
 // Completion at 23:59 and 00:00 WIB on consecutive days must split exactly.
 await db.exec('reset role');
 await q("update jwpos_shared.production_work set completed_at=case kind when 'wash' then '2020-02-29 16:59:59+00'::timestamptz else '2020-02-29 17:00:00+00'::timestamptz end where order_id=$1",[job.id]);
 const workRange=async(start,end,outlet=A)=>(await q('select public.jwpos_owner_production_range($1,$2,$3) as r',[outlet,start,end])).rows[0].r;
 await login(owner);let r=await workRange('2020-02-29','2020-02-29');assert.equal(r.start,'2020-02-29');assert.equal(r.end,'2020-02-29');assert.equal(r.workers.find(w=>w.actorId===other).washingKg,9);assert.equal(r.workers.find(w=>w.actorId===staff).ironingKg,0);
 r=await workRange('2020-03-01','2020-03-01');assert.equal(r.workers.find(w=>w.actorId===other).washingKg,0);assert.equal(r.workers.find(w=>w.actorId===staff).ironingKg,5);
 r=await workRange('2020-02-29','2020-03-01');assert.equal(r.workers.find(w=>w.actorId===other).washingPieces,2);assert.equal(r.workers.find(w=>w.actorId===staff).ironingKg,5);assert.equal((await workRange('2020-02-29','2020-03-01',B)).workers.length,0);
 await assert.rejects(workRange('2020-03-01','2020-02-29'),/INVALID_PERIOD/);await assert.rejects(workRange('2099-01-01','2099-01-01'),/INVALID_PERIOD/);
 await login(other);assert.equal((await mine()).monthToDate.washingKg,beforeMineA.monthToDate.washingKg);await login(staff);assert.equal((await mine()).monthToDate.ironingKg,beforeMineB.monthToDate.ironingKg);await assert.rejects(workRange('2020-02-29','2020-03-01'),/OWNER_ONLY/);
 await db.exec('reset role; set role anon');await assert.rejects(workRange('2020-02-29','2020-03-01'));await assert.rejects(production());await assert.rejects(mine());

 // Owner-only closing snapshots: synthetic B outlet isolated from all A orders.
 await login(owner);await call(B,'member',{email:'staff@test.invalid',role:'pegawai',active:true});
 const closeday=(await q("select ((now() at time zone 'Asia/Jakarta')::date)::text as d, ((now() at time zone 'Asia/Jakarta')::date-1)::text as yesterday, ((now() at time zone 'Asia/Jakarta')::date+1)::text as tomorrow, now()::text as at, (((now() at time zone 'Asia/Jakarta')::date)::timestamp at time zone 'Asia/Jakarta')::text as day_start")).rows[0];
 const report=async(outlet=B,day=closeday.d)=>(await q('select public.jwpos_owner_closing_report($1,$2) as r',[outlet,day])).rows[0].r;
 await db.exec('reset role');
 const makeClosingOrder=(date,seq,customer,phone,paid,method,status,handedAt=null,deliveryMode='none')=>{
  const id=randomUUID(),createdAt=date===closeday.d?closeday.day_start:date+'T03:00:00Z';
  return {id,outletId:B,number:'TEST-B/'+date+'/'+seq,customer,phone,createdAt,paidAt:paid?(date===closeday.d?closeday.day_start:date+'T04:00:00Z'):null,method,payment:paid?'PAID':'PENDING',status,handedAt,deliveryMode,total:1000,items:[{name:'Kiloan',unit:'kg',actual:1,billable:5,subtotal:1000}]};
 };
 const cashB=makeClosingOrder(closeday.d,1,'Uji pelanggan A','6281000001000',true,'cash','READY');
 const qrisB=makeClosingOrder(closeday.d,2,'Uji pelanggan A','6281000001000',true,'qris','READY',null,'roundtrip');
 const unpaidB=makeClosingOrder(closeday.d,3,'Uji pelanggan B','6281000002000',false,'qris','RECEIVED');
 const cancelledB=makeClosingOrder(closeday.d,4,'Uji batal','6281000099999',false,null,'CANCELLED');
 const priorPickup=makeClosingOrder(closeday.yesterday,1,'Uji pelanggan lama','6281000003000',true,'cash','HANDED_OVER',closeday.day_start,'delivery');
 const oldPickup=makeClosingOrder(closeday.yesterday,2,'Uji diserahkan kemarin','6281000003001',true,'cash','HANDED_OVER',closeday.yesterday+'T04:00:00Z');
 for(const [day,seq,ord] of [[closeday.d,1,cashB],[closeday.d,2,qrisB],[closeday.d,3,unpaidB],[closeday.d,4,cancelledB],[closeday.yesterday,1,priorPickup],[closeday.yesterday,2,oldPickup]])await q('insert into jwpos_shared.orders(id,outlet_id,business_date,seq,snapshot) values($1,$2,$3,$4,$5)',[ord.id,B,day,seq,JSON.stringify(ord)]);
 // Simulate a legacy stored closing without report rows, even if order history exists.
 await q('insert into jwpos_shared.closings(outlet_id,business_date,totals,closed_at,actor) values($1,$2,$3,now(),$4)',[B,closeday.yesterday,JSON.stringify({transactions:2}),owner]);
 await login(owner);assert.equal(await report(B,closeday.yesterday),null);assert.equal(await report(B),null);
 await login(staff);await assert.rejects(report(),/OWNER_ONLY/);await assert.rejects(q('select * from jwpos_shared.closing_reports'));await assert.rejects(q('select jwpos_shared.store_closing_report($1,$2)',[B,closeday.d]));
 const firstCloseB=await call(B,'close',{expectedDay:closeday.d});assert.equal('report' in firstCloseB,false);assert.equal('customerCount' in firstCloseB,false);
 const staffClose=(await call(B,'get')).closings.find(c=>c.day===closeday.d);assert.equal('income' in staffClose.totals,false);assert.equal('report' in staffClose,false);assert.equal('customerCount' in staffClose.totals,false);
 await login(owner);const firstB=await report();assert.equal(firstB.staffLabel,'pegawai-b');assert.equal(firstB.customerCount,2);assert.equal(firstB.orderCount,3);assert.equal(firstB.paidCount,2);assert.equal(firstB.cashCount,1);assert.equal(firstB.qrisCount,1);assert.equal(firstB.otherPaidCount,0);assert.equal(firstB.unpaidCount,1);assert.equal(firstB.unpaid[0].orderId,unpaidB.id);
 assert.equal(firstB.handoverCount,1);assert.equal(firstB.handovers[0].orderId,priorPickup.id);assert.equal(firstB.handovers[0].deliveryMode,'delivery');assert.equal(firstB.handovers[0].paid,true);
 assert.equal(JSON.stringify(firstB).includes('phone'),false);assert.ok(!JSON.stringify(firstB).includes('628100000'));assert.equal('total' in firstB.unpaid[0],false);assert.equal(firstB.revision,1);
 await login(staff);assert.equal((await call(B,'close',{expectedDay:closeday.d})).revision,staffClose.revision);await login(owner);assert.deepEqual(await report(),firstB);
 // New handover of an already-paid order changes only the report, not numeric totals.
 await db.exec('reset role');await q("update jwpos_shared.orders set snapshot=snapshot||jsonb_build_object('status','HANDED_OVER','handedAt',now()) where id=$1",[cashB.id]);
 await login(owner);assert.deepEqual(await report(),firstB); // no automatic rewrite from live changes
 await login(staff);await assert.rejects(call(B,'close',{expectedDay:'2000-01-01'}),/CLOSING_DAY_CHANGED/);
 assert.equal((await call(B,'close',{expectedDay:closeday.d})).revision,staffClose.revision);
 await login(owner);const secondB=await report();assert.equal(secondB.revision,2);assert.equal(secondB.handoverCount,2);assert.equal(secondB.paidCount,firstB.paidCount);
 // Explicit same-day Owner reconciliation captures the changed list even if finances unchanged.
 await db.exec('reset role');await q("update jwpos_shared.orders set snapshot=snapshot||jsonb_build_object('status','HANDED_OVER','handedAt',now()) where id=$1",[qrisB.id]);
 await login(owner);assert.deepEqual(await report(),secondB);
 await adminCall(B,'reclose',{day:closeday.d,reason:'Uji rekonsiliasi harian'});
 const thirdB=await report();assert.equal(thirdB.revision,3);assert.equal(thirdB.staffLabel,'Owner');assert.equal(thirdB.handoverCount,3);assert.ok(thirdB.handovers.some(h=>h.orderId===qrisB.id&&h.deliveryMode==='roundtrip'));
 // Simulate payment after this closing (next WIB day): saved report remains unchanged.
 await db.exec('reset role');await q("update jwpos_shared.orders set snapshot=snapshot||jsonb_build_object('payment','PAID','method','cash','paidAt',$2::timestamptz) where id=$1",[unpaidB.id,closeday.tomorrow+'T01:00:00Z']);
 await login(owner);assert.deepEqual(await report(),thirdB);assert.equal((await report()).unpaid[0].orderId,unpaidB.id);
 await adminCall(B,'reclose',{day:closeday.yesterday,reason:'Uji histori lama'});assert.equal(await report(B,closeday.yesterday),null);
 // The close command and owner snapshot are atomic: deliberately fail a local
 // report write and make sure both the numeric closure and prior report survive.
 await db.exec('reset role');const oldClosing=(await q('select totals,revision from jwpos_shared.closings where outlet_id=$1 and business_date=$2',[B,closeday.d])).rows[0];
 const moreOrder=makeClosingOrder(closeday.d,5,'Uji rollback','6281000004000',false,null,'RECEIVED');
 await q('insert into jwpos_shared.orders(id,outlet_id,business_date,seq,snapshot) values($1,$2,$3,5,$4)',[moreOrder.id,B,closeday.d,JSON.stringify(moreOrder)]);
 await db.exec("create function public.test_closing_report_failure() returns trigger language plpgsql as $$begin raise exception 'TEST_SNAPSHOT_FAILURE';end$$; create trigger test_report_failure before insert or update on jwpos_shared.closing_reports for each row execute function public.test_closing_report_failure()");
 await login(staff);await assert.rejects(call(B,'close',{expectedDay:closeday.d}),/TEST_SNAPSHOT_FAILURE/);
 await db.exec('reset role');assert.deepEqual((await q('select totals,revision from jwpos_shared.closings where outlet_id=$1 and business_date=$2',[B,closeday.d])).rows[0],oldClosing);
 await db.exec('drop trigger test_report_failure on jwpos_shared.closing_reports; drop function public.test_closing_report_failure()');
 await login(owner);assert.deepEqual(await report(),thirdB);

 assert.notEqual((await report(A,closeday.d))?.outletId,B);
 await assert.rejects(report(B,'2099-01-01'),/INVALID_DATE/);
 await login(other);await assert.rejects(report(B),/OWNER_ONLY/);await assert.rejects(report(A),/OWNER_ONLY/);await assert.rejects(call(B,'close'));
 await login(admin);await assert.rejects(report(A),/OWNER_ONLY/);
 await db.exec('reset role; set role anon');await assert.rejects(report(B));

 // v19 explicit shift sessions, confirmed payments only, frozen Nota details.
 await db.exec('reset role');await db.exec(fs.readFileSync('supabase/integration/jwpos_owner_shift_report_v19.sql','utf8'));
 const startShift=async(outlet=A)=>(await q('select public.jwpos_shift_start($1) as r',[outlet])).rows[0].r;
 const closeShift=async(id,day=closeday.d,outlet=A)=>(await q('select public.jwpos_shift_close($1,$2,$3) as r',[outlet,id,day])).rows[0].r;
 const shiftReports=async(outlet=A,day=closeday.d)=>(await q('select public.jwpos_owner_shift_reports($1,$2) as r',[outlet,day])).rows[0].r;
 await login(owner);assert.deepEqual(await shiftReports(),[]);assert.deepEqual(await shiftReports(B,closeday.yesterday),[]);
 await login(other);const sa=await startShift();assert.deepEqual(await startShift(),sa);assert.equal(sa.day,closeday.d);await assert.rejects(startShift(B));
 const guard={expectedShiftId:sa.shiftId,expectedDay:sa.day};
 await assert.rejects(call(A,'checkout_prepare',{...request,total:60000,id:randomUUID(),...guard,expectedDay:closeday.yesterday}),/CLOSING_DAY_CHANGED/);
 await assert.rejects(call(A,'checkout_prepare',{...request,total:60000,id:randomUUID(),...guard,expectedShiftId:randomUUID()}),/SHIFT_FORBIDDEN/);
 const newDraft=await call(A,'checkout_prepare',{...request,total:60000,id:randomUUID(),...guard});
 const defer=await call(A,'checkout_finalize',{id:newDraft.id,rowVersion:newDraft.rowVersion,mode:'deferred',...guard});
 // Payment of an earlier order, not an order created within this shift.
 const latePaid=await call(A,'order',{...delayedDone,payment:'PAID',method:'cash',cashReceived:60000,...guard});assert.equal(latePaid.payment,'PAID');
 // QRIS finalized from a real draft; confirm retry must not double count.
 const newQr=await call(A,'checkout_prepare',{...request,total:60000,id:randomUUID(),...guard});
 const newRid=randomUUID(),newQData={id:newQr.id,rowVersion:newQr.rowVersion,mode:'qris_static',requestId:newRid,amount:60000,reference:'SHIFT-'+newRid.toUpperCase(),checked:true,...guard};
 await assert.rejects(call(A,'checkout_finalize',newQData),/QRIS_PHOTO_REQUIRED/);
 await q("insert into storage.objects(bucket_id,name,owner_id,metadata) values('jwpos-shared-evidence',$1,$2,$3)",[A+'/qris/'+newRid+'.jpg',other,JSON.stringify({size:120000,mimetype:'image/jpeg'})]);
 let paidQr=await call(A,'checkout_finalize',newQData);await call(A,'checkout_finalize',newQData);
 for(const stage of ['WASHING','DRYER','IRON_QUEUE','PACKING','READY'])paidQr=await call(A,'order',{...paidQr,status:stage==='READY'?'READY':'IN_PROGRESS',stage,...guard});
 paidQr=await call(A,'order',{...paidQr,status:'HANDED_OVER',...guard});
 await assert.rejects(shiftReports(),/OWNER_ONLY/);await assert.rejects(q('select * from jwpos_shared.shift_events'));
 await login(staff);const sb=await startShift();assert.notEqual(sa.shiftId,sb.shiftId);await assert.rejects(closeShift(sa.shiftId),/SHIFT_FORBIDDEN/);
 await login(other);const doneA=await closeShift(sa.shiftId);assert.ok(doneA.closedAt);assert.deepEqual(await closeShift(sa.shiftId),doneA);assert.equal('report' in doneA,false);
 await assert.rejects(call(A,'checkout_prepare',{...request,total:60000,id:randomUUID(),...guard}),/SHIFT_FORBIDDEN/);
 await login(owner);const frozen=(await shiftReports()).find(x=>x.shiftId===sa.shiftId);
 assert.equal(frozen.report.orderCount,2);assert.equal(frozen.report.totalPayment,120000);assert.equal(frozen.report.cash,60000);assert.equal(frozen.report.qris,60000);
 assert.deepEqual(frozen.report.newPaid,{cash:0,qris:1,other:0});assert.equal(frozen.report.payments.length,2);assert.equal(frozen.report.payments.find(o=>o.id===latePaid.id).createdInShift,false);assert.equal(frozen.report.payments.find(o=>o.id===paidQr.id).createdInShift,true);assert.equal(frozen.report.unpaid.length,1);assert.equal(frozen.report.unpaid[0].id,defer.id);assert.equal(frozen.report.unpaid[0].payment,'UNPAID');assert.equal(frozen.report.handovers[0].id,paidQr.id);
 assert.equal(frozen.report.handovers[0].paymentSource,'qris_static');assert.equal(frozen.report.handovers[0].paymentTiming,'upfront');assert.ok(frozen.report.handovers[0].items.length);assert.ok(!JSON.stringify(frozen).includes('phone'));assert.ok(!JSON.stringify(frozen).includes('storagePath'));assert.ok((await ownerProof(A,paidQr.id)).storagePath);assert.equal(await ownerProof(B,paidQr.id),null);
 await login(staff);await assert.rejects(ownerProof(A,paidQr.id),/OWNER_ONLY/);await call(A,'order',{...defer,payment:'PAID',method:'cash',cashReceived:60000,expectedShiftId:sb.shiftId,expectedDay:sb.day});
 await closeShift(sb.shiftId);await login(owner);const shifts=await shiftReports();assert.deepEqual(shifts.find(x=>x.shiftId===sa.shiftId),frozen);assert.equal(shifts.find(x=>x.shiftId===sb.shiftId).report.totalPayment,60000);assert.equal(shifts.find(x=>x.shiftId===sb.shiftId).report.orderCount,0);
 // Final review fixture: six new orders, three QRIS + one Cash paid,
 // two unpaid; three previous orders handed over, just one paid now.
 await login(staff);
 const olderShift=await startShift(),olderGuard={expectedShiftId:olderShift.shiftId,expectedDay:olderShift.day};
 const makeShiftOrder=async(mode,g)=>{
  const draft=await call(A,'checkout_prepare',{...request,total:60000,id:randomUUID(),...g});
  if(mode==='qris_static'){
   const rid=randomUUID();
   await q("insert into storage.objects(bucket_id,name,owner_id,metadata) values('jwpos-shared-evidence',$1,$2,$3)",[A+'/qris/'+rid+'.jpg',staff,JSON.stringify({size:120000,mimetype:'image/jpeg'})]);
   return call(A,'checkout_finalize',{id:draft.id,rowVersion:draft.rowVersion,mode,requestId:rid,amount:60000,reference:'SHIFT-'+rid.toUpperCase(),checked:true,...g});
  }
  return call(A,'checkout_finalize',{id:draft.id,rowVersion:draft.rowVersion,mode,...(mode==='cash'?{cashReceived:60000}:{}),...g});
 };
 const readyOrder=async(o,g)=>{
  for(const stage of ['WASHING','DRYER','IRON_QUEUE','PACKING','READY'])o=await call(A,'order',{...o,status:stage==='READY'?'READY':'IN_PROGRESS',stage,...g});
  return o;
 };
 const previousQr=await readyOrder(await makeShiftOrder('qris_static',olderGuard),olderGuard);
 const previousCash=await readyOrder(await makeShiftOrder('cash',olderGuard),olderGuard);
 let duePickup=await readyOrder(await makeShiftOrder('deferred',olderGuard),olderGuard);
 await closeShift(olderShift.shiftId);
 const finalShift=await startShift(),finalGuard={expectedShiftId:finalShift.shiftId,expectedDay:finalShift.day};
 const threeQr=[];for(let i=0;i<3;i++)threeQr.push(await makeShiftOrder('qris_static',finalGuard));
 const justCash=await makeShiftOrder('cash',finalGuard);
 const twoUnpaid=[await makeShiftOrder('deferred',finalGuard),await makeShiftOrder('deferred',finalGuard)];
 // Unpaid handover is rejected before recording any money or handover.
 await assert.rejects(call(A,'order',{...duePickup,status:'HANDED_OVER',...finalGuard}),/INVALID_TRANSITION/);
 const pickupRid=randomUUID(),pickupProof={id:duePickup.id,rowVersion:duePickup.rowVersion,requestId:pickupRid,amount:60000,reference:'SHIFT-'+pickupRid.toUpperCase(),checked:true,...finalGuard};
 await assert.rejects(call(A,'qris_static',pickupProof),/QRIS_PHOTO_REQUIRED/);
 await q("insert into storage.objects(bucket_id,name,owner_id,metadata) values('jwpos-shared-evidence',$1,$2,$3)",[A+'/qris/'+pickupRid+'.jpg',staff,JSON.stringify({size:120000,mimetype:'image/jpeg'})]);
 duePickup=await call(A,'qris_static',pickupProof);
 await call(A,'qris_static',pickupProof); // retry: never a second payment
 for(const o of [previousQr,previousCash,duePickup])await call(A,'order',{...o,status:'HANDED_OVER',...finalGuard});
 await closeShift(finalShift.shiftId);
 await login(owner);const finalReport=(await shiftReports()).find(s=>s.shiftId===finalShift.shiftId).report;
 assert.equal(finalReport.orderCount,6);assert.deepEqual(finalReport.newPaid,{qris:3,cash:1,other:0});
 assert.deepEqual(new Set(finalReport.unpaid.map(o=>o.id)),new Set(twoUnpaid.map(o=>o.id)));
 assert.equal(finalReport.totalPayment,300000);assert.equal(finalReport.qris,240000);assert.equal(finalReport.cash,60000);
 assert.equal(finalReport.payments.length,5);assert.equal(finalReport.payments.filter(o=>o.method==='qris').length,4);
 assert.equal(finalReport.payments.find(o=>o.id===justCash.id).method,'cash');
 assert.equal(finalReport.payments.filter(o=>!o.createdInShift).reduce((sum,o)=>sum+o.total,0),60000);
 assert.deepEqual(new Set(finalReport.handovers.map(o=>o.id)),new Set([previousQr.id,previousCash.id,duePickup.id]));
 assert.equal(finalReport.handovers.find(o=>o.id===previousQr.id).paymentTiming,'upfront');
 assert.equal(finalReport.handovers.find(o=>o.id===duePickup.id).paymentTiming,'pickup');
 assert.equal(finalReport.handovers.find(o=>o.id===previousCash.id).method,'cash');
 assert.equal(finalReport.payments.some(o=>o.id===previousQr.id||o.id===previousCash.id),false);
 assert.ok((await ownerProof(A,previousQr.id)).storagePath);assert.ok((await ownerProof(A,duePickup.id)).storagePath);assert.equal(await ownerProof(A,previousCash.id),null);
 // Settling a previously unpaid note on another shift cannot rewrite the frozen report.
 await login(staff);const follow=await startShift();await call(A,'order',{...twoUnpaid[0],payment:'PAID',method:'cash',cashReceived:60000,expectedShiftId:follow.shiftId,expectedDay:follow.day});await closeShift(follow.shiftId);
 await login(owner);assert.deepEqual((await shiftReports()).find(s=>s.shiftId===finalShift.shiftId).report,finalReport);
 await login(other);const nextShift=await startShift();assert.notEqual(nextShift.shiftId,sa.shiftId);assert.deepEqual(await startShift(),nextShift);
 // Simulated night rollover: keep prior-day unresolved, new session current day.
 await db.exec('reset role');await q("update jwpos_shared.shifts set business_date=$2,started_at=started_at-interval '1 day' where id=$1",[nextShift.shiftId,closeday.yesterday]);
 await login(other);const newDayShift=await startShift();assert.notEqual(newDayShift.shiftId,nextShift.shiftId);await assert.rejects(closeShift(nextShift.shiftId,closeday.yesterday),/CLOSING_DAY_CHANGED/);
 await login(owner);const oldShift=(await shiftReports(A,closeday.yesterday))[0];assert.equal(oldShift.closedAt,null);assert.equal(oldShift.report,null);
 // v20 internal owner laundry: synthetic contacts, exact server-side allowlist.
 await db.exec('reset role');await db.exec(fs.readFileSync('supabase/integration/jwpos_owner_internal_v20.sql','utf8'));
 const ownerPhone='6281000000001',secondOwnerPhone='6281000000002';
 await q("insert into jwpos_shared.owner_internal_contacts(owner_id,normalized_phone,customer_name) values($1,$2,'Owner Uji A'),($1,$3,'Owner Uji B')",[owner,ownerPhone,secondOwnerPhone]);
 const todayBefore=(await q('select jwpos_shared.totals($1,$2) as t',[A,closeday.d])).rows[0].t;
 await login(owner);const periodBefore=await periodRpc(A,closeday.d,closeday.d),annualBefore=await readReport();
 await login(other);
 await assert.rejects(q('select * from jwpos_shared.owner_internal_contacts'));
 const intShift=await startShift(),intGuard={expectedShiftId:intShift.shiftId,expectedDay:intShift.day};
 const intInput={...request,phone:ownerPhone,customer:'Nama salah',total:60000,id:randomUUID(),...intGuard};
 await assert.rejects(call(A,'create',intInput),/OWNER_INTERNAL_REQUIRES_UPDATED_POS/);
 const intDraft=await call(A,'checkout_prepare',intInput);
 assert.equal(intDraft.ownerInternal,true);assert.equal(intDraft.customer,'Owner Uji A');assert.equal(intDraft.payment,'UNPAID');assert.equal(intDraft.method,null);assert.equal(intDraft.isDraft,true);assert.equal(intDraft.paidAt,undefined);
 assert.equal((await call(A,'get_with_drafts')).checkoutDrafts.find(x=>x.id===intDraft.id).ownerInternal,true);
 const intFinal={id:intDraft.id,rowVersion:intDraft.rowVersion,...intGuard};
 await assert.rejects(call(A,'checkout_finalize',{...intFinal,mode:'cash',cashReceived:60000}),/OWNER_INTERNAL_ONLY/);
 await assert.rejects(call(A,'checkout_finalize',{...intFinal,mode:'deferred'}),/OWNER_INTERNAL_ONLY/);
 await assert.rejects(call(A,'checkout_finalize',{...intFinal,mode:'qris_static'}),/OWNER_INTERNAL_ONLY/);
 const ordinary=await call(A,'checkout_prepare',{...intInput,id:randomUUID(),phone:'6281999999999',customer:'Owner Uji A',ownerInternal:true,method:'owner_internal'});
 assert.equal(ordinary.ownerInternal,false);
 await assert.rejects(call(A,'checkout_finalize',{id:ordinary.id,rowVersion:ordinary.rowVersion,mode:'owner_internal',...intGuard}),/OWNER_INTERNAL_FORBIDDEN/);
 await assert.rejects(call(B,'checkout_prepare',{...intInput,id:randomUUID()}),/OUTLET_FORBIDDEN/);
 let internal=await call(A,'checkout_finalize',{...intFinal,mode:'owner_internal'});
 assert.equal(internal.method,'owner_internal');assert.equal(internal.ownerInternal,true);assert.equal(internal.payment,'PAID');assert.equal(internal.total,60000);assert.ok(internal.paidAt);
 assert.equal(internal.cashReceived,undefined);assert.equal(internal.paymentSource,undefined);assert.equal(internal.evidence,undefined);
 assert.deepEqual(await call(A,'checkout_finalize',{...intFinal,mode:'owner_internal'}),internal);
 await assert.rejects(call(A,'checkout_finalize',{...intFinal,mode:'cash',cashReceived:60000}),/OWNER_INTERNAL_ONLY/);
 const secondDraft=await call(A,'checkout_prepare',{...intInput,id:randomUUID(),phone:secondOwnerPhone});
 const internal2=await call(A,'checkout_finalize',{id:secondDraft.id,rowVersion:secondDraft.rowVersion,mode:'owner_internal',...intGuard});
 assert.equal(internal2.customer,'Owner Uji B');
 internal=await call(A,'order',{...internal,status:'IN_PROGRESS',stage:'WASHING',...intGuard});
 internal=await call(A,'order',{...internal,status:'IN_PROGRESS',stage:'DRYER',...intGuard});
 internal=await call(A,'order',{...internal,status:'IN_PROGRESS',stage:'IRON_QUEUE',...intGuard});
 internal=await call(A,'start_ironing',{id:internal.id,rowVersion:internal.rowVersion,...intGuard});
 for(const stage of ['PACKING','READY'])internal=await call(A,'order',{...internal,status:stage==='READY'?'READY':'IN_PROGRESS',stage,...intGuard});
 internal=await call(A,'order',{...internal,status:'HANDED_OVER',...intGuard});
 assert.equal(internal.status,'HANDED_OVER');assert.equal(internal.method,'owner_internal');
 await closeShift(intShift.shiftId);
 await login(owner);const intPeriod=await periodRpc(A,closeday.d,closeday.d),intAnnual=await readReport(),intToday=(await q('select public.jwpos_owner_today($1) as t',[A])).rows[0].t;
 assert.equal(intToday.transactions,todayBefore.transactions+2);assert.equal(intToday.kg,todayBefore.kg+6);assert.equal(intToday.income,todayBefore.income);assert.equal(intToday.turnover,todayBefore.turnover);assert.equal(intToday.cash,todayBefore.cash);assert.equal(intToday.qris,todayBefore.qris);
 assert.equal(intPeriod.financial.received,periodBefore.financial.received);assert.equal(intPeriod.financial.turnover,periodBefore.financial.turnover);assert.equal(intPeriod.financial.outstanding,periodBefore.financial.outstanding);assert.equal(intPeriod.financial.ownerInternalCount,2);assert.equal(intPeriod.financial.ownerInternalValue,120000);
 assert.equal(intPeriod.financeTransactionCount,periodBefore.financeTransactionCount);assert.equal(intPeriod.counts.orders,periodBefore.counts.orders+2);
 assert.equal(intPeriod.transactions.find(x=>x.id===internal.id).method,'owner_internal');assert.ok(!intPeriod.financeTransactions.some(x=>x.id===internal.id||x.id===internal2.id));
 const currentAnnual=intAnnual.monthly.find(m=>m.month===closeday.d.slice(0,7)),previousAnnual=annualBefore.monthly.find(m=>m.month===closeday.d.slice(0,7));
 assert.equal(currentAnnual.received,previousAnnual.received);assert.equal(currentAnnual.turnover,previousAnnual.turnover);assert.equal(currentAnnual.ownerInternalCount,2);assert.equal(currentAnnual.ownerInternalValue,120000);
 assert.ok(!intAnnual.customers.some(x=>x.name==='Owner Uji A'||x.name==='Owner Uji B'));assert.equal(await ownerProof(A,internal.id),null);
 const intClosed=(await shiftReports()).find(x=>x.shiftId===intShift.shiftId).report;
 assert.equal(intClosed.orderCount,2);assert.equal(intClosed.totalPayment,0);assert.equal(intClosed.cash,0);assert.equal(intClosed.qris,0);assert.equal(intClosed.other,0);
 assert.deepEqual(intClosed.newPaid,{cash:0,qris:0,other:0,ownerInternal:2});assert.deepEqual(intClosed.payments,[]);assert.equal(intClosed.internalOrders.length,2);assert.equal(intClosed.handovers.find(x=>x.id===internal.id).method,'owner_internal');
 const intDaily=(await q('select public.jwpos_owner_closing_report($1,$2) as r',[A,closeday.d])).rows[0].r;
 assert.equal(intDaily.ownerInternalCount,2);assert.equal(intDaily.paidCount,intDaily.cashCount+intDaily.qrisCount+intDaily.otherPaidCount+intDaily.ownerInternalCount);
 await db.exec('reset role');assert.equal((await q("select count(*)::int n from jwpos_shared.production_work where order_id=$1 and completed_at is not null",[internal.id])).rows[0].n,2);
 // Ownership and privacy: deny direct configuration from authenticated roles; no receipt reclassification.
 await login(owner);await assert.rejects(q("insert into jwpos_shared.owner_internal_contacts(owner_id,normalized_phone,customer_name) values($1,'6281000000003','Forbidden')",[owner]));
 await assert.rejects(adminCall(A,'correct_customer',{id:internal2.id,rowVersion:internal2.rowVersion,customer:'Lain',phone:'6281999999999',reason:'Correct customer'}),/OWNER_INTERNAL_IMMUTABLE/);
 // Customer directory import is separate from sales, no public access.
 await db.exec('reset role');
 await q("insert into jwpos_shared.customer_directory(outlet_id,display_name,phone_normalized,phone_text) values($1,'Pulomas-Dewi Uji','6281999999901','+6281999999901'),($1,'Pulomas-Doni Uji','6281999999901','+6281999999901'),($1,'Pulomas-Review Uji',null,'+6202111111'),($2,'Kalimulya-Dewi Uji','6281999999902','+6281999999902'),($1,'Pulomas-Owner Uji A',$3,'+'||$3)",[A,B,ownerPhone]);
 const directory=async(outlet,query)=>(await q('select public.jwpos_customer_search($1,$2) as r',[outlet,query])).rows[0].r;
 await login(other);assert.equal((await directory(A,'Dewi')).length,1);assert.equal((await directory(A,'081999999901')).length,2);assert.equal((await directory(A,'+62081999999901')).length,2);
 assert.equal((await directory(A,'Review')).length,0);assert.equal((await directory(A,'06')).length,0);
 await assert.rejects(directory(B,'Dewi'),/OUTLET_FORBIDDEN/);await assert.rejects(q('select * from jwpos_shared.customer_directory'));
 await db.exec('reset role;set role anon');await assert.rejects(directory(A,'Dewi'));
 await login(owner);assert.equal((await directory(B,'Dewi')).length,1);assert.equal((await directory(A,'Owner Uji A'))[0].ownerInternal,undefined);
 await db.exec('reset role');await db.exec(fs.readFileSync('supabase/integration/jwpos_customer_directory_live_v21.sql','utf8'));await db.exec(fs.readFileSync('supabase/integration/jwpos_customer_parent_live_v22.sql','utf8'));
 await login(other);assert.equal((await directory(A,'Owner Uji A'))[0].ownerInternal,true);
 const dirShift=await startShift(),dirGuard={expectedShiftId:dirShift.shiftId,expectedDay:dirShift.day};
 const dirReq={...request,id:randomUUID(),customer:'Pelanggan Baru Uji',phone:'6281999999903',total:60000,...dirGuard};
 const dirDraft=await call(A,'checkout_prepare',dirReq);assert.deepEqual(await directory(A,'Pelanggan Baru Uji'),[]);
 await call(A,'checkout_finalize',{id:dirDraft.id,rowVersion:dirDraft.rowVersion,mode:'deferred',...dirGuard});
 assert.equal((await directory(A,'Pelanggan Baru Uji'))[0].name,'Pulomas-Pelanggan Baru Uji');
 await call(A,'checkout_finalize',{id:dirDraft.id,rowVersion:dirDraft.rowVersion,mode:'deferred',...dirGuard});
 assert.equal((await directory(A,'6281999999903')).length,1);
 // Historical monthly customer aggregates do not create orders or add revenue.
 await db.exec('reset role');
 await q("insert into jwpos_shared.historical_customer_months(outlet_id,month,source_file,source_sha256,row_count,transaction_count,nominal_total) values($1,'2021-03-01','empty.xlsx',repeat('a',64),0,0,0),($1,'2021-04-01','april.xlsx',repeat('b',64),2,3,100000),($1,'2021-05-01','may.xlsx',repeat('c',64),1,2,50000),($2,'2021-04-01','other.xlsx',repeat('d',64),1,1,2000)",[A,B]);
 await q("insert into jwpos_shared.historical_customer_monthly(outlet_id,month,source_rank,customer_name,total_transactions,total_nominal) values($1,'2021-04-01',1,'Uji A',2,60000),($1,'2021-04-01',2,'Uji A',1,40000),($1,'2021-05-01',1,'Pulomas-Uji A',2,50000),($2,'2021-04-01',1,'Uji B',1,2000)",[A,B]);
 const historical=async(outlet,start='2021-01-01',end='2021-12-01')=>(await q('select public.jwpos_owner_historical_customer_summary($1,$2,$3) as r',[outlet,start,end])).rows[0].r;
 await login(owner);const history=await historical(A);
 assert.equal(history.reportedMonths,3);assert.equal(history.rowCount,3);assert.equal(history.transactionCount,5);assert.equal(history.nominalTotal,150000);assert.equal(history.distinctReportedNames,1);assert.equal(history.repeatReportedNames,1);assert.equal(history.topNames[0].ambiguousSameMonth,true);assert.equal(history.topNames[0].activeMonths,2);assert.equal(history.months.find(m=>m.month==='2021-03').rows,0);assert.equal(history.months.some(m=>m.month==='2021-01'),false);assert.equal(history.months.find(m=>m.month==='2021-04').recordedTurnover,null);
 assert.equal((await historical(B)).nominalTotal,2000);assert.deepEqual((await historical(A,'2020-01-01','2020-12-01')).months,[]);
 await assert.rejects(historical(A,'2021-01-02','2021-12-01'),/INVALID_PERIOD/);await assert.rejects(q('select * from jwpos_shared.historical_customer_monthly'));
 await login(other);await assert.rejects(historical(A),/OWNER_ONLY/);await db.exec('reset role;set role anon');await assert.rejects(historical(A));
 // Parent ID is phone; aliases remain distinct child records. History name
 // match is a candidate, not verified or automatically added to spend.
 await db.exec('reset role');
 assert.equal((await q("select count(*)::int n from jwpos_shared.customer_phone_parent where owner_id=$1 and phone_id='6281999999901'",[owner])).rows[0].n,1);
 assert.equal((await q("select count(*)::int n from jwpos_shared.customer_directory where owner_id=$1 and outlet_id=$2 and phone_normalized='6281999999901'",[owner,A])).rows[0].n,2);
 assert.equal((await q("select phone_id from jwpos_shared.customer_order_child where order_id=$1",[dirDraft.id])).rows[0].phone_id,'6281999999903');
 await q("insert into jwpos_shared.historical_customer_months(outlet_id,month,source_file,source_sha256,row_count,transaction_count,nominal_total) values($1,'2022-01-01','synthetic.xlsx',repeat('e',64),4,4,4000)",[A]);
 await q("insert into jwpos_shared.historical_customer_monthly(outlet_id,month,source_rank,customer_name,total_transactions,total_nominal) values($1,'2022-01-01',1,'Dewi Uji',1,1000),($1,'2022-01-01',2,'Doni Uji',1,1000),($1,'2022-01-01',3,'Doni Uji',1,1000),($1,'2022-01-01',4,'Nama tidak cocok',1,1000)",[A]);
 const status=(await q("select source_rank,link_status,linked_phone,candidate_phone from jwpos_shared.customer_history_phone_link where outlet_id=$1 and month='2022-01-01' order by source_rank",[A])).rows;
 assert.deepEqual(status.map(r=>r.link_status),['candidate','ambiguous','ambiguous','unmatched']);assert.equal(status[0].candidate_phone,'6281999999901');assert.ok(status.every(r=>r.linked_phone===null));
 const profile=async(outlet,phone)=>(await q('select public.jwpos_owner_customer_profile($1,$2) as r',[outlet,phone])).rows[0].r;
 const confirmHistory=async(outlet,rank,phone)=>(await q("select public.jwpos_owner_confirm_history_phone($1,'2022-01-01',$2,$3) as r",[outlet,rank,phone])).rows[0].r;
 await login(other);await assert.rejects(profile(A,'6281999999901'),/OWNER_ONLY/);await assert.rejects(confirmHistory(A,1,'6281999999901'),/OWNER_ONLY/);
 await login(owner);let prof=await profile(A,'081999999901');assert.equal(prof.phoneId,'6281999999901');assert.equal(prof.names.length,2);assert.equal(prof.historicalCandidates.length,1);assert.equal(prof.historicalVerified.length,0);assert.equal(prof.liveReceived,0);
 assert.equal(await profile(B,'6281999999901'),null);
 await assert.rejects(confirmHistory(A,1,'6281999999902'),/CUSTOMER_PHONE_NOT_REGISTERED/);
 assert.equal((await confirmHistory(A,1,'6281999999901')).ok,true);
 prof=await profile(A,'6281999999901');assert.equal(prof.historicalVerified.length,1);assert.equal(prof.historicalCandidates.length,0);
 const newProf=await profile(A,'6281999999903');assert.equal(newProf.liveOrders,1);assert.equal(newProf.liveOrderDetails[0].id,dirDraft.id);assert.equal(newProf.liveReceived,0);
 await db.exec('reset role');await q('select jwpos_shared.refresh_customer_history_links($1)',[A]);await login(owner);assert.equal((await profile(A,'6281999999901')).historicalVerified.length,1);
 await db.exec('reset role; set role anon');await assert.rejects(startShift());await assert.rejects(shiftReports());
 await db.exec('reset role; set role anon');await assert.rejects(call(null,'outlets'));
 }finally{await db.close();}
});
