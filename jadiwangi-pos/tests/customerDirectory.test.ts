import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBook,outlets,nextOrder,services,priceItem,registeredCustomers,customerNaturalKey,formatCustomerContactName,customerMessagePermissions,customerFacingName,receiptText,readyText,followupText,completionReceiptText,type Order} from '../src/domain.ts';
import {canCreateCustomer,customerLookupKey,customerLookupQuery,createCustomerLookupGate,exactCustomerPhone,filterDirectoryCustomers,mergeDirectoryCustomers,validateDirectoryResults,type DirectoryCustomer} from '../src/customerDirectory.ts';
const outlet=outlets[0],at='2026-12-26T04:00:00Z';
const phone='6281234560001',phone2='6281234560002';
const order=(name:string,number:string,id:string,changes:Partial<Order>={})=>({...nextOrder(emptyBook,outlet,name,number,true,[priceItem(services[0],5)],'',id,at),...changes});
const rows:DirectoryCustomer[]=[{id:'one',name:'Pulomas-Contoh A',phone,ownerInternal:false},{id:'two',name:'Pulomas-Contoh B',phone},{id:'three',name:'Pulomas-Contoh A',phone:phone2}];
test('name search after two characters; valid phone only exact normalized; partial phone is never name lookup',()=>{
 assert.equal(customerLookupQuery('A','',false),undefined);
 assert.deepEqual(customerLookupQuery('  CoNToH ','',false),{kind:'name',value:'contoh'});
 assert.equal(customerLookupQuery('08123','',false),undefined);
 assert.equal(customerLookupQuery('Contoh','08123',false),undefined);
 assert.equal(customerLookupQuery('Contoh','',true),undefined);
 assert.equal(exactCustomerPhone('08123abc4560001'),'');
 assert.deepEqual(customerLookupQuery('081234560001','',false),{kind:'phone',value:phone});
 assert.deepEqual(customerLookupQuery('Contoh','+62 812-3456-0001',true),{kind:'phone',value:phone});
 assert.deepEqual(customerLookupQuery('Contoh','+62081234560001',true),{kind:'phone',value:phone});
 assert.equal(customerLookupKey(outlet.id,{kind:'phone',value:phone}),outlet.id+'|phone|'+phone);
});
test('Pulomas prefix is canonical exactly once; no accidental renaming other outlet',()=>{
 assert.equal(formatCustomerContactName('Pulomas','Contoh A'),'Pulomas-Contoh A');
 assert.equal(formatCustomerContactName('Pulomas','pulomas - Contoh A'),'Pulomas-Contoh A');
 assert.equal(formatCustomerContactName('Pulomas','Pulomas-Contoh A'),'Pulomas-Contoh A');
 assert.equal(formatCustomerContactName('Pulomas','Pulomas-'),'');
 assert.equal(formatCustomerContactName('Kalimulya','Contoh A'),'Contoh A');
});
test('merge by normalized name+phone; shared-phone different names and same-name different phones remain distinct',()=>{
 const history=registeredCustomers([order('Contoh A',phone,'a',{ownerInternal:true}),order('Pulomas-Contoh B',phone,'b'),order('Contoh A',phone2,'c'),order('Contoh C',phone,'d'),order('Contoh A',phone,'dupe',{createdAt:'2026-12-25T03:00:00Z'}),order('Other',phone,'other',{outletId:outlets[1].id})],outlet.id,outlet.name);
 assert.equal(history.length,4);
 const merged=mergeDirectoryCustomers(history,rows,outlet.name);
 assert.equal(merged.length,4);assert.equal(new Set(merged.map(x=>customerNaturalKey(x.name,x.phone))).size,4);
 const exact=filterDirectoryCustomers(merged,{kind:'phone',value:phone});
 assert.deepEqual(exact.map(x=>x.name).sort(),['Pulomas-Contoh A','Pulomas-Contoh B','Pulomas-Contoh C']);
 assert.equal(exact.find(x=>x.name==='Pulomas-Contoh A')?.ownerInternal,false); // explicit false from directory wins
 assert.equal(exact.find(x=>x.name==='Pulomas-Contoh B')?.ownerInternal,true); // recent verified order phone flag fallback
 assert.equal(exact.find(x=>x.name==='Pulomas-Contoh A')?.directoryId,'one');
 assert.equal(filterDirectoryCustomers(merged,{kind:'name',value:'contoh a'}).length,2);
 assert.equal(merged.find(x=>x.phone===phone2)?.ownerInternal,undefined);
 assert.deepEqual(customerMessagePermissions([],outlet.id,phone),{consent:true,marketingConsent:false});
});
test('server search contract fails visibly on invalid payload, unknown phone waits for successful exact check',()=>{
 assert.deepEqual(validateDirectoryResults(rows),rows);
 assert.throws(()=>validateDirectoryResults(rows,{kind:'phone',value:phone}),/tidak valid/);
 assert.deepEqual(validateDirectoryResults(rows.slice(0,2),{kind:'phone',value:phone}),rows.slice(0,2));
 for(const invalid of [null,{},[{...rows[0],phone:'081234560001'}],[{...rows[0],ownerInternal:'true'}],Array.from({length:26},()=>rows[0])])assert.throws(()=>validateDirectoryResults(invalid),/tidak valid/);
 assert.equal(canCreateCustomer(true,phone,[],false),false);
 assert.equal(canCreateCustomer(true,phone,[],true),true);
 const known=mergeDirectoryCustomers([],rows,outlet.name);
 assert.equal(canCreateCustomer(true,phone,known,true),false);
 assert.equal(canCreateCustomer(false,phone,known,false),false);
 assert.equal(canCreateCustomer(false,'6289999999999',[],false),true);
});
test('stale/out-of-order results and unmount are discarded',async()=>{
 const gate=createCustomerLookupGate(),first=gate.begin();
 let finish!:()=>void;let written='';
 const late=new Promise<void>(r=>{finish=r}).then(()=>{if(gate.current(first))written='old'});
 const second=gate.begin();if(gate.current(second))written='new';
 finish();await late;assert.equal(written,'new');assert.equal(gate.current(first),false);
 gate.cancel();assert.equal(gate.current(second),false);
 assert.equal(gate.current(gate.begin()),true);
});

test('Pulomas prefix is retained in stored order but stripped from customer-facing receipt and WhatsApp messages only',()=>{
 const base=order('Pulomas-Contoh A',phone,'message');
 const ready:Order={...base,status:'READY',method:'cash',payment:'PAID',paidAt:at};
 const handed:Order={...ready,status:'HANDED_OVER',handedAt:at};
 assert.equal(base.customer,'Pulomas-Contoh A');
 assert.match(receiptText(base,outlet),/Pelanggan: Contoh A/);
 assert.match(readyText(ready,outlet),/Halo Kak Contoh A/);
 assert.match(completionReceiptText(handed,outlet),/Pelanggan: Contoh A/);
 assert.match(followupText(handed,outlet),/Kak Contoh A!/);
 assert.equal(customerFacingName('Kalimulya','Pulomas-Contoh A'),'Pulomas-Contoh A');
 for(const msg of [receiptText(base,outlet),readyText(ready,outlet),completionReceiptText(handed,outlet),followupText(handed,outlet)])assert.doesNotMatch(msg,/Pulomas-Contoh A/);
 assert.equal(handed.customer,'Pulomas-Contoh A');
});
