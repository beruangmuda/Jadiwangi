import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBook,outlets,services,priceItem,nextOrder,registeredCustomers,findRegisteredCustomers,customerMessagePermissions} from '../src/domain.ts';
const at='2026-12-25T10:00:00Z',outlet=outlets[0],item=priceItem(services.find(x=>x.id==='cks-reg')!,5);
function order(name:string,phone:string,id:string,when=at,other=outlet){return nextOrder(emptyBook,other,name,phone,false,[item],'',id,when)}
test('registered name lookup normalizes, deduplicates by phone and keeps same-name customers distinct',()=>{
 const a=order('Dewi','081234560001','a'),a2={...a,id:'a2',phone:'081234560001',createdAt:'2026-12-25T11:00:00Z'},b=order('Dewi','081234560002','b'),c=order('Dewi','081234560003','c',at,outlets[1]),d={...order('Dewi','081234560004','d'),status:'CANCELLED' as const};
 const all=[a,b,c,d,a2];assert.equal(registeredCustomers(all,outlet.id).length,2);const result=findRegisteredCustomers(all,outlet.id,'  dEWi ');assert.equal(result.length,2);assert.equal(result[0].phone,'6281234560001');assert.equal(result[1].phone,'6281234560002');assert.equal(findRegisteredCustomers(all,outlet.id,'d').length,0);assert.equal(findRegisteredCustomers(all,outlet.id,'Dewi lain').length,0);
});

test('cashier transaction handoff never fabricates marketing consent and preserves latest explicit matching opt-in or revocation',()=>{
 const phone='081234560001',existing={...order('Dewi',phone,'a'),consent:true,marketingConsent:true};
 assert.deepEqual(customerMessagePermissions([],outlet.id,phone),{consent:true,marketingConsent:false});
 assert.deepEqual(customerMessagePermissions([existing],outlet.id,phone),{consent:true,marketingConsent:true});
 assert.deepEqual(customerMessagePermissions([existing],outlets[1].id,phone),{consent:true,marketingConsent:false});
 assert.deepEqual(customerMessagePermissions([existing],outlet.id,'081234560002'),{consent:true,marketingConsent:false});
 const revoked={...existing,id:'b',consent:false,marketingConsent:false,status:'CANCELLED' as const,createdAt:'2026-12-25T11:00:00Z'};
 assert.deepEqual(customerMessagePermissions([existing,revoked],outlet.id,phone),{consent:false,marketingConsent:false});
});

test('registered owner follows server-backed internal order, not matching customer name',()=>{
 const official={...order('Owner Uji','081234560001','a'),ownerInternal:true,payment:'PAID' as const,method:'owner_internal' as const};
 const unrelated=order('Owner Uji','081234560002','b');
 const entries=registeredCustomers([official,unrelated],outlet.id);
 assert.equal(entries.find(x=>x.phone==='6281234560001')?.ownerInternal,true);
 assert.equal(entries.find(x=>x.phone==='6281234560002')?.ownerInternal,undefined);
});
