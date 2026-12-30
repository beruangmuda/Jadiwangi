import test from 'node:test';
import assert from 'node:assert/strict';
import {waTemplatePreview} from '../src/waTemplatePreview.ts';
test('nota preview shows outlet identity, editable terms, and automatic transaction fields',()=>{
 const identity={terms:'Perhatian:\n1. GRATIS cuci ulang.',phone:'081234567890',address:'Alamat outlet'};
 const preview=waTemplatePreview('Pulomas',identity);
 assert.match(preview,/\*E-NOTA Order\*/);assert.match(preview,/WA: 081234567890/);assert.match(preview,/\[Nomor nota\]/);assert.match(preview,/• \[Layanan\]/);assert.ok(preview.includes(identity.terms));assert.match(preview,/Jadiwangi Laundry Team$/);
 assert.ok(waTemplatePreview('Pulomas',{...identity,terms:'Ubah'}).includes('Ubah'));assert.ok(!waTemplatePreview('Pulomas',{}).includes('KETENTUAN'));
 assert.doesNotMatch(preview,/NOTA PENYELESAIAN|PROMO KHUSUS|Sudah Selesai dan Siap Diambil/);
});
