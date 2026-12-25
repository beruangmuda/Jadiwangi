import test from 'node:test';
import assert from 'node:assert/strict';
import {services,servicesForOutlet,outlets,priceItem,addCatalogItem,dettolFor,softenerFor,isExpressOrder,nextOrder,emptyBook} from '../src/domain.ts';
import {pulomasCatalog} from '../src/pulomasCatalog.ts';
test('official Pulomas catalog only: 66 services, 4 addons; no Super XL express',()=>{
 assert.equal(pulomasCatalog.length,70);assert.equal(services.length,66);
 assert.equal(new Set(pulomasCatalog.map(x=>x.code)).size,70);
 assert.equal(servicesForOutlet(outlets[1].id).length,0);
 assert.equal(servicesForOutlet(outlets[2].id).length,0);
 assert.equal(services.some(s=>s.id==='bed-super-xl-exp'),false);
 for(const id of ['cks-reg','cks-exp','lipat-reg','lipat-exp','setrika-reg','setrika-exp'])assert.equal(services.find(s=>s.id===id)!.min,5);
});
test('meter decimal, pieces integer, express and minimum billable weight',()=>{
 const find=(id:string)=>services.find(s=>s.id===id)!;
 assert.equal(priceItem(find('karpet-tipis'),2.5).subtotal,55000);
 assert.throws(()=>priceItem(find('bed-single-reg'),1.5));
 assert.equal(priceItem(find('cks-exp'),3).subtotal,90000);
 assert.equal(priceItem(find('lipat-exp'),5).subtotal,65000);
 assert.equal(priceItem(find('setrika-exp'),5).subtotal,55000);
 assert.equal(priceItem(find('cks-reg'),3,true).subtotal,57500);
 assert.equal(priceItem(find('bed-single-reg'),2,true).subtotal,84000);
 const items=addCatalogItem([priceItem(find('cks-reg'),2)],find('cks-reg'),2);
 assert.equal(items.length,1);assert.equal(items[0].actual,4);assert.equal(items[0].subtotal,52500);
 assert.equal(isExpressOrder(nextOrder(emptyBook,outlets[0],'Test','',false,[priceItem(find('bed-queen-exp'),1)],'','id','2026-12-25T04:00:00Z')),true);
});

test('Dettol applies to premium services except carpet and curtains',()=>{
 for(const service of services){const addon=dettolFor(service);if(service.group==='Karpet & Gorden'){assert.equal(addon,undefined);assert.throws(()=>priceItem(service,2,true));}else{assert.equal(addon?.price,service.unit==='kg'?1000:2000);if(service.unit==='pcs')assert.equal(priceItem(service,2,true).subtotal,2*(service.price+2000));}}
});

test('Softener follows min 5 kg, and both add-ons aggregate without altering production weight',()=>{
 const cks=services.find(x=>x.id==='cks-reg')!;
 const item=priceItem(cks,3,true,true);assert.equal(item.actual,3);assert.equal(item.billable,5);assert.equal(item.subtotal,62500);
 assert.equal(priceItem(cks,6,false,true).subtotal,69000);
 assert.equal(priceItem(cks,3,false,true).subtotal,57500);
 for(const s of services){if(s.group==='Karpet & Gorden'){assert.equal(softenerFor(s),undefined);assert.throws(()=>priceItem(s,1,false,true));}else assert.equal(softenerFor(s)?.price,1000);}
});
test('Premium grouped checklist supports multiple items in the same order',()=>{
 const q=services.find(x=>x.id==='bed-queen-reg')!, k=services.find(x=>x.id==='kemeja-reg')!;
 const items=[priceItem(q,1,true,true),priceItem(k,2)];
 const o=nextOrder(emptyBook,outlets[0],'Test','081234567890',true,items,'','two','2026-12-25T04:00:00Z');
 assert.equal(o.items.length,2);assert.equal(o.total,97000);
 assert.equal(new Set(services.filter(x=>x.group==='Kiloan').map(x=>x.item)).size,3);
 assert.equal(new Set(services.filter(x=>x.group!=='Kiloan').map(x=>x.group+'|'+x.item)).size,39);
});
