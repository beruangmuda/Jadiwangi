import test from 'node:test';import assert from 'node:assert/strict';
import {emptyBook,outlets,nextOrder,priceItem,services,deferPayment, type Order, type MessageSettings} from '../src/domain.ts';
import {prepareWhatsApp,openWhatsApp,recordWhatsAppOpened,showReadyNotification,canFinishReadyOrder,notifyReadyFromDevice,completeOrderFromDevice} from '../src/whatsapp.ts';
const outlet=outlets[0],at='2026-12-25T03:00:00.000Z';
const draft=nextOrder(emptyBook,outlet,'Uji & Tes','081000000000',true,[priceItem(services[0],5)],'','sample',at);
const order=deferPayment(draft);
const settings:MessageSettings={ownerPhone:'081000000001',reviewUrl:'https://maps.app.goo.gl/example',promoEnabled:true,promoText:'Diskon 5% untuk laundry berikutnya.'};
test('WhatsApp opens exact customer and prefilled text on native; not a direct send',async()=>{
 const opened:string[]=[];
 const result=await openWhatsApp(order,outlet,'receipt','android',async u=>{opened.push(u)});
 assert.equal(opened.length,1);assert.ok(opened[0].startsWith('whatsapp://send?'));
 const url=new URL(opened[0]);assert.equal(url.searchParams.get('phone'),'6281000000000');
 assert.equal(url.searchParams.get('text'),result.text);assert.ok(result.text.startsWith('============\n*E-NOTA Order*\n============\n\n'));assert.ok(result.text.includes('Uji & Tes'));assert.ok(result.text.includes('JWPUL/20261225/001'));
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
 assert.ok(msg.startsWith('====================\n*E-NOTA Order Siap Antar*\n====================\n\n'));assert.ok(msg.endsWith('Jadiwangi Laundry Team'));assert.ok(msg.includes('*Sudah Selesai dan Siap Diantar*'));assert.ok(msg.includes('BELUM LUNAS'));
});
test('completion and follow-up: owner feedback, honest review and separate marketing opt-in',()=>{
 const done:Order={...order,status:'HANDED_OVER',payment:'PAID',handedAt:at,method:'cash'};
 assert.ok(prepareWhatsApp(done,outlet,'completion').text.includes('Tunai • *LUNAS*'));
 const no=prepareWhatsApp(done,outlet,'followup',settings).text;
 assert.ok(no.includes('http'));assert.ok(no.includes('Owner Jadiwangi Laundry'));assert.ok(!no.includes('Diskon 5%'));
 const yes=prepareWhatsApp({...done,marketingConsent:true},outlet,'followup',settings).text;
 assert.ok(yes.includes('Diskon 5%'));assert.ok(yes.includes('pengalaman jujur'));
 assert.ok(!prepareWhatsApp({...done,marketingConsent:true},outlet,'followup',{...settings,promoEnabled:false}).text.includes('Diskon 5%'));
});

test('one combined completion message, bold paid state, consent-gated promo, ready remains unpaid',async()=>{
 const ready:Order={...order,status:'READY',payment:'UNPAID'};
 const pickup=prepareWhatsApp(ready,outlet,'ready').text;
 assert.ok(pickup.startsWith('=====================\n*E-NOTA Order Siap Ambil*\n=====================\n\n'));assert.match(pickup,/\*Sudah Selesai dan Siap Diambil\*/);assert.ok(pickup.includes('Untuk pengambilan, harap menunjukkan e-nota pada WhatsApp ini kepada pegawai kami.'));assert.ok(pickup.includes('BELUM LUNAS'));assert.ok(pickup.endsWith('Jadiwangi Laundry Team'));
 assert.ok(prepareWhatsApp(ready,outlet,'receipt').text.includes('Untuk pengambilan, harap menunjukkan e-nota pada WhatsApp ini kepada pegawai kami.'));
 for(const deliveryMode of ['pickup','delivery','roundtrip'] as const){
  const message=prepareWhatsApp({...ready,deliveryMode},outlet,'ready').text;
  assert.ok(message.startsWith('====================\n*E-NOTA Order Siap Antar*\n====================\n\n'));assert.match(message,/\*Sudah Selesai dan Siap Diantar\*/);
  assert.ok(!message.includes('*LUNAS*'));assert.ok(!message.includes('Untuk pengambilan'));
 }
 const paid:Order={...ready,payment:'PAID',method:'cash'};
 const projected:Order={...paid,status:'HANDED_OVER',handedAt:at};
 const links:string[]=[];
 const msg=await openWhatsApp({...projected,marketingConsent:true},outlet,'completion','android',async u=>{links.push(u)},settings);
 assert.equal(links.length,1);assert.ok(msg.text.startsWith('==================\n*E-NOTA Order Selesai*\n==================\n\n'));assert.ok(msg.text.endsWith('Jadiwangi Laundry Team'));assert.equal(msg.text.match(/Jadiwangi Laundry Team/g)?.length,1);assert.ok(msg.text.includes('*LUNAS*'));assert.ok(msg.text.includes('*NOTA PENYELESAIAN'));assert.ok(msg.text.includes('Terima kasih sudah laundry'));assert.ok(msg.text.includes('Diskon 5%'));
 assert.ok(!prepareWhatsApp(projected,outlet,'completion',settings).text.includes('Diskon 5%'));
 assert.equal(ready.status,'READY');assert.equal(paid.status,'READY');
 await assert.rejects(openWhatsApp(projected,outlet,'completion','android',async()=>{throw Error('No app')},settings));
 assert.equal(paid.status,'READY');
});

test('ready notification is hidden during handover or final payment and after completion',()=>{
 const ready:Order={...order,status:'READY'};
 for(const payment of ['PAID','UNPAID'] as const){
  const current={...ready,payment};
  assert.equal(showReadyNotification(current,false),true);assert.equal(showReadyNotification(current,true),false);
  for(const deliveryMode of ['pickup','delivery','roundtrip'] as const){
   assert.equal(showReadyNotification({...current,deliveryMode},false),true);
   assert.equal(showReadyNotification({...current,deliveryMode},true),false);
  }
 }
 assert.equal(showReadyNotification({...ready,status:'HANDED_OVER',payment:'PAID'},false),false);
 assert.equal(showReadyNotification(order,false),false);
});

test('Selesai Order opens a single completion WA and persists closure immediately after handoff, without another confirmation',async()=>{
 const ready:Order=recordWhatsAppOpened({...order,status:'READY',payment:'PAID',method:'qris'},'ready',at);
 const opened=new Map<string,string>(),sequence:string[]=[];
 const closed=await completeOrderFromDevice(ready,outlet,'android',async url=>{
  sequence.push('wa');assert.match(new URL(url).searchParams.get('text')!,/NOTA PENYELESAIAN/);
 },async saved=>{sequence.push('save');assert.equal(saved.status,'HANDED_OVER');assert.equal(saved.payment,'PAID');assert.equal(saved.notices.find(n=>n.event==='completion')?.state,'opened');assert.equal(opened.get(ready.id),at);},opened,at);
 assert.deepEqual(sequence,['wa','save']);assert.equal(closed.status,'HANDED_OVER');assert.equal(opened.size,0);
});
test('failed WA handoff never closes; unpaid must pay first; failed save retry never opens WA twice',async()=>{
 const ready:Order=recordWhatsAppOpened({...order,status:'READY',payment:'PAID',method:'cash'},'ready',at);
 const opened=new Map<string,string>(),sequence:string[]=[];
 const save=async (_:Order)=>{sequence.push('save')};
 await assert.rejects(completeOrderFromDevice({...ready,payment:'UNPAID'},outlet,'android',async()=>{sequence.push('wa')},save,opened,at));
 assert.deepEqual(sequence,[]);
 await assert.rejects(completeOrderFromDevice(ready,outlet,'android',async()=>{throw Error('No app')},save,opened,at));
 assert.deepEqual(sequence,[]);assert.equal(opened.size,0);
 await assert.rejects(completeOrderFromDevice(ready,outlet,'android',async()=>{sequence.push('wa')},async()=>{sequence.push('fail');throw Error('Offline')},opened,at));
 assert.deepEqual(sequence,['wa','fail']);assert.equal(opened.get(ready.id),at);
 await completeOrderFromDevice(ready,outlet,'android',async()=>{sequence.push('duplicate')},save,opened,'2026-12-25T03:05:00Z');
 assert.deepEqual(sequence,['wa','fail','save']);assert.equal(opened.size,0);
});
test('order with no permission or phone can close without claiming a WA message',async()=>{
 const ready:Order={...order,status:'READY',payment:'PAID',method:'cash',consent:false};
 const closed=await completeOrderFromDevice(ready,outlet,'android',async()=>{throw Error('Unexpected WA')},async saved=>{assert.equal(saved.status,'HANDED_OVER');assert.ok(!saved.notices.some(n=>n.event==='completion'&&n.state==='opened'))},new Map(),at);
 assert.equal(closed.status,'HANDED_OVER');
});

test('Selesaikan Order is gated by persisted WA ready handoff, including deferred payment',async()=>{
 for(const deliveryMode of ['none','pickup','delivery','roundtrip'] as const){
  for(const payment of ['PAID','UNPAID'] as const){
   const ready:Order={...order,status:'READY',deliveryMode,payment};
   assert.equal(canFinishReadyOrder(ready),false);assert.equal(showReadyNotification(ready,false),true);
   const preview:Order={...ready,notices:[{event:'ready',state:'preview',at}]};
   assert.equal(canFinishReadyOrder(preview),false);
   const links:string[]=[];const opened=new Map<string,string>();
   let persisted:Order|undefined;
   const notified=await notifyReadyFromDevice(ready,outlet,'android',async url=>{links.push(url)},async saved=>{persisted=saved;assert.equal(canFinishReadyOrder(ready),false)},opened,at);
   assert.equal(persisted,notified);assert.equal(notified.payment,payment);assert.equal(notified.status,'READY');
   assert.equal(canFinishReadyOrder(notified),true);assert.equal(showReadyNotification(notified,false),false);
   assert.equal(links.length,1);assert.equal(opened.size,0);
   assert.equal(showReadyNotification({...notified,status:'HANDED_OVER'},false),false);assert.equal(canFinishReadyOrder({...notified,status:'HANDED_OVER'}),false);
  }
 }
});
test('no direct completion before notice; WA failure or failed sync never reveals the end button; retry does not duplicate WA',async()=>{
 const ready:Order={...order,status:'READY',payment:'PAID',method:'cash'},opened=new Map<string,string>(),sequence:string[]=[];
 const save=async(_:Order)=>{sequence.push('save')};
 await assert.rejects(completeOrderFromDevice(ready,outlet,'android',async()=>{sequence.push('wa')},save,new Map(),at),/pemberitahuan/);
 assert.deepEqual(sequence,[]);
 await assert.rejects(notifyReadyFromDevice(ready,outlet,'android',async()=>{throw Error('No WA')},save,opened,at));
 assert.equal(opened.size,0);assert.equal(canFinishReadyOrder(ready),false);
 await assert.rejects(notifyReadyFromDevice(ready,outlet,'android',async()=>{sequence.push('wa')},async()=>{sequence.push('fail');throw Error('Offline')},opened,at));
 assert.equal(canFinishReadyOrder(ready),false);assert.deepEqual(sequence,['wa','fail']);assert.equal(opened.get(ready.id),at);
 const saved=await notifyReadyFromDevice(ready,outlet,'android',async()=>{sequence.push('duplicate')},save,opened,at);
 assert.deepEqual(sequence,['wa','fail','save']);assert.equal(canFinishReadyOrder(saved),true);assert.equal(opened.size,0);
 await notifyReadyFromDevice(saved,outlet,'android',async()=>{sequence.push('duplicate')},save,opened,at);
 assert.deepEqual(sequence,['wa','fail','save']);
});
import {defaultNotificationTemplate,notificationTemplateError} from '../src/waMessageTemplates.ts';
test('owner full templates render actual order fields and retain automatic delivery/payment status',()=>{
 const ready:Order={...order,status:'READY',payment:'UNPAID',deliveryMode:'roundtrip'};
 const changed=defaultNotificationTemplate('ready',settings).replace('Jadiwangi Laundry Team','Tim Jadiwangi');
 assert.equal(notificationTemplateError('ready',changed),'');
 const readyMessage=prepareWhatsApp(ready,outlet,'ready',{...settings,readyTemplate:changed}).text;
 assert.ok(readyMessage.includes(ready.number));assert.ok(readyMessage.includes('Siap Diantar'));assert.ok(readyMessage.includes('BELUM LUNAS'));assert.ok(readyMessage.endsWith('Tim Jadiwangi'));
 assert.ok(!readyMessage.includes('{{'));assert.ok(!readyMessage.includes('Untuk pengambilan'));
 const done:Order={...ready,status:'HANDED_OVER',payment:'PAID',method:'qris',handedAt:at,receiptIdentity:{terms:'Ketentuan order saja'}};
 const completion=defaultNotificationTemplate('completion',settings).replace('Jadiwangi Laundry Team','Tim Jadiwangi');
 const message=prepareWhatsApp(done,outlet,'completion',{...settings,completionTemplate:completion}).text;
 assert.ok(message.includes(done.number));assert.ok(message.includes('QRIS • *LUNAS*'));assert.ok(message.endsWith('Tim Jadiwangi'));assert.ok(!message.includes('Ketentuan order saja'));assert.ok(!message.includes('Diskon 5%'));assert.ok(!message.includes('{{'));
 assert.ok(prepareWhatsApp(done,outlet,'completion',{...settings,completionTemplate:'rusak'}).text.includes(done.number));
});
test('legacy E-NOTA templates keep their body and receive the current bold title',()=>{
 const oldReady=defaultNotificationTemplate('ready',settings).replace('*{{judul_nota}}*','*E-NOTA*');
 const ready:Order={...order,status:'READY'};
 assert.ok(prepareWhatsApp(ready,outlet,'ready',{...settings,readyTemplate:oldReady}).text.startsWith('=====================\n*E-NOTA Order Siap Ambil*\n====================='));
 const done:Order={...ready,status:'HANDED_OVER',payment:'PAID',method:'qris',handedAt:at};
 const oldDone=defaultNotificationTemplate('completion',settings).replace('*E-NOTA Order Selesai*','*E-NOTA*');
 assert.ok(prepareWhatsApp(done,outlet,'completion',{...settings,completionTemplate:oldDone}).text.startsWith('==================\n*E-NOTA Order Selesai*\n=================='));
});
