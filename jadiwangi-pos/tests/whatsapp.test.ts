import test from 'node:test';import assert from 'node:assert/strict';
import {emptyBook,outlets,nextOrder,priceItem,services,deferPayment, type Order, type MessageSettings} from '../src/domain.ts';
import {prepareWhatsApp,openWhatsApp,recordWhatsAppOpened} from '../src/whatsapp.ts';
const outlet=outlets[0],at='2026-12-25T03:00:00.000Z';
const draft=nextOrder(emptyBook,outlet,'Uji & Tes','081000000000',true,[priceItem(services[0],5)],'','sample',at);
const order=deferPayment(draft);
const settings:MessageSettings={ownerPhone:'081000000001',reviewUrl:'https://maps.app.goo.gl/example',promoEnabled:true,promoText:'Diskon 5% untuk laundry berikutnya.'};
test('WhatsApp opens exact customer and prefilled text on native; not a direct send',async()=>{
 const opened:string[]=[];
 const result=await openWhatsApp(order,outlet,'receipt','android',async u=>{opened.push(u)});
 assert.equal(opened.length,1);assert.ok(opened[0].startsWith('whatsapp://send?'));
 const url=new URL(opened[0]);assert.equal(url.searchParams.get('phone'),'6281000000000');
 assert.equal(url.searchParams.get('text'),result.text);assert.ok(result.text.includes('Uji & Tes'));assert.ok(result.text.includes('JWPUL/20261225/001'));
 const logged=recordWhatsAppOpened(order,'receipt',at);assert.equal(logged.notices[0].state,'opened');assert.equal(logged.payment,'UNPAID');
});
test('web click-to-chat URL, native failures and consent/state guard',async()=>{
 const opened:string[]=[];
 await openWhatsApp(order,outlet,'receipt','web',async u=>{opened.push(u)});
 assert.ok(opened[0].startsWith('https://wa.me/6281000000000?text='));
 await assert.rejects(openWhatsApp(order,outlet,'receipt','android',async()=>{throw Error('No app')}));
 assert.throws(()=>prepareWhatsApp({...order,consent:false},outlet,'receipt'));
 assert.throws(()=>prepareWhatsApp({...order,phone:''},outlet,'receipt'));
 assert.throws(()=>prepareWhatsApp(order,outlets[1],'receipt'));
 assert.throws(()=>prepareWhatsApp(draft,outlet,'receipt'));
 assert.throws(()=>prepareWhatsApp(order,outlet,'ready'));
 assert.throws(()=>prepareWhatsApp(order,outlet,'completion'));
 const ready:Order={...order,status:'READY',deliveryMode:'roundtrip'};
 const msg=prepareWhatsApp(ready,outlet,'ready').text;
 assert.ok(msg.includes('siap diantar'));assert.ok(msg.includes('BELUM LUNAS'));
});
test('completion and follow-up: owner feedback, honest review and separate marketing opt-in',()=>{
 const done:Order={...order,status:'HANDED_OVER',payment:'PAID',handedAt:at,method:'cash'};
 assert.ok(prepareWhatsApp(done,outlet,'completion').text.includes('Tunai • LUNAS'));
 const no=prepareWhatsApp(done,outlet,'followup',settings).text;
 assert.ok(no.includes('http'));assert.ok(no.includes('Owner Jadiwangi Laundry'));assert.ok(!no.includes('Diskon 5%'));
 const yes=prepareWhatsApp({...done,marketingConsent:true},outlet,'followup',settings).text;
 assert.ok(yes.includes('Diskon 5%'));assert.ok(yes.includes('pengalaman jujur'));
 assert.ok(!prepareWhatsApp({...done,marketingConsent:true},outlet,'followup',{...settings,promoEnabled:false}).text.includes('Diskon 5%'));
});
