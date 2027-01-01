import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startExpense,applyExpense,nextQuestion,toExpenseDraft} from '../src/voiceExpense.ts';
const today='2026-12-23',outlet='Pulomas';
const confirmed=applyExpense(startExpense(today),'Pulomas',today,outlet);
const say=(input:string,s=confirmed)=>applyExpense(s,input,today,outlet);
test('full Indonesian spoken amount saves without follow-up',()=>{const s=say('Beli 1 jerigen deterjen empat puluh lima ribu bayar tunai');assert.equal(nextQuestion(s),'complete');assert.equal(toExpenseDraft(s,'test').amount,45000);assert.equal(s.category,'Detergen');assert.equal(s.method,'other');});
test('missing payment no longer asks; one neutral method is stored',()=>{const a=say('beli 1 jerigen deterjen 45 ribu');assert.equal(nextQuestion(a),'complete');assert.equal(a.amount,45000);assert.equal(toExpenseDraft(a,'test').method,'other');});
test('multiple amounts never guesses total',()=>{const s=say('beli 1 jerigen deterjen 45 ribu dan plastik 20 ribu bayar QRIS');assert.equal(nextQuestion(s),'amount');const b=say('65 ribu',s);assert.equal(nextQuestion(b),'category');assert.equal(b.amount,65000);assert.equal(nextQuestion(say('Detergen',b)),'complete');});
test('unknown category waits and asks only missing detail',()=>{const s=say('beli rak sepatu 150 ribu bayar tunai');assert.equal(nextQuestion(s),'category');assert.equal(nextQuestion(say('Operasional',s)),'category');assert.equal(nextQuestion(say('Petty Cash',s)),'complete');});
test('numeric rupiah, date yesterday and methods',()=>{const s=say('Kemarin bayar listrik Rp150.000 via QRIS');assert.equal(s.date,'2026-12-22');assert.equal(s.amount,150000);assert.equal(s.method,'other');assert.equal(nextQuestion(s),'complete');});
test('wrong outlet blocked and unpaid cannot post',()=>{const s=say('Outlet Kalimulya beli 1 jerigen deterjen 45 ribu tunai');assert.equal(nextQuestion(s),'outlet');assert.equal(nextQuestion(say('outlet aktif',s)),'complete');assert.equal(nextQuestion(say('beli deterjen 45 ribu belum dibayar')),'unpaid');});
test('explicit cancellation and incomplete data are not accepted',()=>{assert.equal(nextQuestion(say('batal')),'cancelled');assert.throws(()=>toExpenseDraft(say('50 ribu tunai'),'test'));});
test('payment descriptions do not block expense and per-unit amounts require total',()=>{assert.equal(nextQuestion(say('Beli 1 jerigen deterjen 45 ribu tunai atau QRIS')),'complete');assert.equal(nextQuestion(say('Beli deterjen 30 ribu per liter transfer')),'amount');});
test('plans and equal repeated amounts must never auto-save',()=>{assert.equal(nextQuestion(say('Rencana beli deterjen 45 ribu tunai')),'unpaid');assert.equal(nextQuestion(say('Beli deterjen 45 ribu dan plastik 45 ribu bayar tunai')),'amount');});
test('Shopee purchase recognizes a bare dotted amount and asks only jerrycan quantity',()=>{
 const s=say('aku baru beli detergent 50.000 melalui shopee hari ini');
 assert.equal(s.amount,50000);assert.equal(s.category,'Detergen');assert.equal(s.date,today);assert.match(s.description??'',/shopee/i);assert.equal(nextQuestion(s),'jerrycans');
 const d=say('2 jerigen',s);assert.equal(toExpenseDraft(d,'id').amount,50000);assert.match(toExpenseDraft(d,'id').note,/Jumlah jerigen: 2/);
});
test('petty cash withdrawal is an expense but not a payment method',()=>{
 const s=say('hari ini ambil 200.000 untuk petty cash');assert.equal(s.amount,200000);assert.equal(s.category,'Petty Cash');assert.equal(nextQuestion(s),'complete');assert.match(s.description??'',/kas kecil/i);
 const saved=toExpenseDraft(s,'id');assert.equal(saved.kind,'expense');assert.equal(saved.amount,200000);assert.equal(saved.category,'Petty Cash');assert.equal(saved.method,'other');
});
test('cleaning withdrawal asks category and does not guess a payment method',()=>{
 const s=say('hari ini ambil 50.000 untuk kebersihan');assert.equal(s.amount,50000);assert.equal(s.category,undefined);assert.equal(nextQuestion(s),'category');assert.equal(toExpenseDraft(say('Petty Cash',s),'id').amount,50000);
});
test('bare integer, dates, mixed amounts and ambiguous totals',()=>{
 assert.equal(say('beli detergent 50000 tunai').amount,50000);
 const d=say('beli detergent 50.000 tanggal 22-12-2026 tunai');assert.equal(d.date,'2026-12-22');assert.equal(d.amount,50000);
 assert.equal(nextQuestion(say('beli detergent 50.000 dan plastik 20 ribu tunai')),'amount');
 assert.equal(nextQuestion(say('beli detergent 50.000 dan plastik 20.000 tunai')),'amount');
 assert.equal(nextQuestion(say('beli detergent 50.000 per liter tunai')),'amount');
});
test('punctuation after nominal and reference numbers',()=>{
 assert.equal(say('beli detergent 50.000, hari ini tunai').amount,50000);
 assert.equal(say('beli detergent 50.000. tunai').amount,50000);
 assert.equal(say('beli detergent invoice 123456 bayar tunai').amount,undefined);
 assert.equal(say('beli detergent 50.000 invoice 123456 tunai').amount,50000);
});

const choices=[{id:'pul',name:'Pulomas · contoh'},{id:'dep',name:'Kalimulya · contoh'},{id:'bdg',name:'Ujungberung · contoh'}];
const speak=(input:string,s=startExpense(today))=>applyExpense(s,input,today,choices[0].name,choices);
test('no outlet is assumed, even with a valid active outlet and payment',()=>{
 const a=speak('beli detergent 50.000 tunai');assert.equal(a.outlet,undefined);assert.equal(nextQuestion(a),'outlet');assert.throws(()=>toExpenseDraft(a,'x'));
 const b=speak('Kalimulya',a);assert.equal(nextQuestion(b),'jerrycans');assert.equal(b.outlet?.id,'dep');assert.equal(b.amount,50000);assert.equal(b.method,'other');
});
test('outlet remains required; no payment follow-up and reset for each transaction',()=>{
 const a=speak('hari ini ambil 200.000 untuk petty cash');assert.equal(nextQuestion(a),'outlet');
 const b=speak('Pulomas',a);assert.equal(nextQuestion(b),'complete');assert.equal(b.outlet?.id,'pul');assert.equal(toExpenseDraft(b,'x').method,'other');
 const d=speak('hari ini ambil 50.000 untuk kebersihan tunai');assert.equal(nextQuestion(d),'category');assert.equal(nextQuestion(speak('Petty Cash',d)),'outlet');
});
test('explicit different outlet is accepted in the original utterance',()=>{
 const s=speak('hari ini ambil 50.000 untuk kebersihan outlet Ujung Berung tunai');assert.equal(nextQuestion(s),'category');assert.equal(s.outlet?.id,'bdg');assert.equal(nextQuestion(speak('Petty Cash',s)),'complete');
});
test('multiple, unknown or negated outlets cannot save',()=>{
 const a=speak('beli detergent 50.000 tunai untuk Pulomas atau Kalimulya');assert.equal(nextQuestion(a),'outlet');assert.equal(a.outlet,undefined);
 const b=speak('outlet Manggarai',a);assert.equal(nextQuestion(b),'outlet');assert.equal(b.outlet,undefined);
 const c=speak('bukan Pulomas',b);assert.equal(nextQuestion(c),'outlet');assert.equal(c.outlet,undefined);
 assert.equal(speak('Kalimulya · contoh',c).outlet?.id,'dep');
});
test('single outlet still requires an explicit answer',()=>{
 const a=applyExpense(startExpense(today),'beli detergent 50.000 tunai',today,'Pulomas');assert.equal(nextQuestion(a),'outlet');assert.equal(a.outlet,undefined);
});

test('specific utilities are canonical and unlisted rent requires choice',()=>{
 for(const [utterance,category] of [
  ['bayar listrik 100.000 tunai','Listrik PLN'],
  ['bayar air PAM 100.000 tunai','Air PAM'],
  ['bayar wifi 100.000 tunai','Wifi'],
  ['saving untuk sewa ruko 100.000 tunai',undefined]
 ]) assert.equal(say(utterance).category,category);
});

test('detergent asks missing jerrycan count, preserves total and outlet',()=>{
 const a=say('beli detergent Rp50.000 tunai');
 assert.equal(nextQuestion(a),'jerrycans');
 const b=say('dua',a);assert.equal(nextQuestion(b),'complete');assert.equal(b.amount,50000);
 assert.match(toExpenseDraft(b,'x').note,/Jumlah jerigen: 2/);
 const c=say('tidak tahu',a);assert.equal(nextQuestion(c),'complete');assert.match(toExpenseDraft(c,'x').note,/belum diketahui/);
});

test('inline example command completes with actual outlet, amount and quantity and no payment follow-up',()=>{
 const input='Beli 2 jerigen detergen Rp50.000 untuk Pulomas hari ini.';
 const s=speak(input);
 assert.equal(nextQuestion(s),'complete');assert.equal(s.outlet?.id,'pul');assert.equal(s.amount,50000);
 assert.equal(s.jerrycans,2);assert.equal(toExpenseDraft(s,'example').method,'other');
});

import {expenseCategories,manualExpenseCategories} from '../src/expenseCategories.ts';
test('eleven exact approved categories and aliases',()=>{
 assert.equal(expenseCategories.length,11);
 const examples=['beli 1 jerigen deterjen','beli pewangi','beli plastik dan hanger','beli Dettol','beli kertas print','bayar PAM','bayar listrik','bayar Wi-Fi','ambil kas kecil','bayar kasbon','bayar gaji'];
 for(const [i,phrase] of examples.entries()){const state=say(phrase+' Rp50.000');assert.equal(state.category,expenseCategories[i]);assert.equal(nextQuestion(state),'complete');}
});
test('combined utilities or multiple goods ask for a category; follow-up preserves original amount and outlet',()=>{
 const a=speak('bayar listrik dan air Rp150.000 outlet Pulomas');assert.equal(nextQuestion(a),'category');assert.equal(a.category,undefined);
 const b=speak('Air PAM',a);assert.equal(nextQuestion(b),'complete');assert.equal(b.amount,150000);assert.equal(b.outlet?.id,'pul');assert.equal(toExpenseDraft(b,'x').category,'Air PAM');
 const c=say('beli dettol dan pewangi Rp40.000');assert.equal(nextQuestion(c),'category');
 assert.equal(nextQuestion(say('Lainnya',c)),'category');
});
test('unknown category choice cannot rewrite amount or existing outlet',()=>{
 const a=speak('beli sapu Rp35.000 outlet Kalimulya');assert.equal(nextQuestion(a),'category');
 const b=speak('Petty Cash',a);assert.equal(b.amount,35000);assert.equal(b.outlet?.id,'dep');assert.match(b.description??'',/sapu/i);assert.equal(nextQuestion(b),'complete');
});

test('salary and cash advances are distinct; mixed payment asks category',()=>{assert.equal(say('bayar uang muka gaji Rp50.000').category,'Kasbon');assert.equal(say('bayar gaji dan kasbon Rp50.000').category,undefined);});

test('Gaji is recorded through voice and remains available for reporting, not manual creation',()=>{assert.equal(manualExpenseCategories.length,10);assert.ok(!manualExpenseCategories.some(c=>String(c)==='Gaji'));const v=speak('hari ini bayar gaji pegawai Rp1.200.000 untuk Pulomas');assert.equal(nextQuestion(v),'complete');assert.equal(v.category,'Gaji');assert.equal(toExpenseDraft(v,'salary').amount,1200000);assert.equal(v.outlet?.id,'pul');});
