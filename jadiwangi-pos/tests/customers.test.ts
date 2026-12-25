import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyBook,outlets,services,priceItem,nextOrder,registeredCustomers,findRegisteredCustomers} from '../src/domain.ts';
const at='2026-12-25T10:00:00Z',outlet=outlets[0],item=priceItem(services.find(x=>x.id==='cks-reg')!,5);
function order(name:string,phone:string,id:string,when=at,other=outlet){return nextOrder(emptyBook,other,name,phone,false,[item],'',id,when)}
test('registered name lookup normalizes, deduplicates by phone and keeps same-name customers distinct',()=>{
 const a=order('Dewi','081234560001','a'),a2={...a,id:'a2',phone:'081234560001',createdAt:'2026-12-25T11:00:00Z'},b=order('Dewi','081234560002','b'),c=order('Dewi','081234560003','c',at,outlets[1]),d={...order('Dewi','081234560004','d'),status:'CANCELLED' as const};
 const all=[a,b,c,d,a2];assert.equal(registeredCustomers(all,outlet.id).length,2);const result=findRegisteredCustomers(all,outlet.id,'  dEWi ');assert.equal(result.length,2);assert.equal(result[0].phone,'6281234560001');assert.equal(result[1].phone,'6281234560002');assert.equal(findRegisteredCustomers(all,outlet.id,'d').length,0);assert.equal(findRegisteredCustomers(all,outlet.id,'Dewi lain').length,0);
});
