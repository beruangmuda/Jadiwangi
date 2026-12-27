import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBook,outlets,nextOrder,priceItem,services,registeredCustomers,loyaltyFlag,isLoyalCustomer,LOYAL_CUSTOMER_SPEND,type Order} from '../src/domain.ts';
import {mergeDirectoryCustomers,validateDirectoryResults} from '../src/customerDirectory.ts';
const at='2026-12-27T04:00:00Z',outlet=outlets[0],phone='6281234560001',otherPhone='6281234560002';
const note=(id:string,phoneNumber=phone,patch:Partial<Order>={})=>({...nextOrder(emptyBook,outlet,'Contoh Pelanggan',phoneNumber,true,[priceItem(services[0],5)],'',id,at),...patch});
test('server crown flag is sufficient for staff; strict threshold, internal owner and contradictory data never get crown',()=>{
 assert.equal(loyaltyFlag({loyal:true,ownerInternal:false}),true);
 assert.equal(loyaltyFlag({loyal:true,lifetimePaid:LOYAL_CUSTOMER_SPEND}),false);
 assert.equal(loyaltyFlag({loyal:true,lifetimePaid:LOYAL_CUSTOMER_SPEND+1}),true);
 assert.equal(loyaltyFlag({loyal:false,lifetimePaid:LOYAL_CUSTOMER_SPEND+1}),false);
 assert.equal(loyaltyFlag({loyal:true,ownerInternal:true}),false);
 assert.equal(loyaltyFlag({loyal:true,method:'owner_internal'}),false);
 assert.equal(loyaltyFlag({loyal:true,lifetimePaid:-1}),false);
 assert.equal(loyaltyFlag({}),undefined);
});
test('queue trusts exact server phone metadata over local history and never matches a same-name different number',()=>{
 const paid=note('prior',phone,{payment:'PAID',method:'qris',paidAt:at,total:LOYAL_CUSTOMER_SPEND+1});
 const book={...emptyBook,orders:[paid]};
 assert.equal(isLoyalCustomer(book,phone),true); // older API fallback only
 assert.equal(isLoyalCustomer(book,phone,note('new',phone,{loyal:false})),false);
 assert.equal(isLoyalCustomer(emptyBook,phone,note('draft',phone,{isDraft:true,loyal:true})),true);
 assert.equal(isLoyalCustomer(emptyBook,otherPhone,note('wrong-number',phone,{loyal:true})),false);
 assert.equal(isLoyalCustomer(book,phone,note('owner',phone,{ownerInternal:true,loyal:true})),false);
 assert.equal(isLoyalCustomer({ ...emptyBook,orders:[note('only-internal',phone,{ownerInternal:true,payment:'PAID',method:'owner_internal',paidAt:at,total:99999999})]},phone),false);
});
test('directory preserves server boolean without exposing amount and applies only to matching phone aliases',()=>{
 const history=registeredCustomers([note('same',phone,{customer:'Contoh Pelanggan',loyal:false}),note('alias',phone,{customer:'Contoh Alias'}),note('different',otherPhone,{customer:'Contoh Pelanggan'})],outlet.id,outlet.name);
 const server=validateDirectoryResults([{id:'directory1',name:'Pulomas-Contoh Pelanggan',phone,ownerInternal:false,loyal:true}]);
 assert.equal(server[0].lifetimePaid,undefined);
 const merged=mergeDirectoryCustomers(history,server,outlet.name);
 assert.equal(merged.filter(x=>x.phone===phone).length,2);assert.ok(merged.filter(x=>x.phone===phone).every(x=>loyaltyFlag(x)===true));
 assert.equal(merged.find(x=>x.phone===otherPhone)?.loyal,undefined);
 const stale=mergeDirectoryCustomers([{name:'Pulomas-Contoh Pelanggan',phone,lastOrderAt:at,loyal:false,lifetimePaid:100}],server,outlet.name);
 assert.equal(loyaltyFlag(stale[0]),true);assert.equal(stale[0].lifetimePaid,undefined);
 const owner=mergeDirectoryCustomers(history,validateDirectoryResults([{id:'directory2',name:'Pulomas-Contoh Pelanggan',phone,ownerInternal:true,loyal:true}]),outlet.name);
 assert.equal(loyaltyFlag(owner.find(x=>x.directoryId==='directory2')!),false);
 assert.throws(()=>validateDirectoryResults([{id:'x',name:'Contoh',phone,loyal:'true'}]),/tidak valid/);
 assert.throws(()=>validateDirectoryResults([{id:'x',name:'Contoh',phone,lifetimePaid:-1}]),/tidak valid/);
});
