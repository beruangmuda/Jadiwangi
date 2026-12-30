import test from 'node:test';
import assert from 'node:assert/strict';
import {canCancelOrder,groupCatalog,orderPaymentLabel,type CatalogTariff} from '../src/posOwnerSettings.ts';
const row=(code:string,category:string,item_name:string,unit:string,speed='regular',kind='service'):CatalogTariff=>({code,category,item_name,unit,speed,kind,unit_price:1000});
const catalog=[row('kemeja-exp','Satuan · Atasan','Kemeja','pcs','express'),row('cks-exp','Kiloan','Cuci Kering Setrika','kg','express'),row('kemeja-reg','Satuan · Atasan','Kemeja','pcs'),row('cks-reg','Kiloan','Cuci Kering Setrika','kg'),row('bed-xl','Bed Cover','Super XL (200)','pcs'),row('gorden','Karpet & Gorden','Gorden','m','standard'),row('softener-kg','Kiloan','Softener','kg','addon','addon'),row('softener-premium','Premium Care','Softener','pcs','addon','addon')];
const codes=(query:string)=>groupCatalog(catalog,query).flatMap(s=>s.groups.flatMap(g=>g.tariffs.map(t=>t.code)));
test('all tariffs preserved, Kiloan then Satuan, category and variants sorted; add-ons separate per unit',()=>{
 const g=groupCatalog(catalog,'');
 assert.deepEqual(g.map(s=>s.key),['kiloan','satuan']);
 assert.deepEqual(g[0].groups.map(g=>g.label),['Layanan Kiloan','Tambahan']);
 assert.deepEqual(g[0].groups[0].tariffs.map(t=>t.code),['cks-reg','cks-exp']);
 assert.deepEqual(g[1].groups.map(g=>g.label),['Bed Cover','Atasan','Karpet & Gorden','Tambahan']);
 assert.deepEqual(g[1].groups[1].tariffs.map(t=>t.code),['kemeja-reg','kemeja-exp']);
 assert.deepEqual(codes('').sort(),catalog.map(c=>c.code).sort());
});
test('search across category, name, speed, unit and code without modifying source',()=>{
 assert.deepEqual(codes('  KEMEJA  Express '),['kemeja-exp']);
 assert.deepEqual(codes('bed cover'),['bed-xl']);
 assert.deepEqual(codes('premium care softener'),['softener-premium']);
 assert.deepEqual(codes('kg softener'),['softener-kg']);
 assert.deepEqual(codes('reguler kiloan'),['cks-reg']);
 assert.deepEqual(codes('gorden'),['gorden']);
 assert.deepEqual(codes('nonexistent'),[]);
 assert.equal(catalog[0].code,'kemeja-exp');
});
test('cancel only authorized active unpaid, confirmed version; never paid or internal or closed',()=>{
 const base={status:'RECEIVED',payment:'UNPAID',rowVersion:1};
 for(const status of ['RECEIVED','IN_PROGRESS','READY'])for(const payment of ['UNPAID','EXPIRED','FAILED'])assert.equal(canCancelOrder({...base,status,payment},'owner'),true);
 assert.equal(canCancelOrder(base,'super_admin'),true);
 for(const payment of ['PAID','PENDING','',undefined])assert.equal(canCancelOrder({...base,payment},'owner'),false);
 for(const status of ['CANCELLED','HANDED_OVER','DRAFT',undefined])assert.equal(canCancelOrder({...base,status},'owner'),false);
 for(const rowVersion of [0,undefined,1.2])assert.equal(canCancelOrder({...base,rowVersion},'owner'),false);
 assert.equal(canCancelOrder({...base,ownerInternal:true},'owner'),false);
 assert.equal(canCancelOrder({...base,method:'owner_internal'},'owner'),false);
 assert.equal(canCancelOrder(base,'pegawai'),false);
 assert.equal(orderPaymentLabel(base),'Belum Lunas');
 assert.equal(orderPaymentLabel({...base,status:'CANCELLED'}),'Dibatalkan');
 assert.equal(orderPaymentLabel({...base,payment:'PAID'}),'Lunas');
});

import {catalogCreatePayload,serviceCategories,type CatalogCreateDraft} from '../src/posOwnerSettings.ts';
import {parseLocalizedNumber} from '../src/numberInput.ts';
test('new catalog service keeps fixed category/unit and supports optional express',()=>{
 const draft:CatalogCreateDraft={requestId:'11223344-5566-4788-99aa-bbccddeeff00',category:'Satuan · Atasan',name:'  Blazer  ',price:'33.000',expressPrice:'55.000',days:'3',process:'setrika'};
 const result=catalogCreatePayload(draft,parseLocalizedNumber);
 assert.deepEqual([result.category,result.name,result.price,result.expressPrice,result.days,result.process],['Satuan · Atasan','Blazer',33000,55000,2,'cks']);
 assert.equal(catalogCreatePayload({...draft,category:'Kiloan',process:'setrika'},parseLocalizedNumber).process,'setrika');
 assert.throws(()=>catalogCreatePayload({...draft,category:'Karpet & Gorden'},parseLocalizedNumber));
 assert.equal(catalogCreatePayload({...draft,category:'Karpet & Gorden',expressPrice:'',days:'3'},parseLocalizedNumber).days,3);
 for(const price of ['', '0','-1','1,5','1.000.000.001']) assert.throws(()=>catalogCreatePayload({...draft,price},parseLocalizedNumber));
 assert.throws(()=>catalogCreatePayload({...draft,category:'Unknown'},parseLocalizedNumber));
 assert.equal(serviceCategories.find(c=>c.category==='Kiloan')!.unit,'kg');
});

import {canVoidWrongPayment} from '../src/posOwnerSettings.ts';
test('paid cancellation is deliberate, owner-only, and excludes gateway, internal, closed and production orders',()=>{
 const o={status:'RECEIVED',payment:'PAID',rowVersion:2,method:'qris',paymentSource:'qris_static'};
 assert.equal(canVoidWrongPayment(o,'owner'),true);
 assert.equal(canVoidWrongPayment({...o,method:'cash',paymentSource:undefined},'owner'),true);
 for(const role of ['pegawai','super_admin'])assert.equal(canVoidWrongPayment(o,role),false);
 for(const status of ['IN_PROGRESS','READY','CANCELLED','HANDED_OVER'])assert.equal(canVoidWrongPayment({...o,status},'owner'),false);
 for(const bad of [{paymentSource:'midtrans'},{method:'owner_internal'},{ownerInternal:true},{rowVersion:0},{isDraft:true},{payment:'UNPAID'}])assert.equal(canVoidWrongPayment({...o,...bad},'owner'),false);
});
