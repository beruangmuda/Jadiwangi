import test from 'node:test';
import assert from 'node:assert/strict';
import {waTemplatePreview} from '../src/waTemplatePreview.ts';
const identity={terms:'Perhatian:\n1. GRATIS cuci ulang.',phone:'081234567890',address:'Alamat outlet'};
const messages={ownerPhone:'085770706467',readyIntro:'Pesan siap',thankYou:'Terima kasih khusus',promoEnabled:false,promoText:'Diskon 5%'};
test('preview nota reflects saved and edited terms and dynamic fields without customer data',()=>{
 const preview=waTemplatePreview('receipt','Pulomas',identity,messages);
 assert.match(preview,/\*E-NOTA\*/);assert.match(preview,/WA: 081234567890/);assert.match(preview,/\[Nomor nota\]/);assert.match(preview,/• \[Layanan\]/);assert.ok(preview.includes(identity.terms));assert.match(preview,/Jadiwangi Laundry Team$/);
 assert.ok(waTemplatePreview('receipt','Pulomas',{...identity,terms:'Ubah'},messages).includes('Ubah'));assert.ok(!waTemplatePreview('receipt','Pulomas',{},messages).includes('KETENTUAN'));
});
test('ready and combined completion reflect active text, promo gating, and owner contact',()=>{
 assert.match(waTemplatePreview('ready','Pulomas',identity,messages),/\*Sudah Selesai dan Siap Diambil\*/);
 assert.match(waTemplatePreview('ready','Pulomas',identity,messages),/Pesan siap/);
 const done=waTemplatePreview('completion','Pulomas',identity,messages);assert.match(done,/\*LUNAS\*/);assert.match(done,/Terima kasih khusus/);assert.match(done,/https:\/\/wa.me\/6285770706467/);assert.ok(!done.includes('Diskon 5%'));assert.ok(waTemplatePreview('completion','Pulomas',identity,{...messages,promoEnabled:true}).includes('Diskon 5%'));assert.equal((done.match(/Jadiwangi Laundry Team/g)||[]).length,1);
});
import {notificationTemplate,notificationTemplateError,defaultNotificationTemplate} from '../src/waMessageTemplates.ts';
test('full editable templates reflect stored configuration and reject invalid placeholders',()=>{
 for(const kind of ['ready','completion'] as const){
  const original=defaultNotificationTemplate(kind,messages);
  assert.equal(notificationTemplateError(kind,original),'');
  const edited=original.replace('Jadiwangi Laundry Team','Tim Jadiwangi');
  const configured={...messages,[kind==='ready'?'readyTemplate':'completionTemplate']:edited};
  assert.equal(notificationTemplate(kind,configured),edited);
  assert.ok(waTemplatePreview(kind,'Pulomas',identity,configured).endsWith('Tim Jadiwangi'));
  assert.ok(notificationTemplateError(kind,edited.replace('{{nota}}','')));
  assert.ok(notificationTemplateError(kind,edited+' {{invalid}}'));
 }
 assert.ok(!waTemplatePreview('completion','Pulomas',identity,messages).includes('KETENTUAN'));
});
