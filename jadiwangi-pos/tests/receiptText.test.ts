import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyBook,outlets,services,priceItem,nextOrder,receiptText,completionReceiptText} from '../src/domain.ts';
test('plain WhatsApp receipt renders configured outlet data, order details and terms',()=>{
 const o=nextOrder(emptyBook,outlets[0],'Pelanggan A','',false,[priceItem(services[0],5,true)],'','id','2026-12-25T03:00:00Z');
 const snapshot={phone:'080000000000',address:'Alamat outlet contoh',terms:'Ketentuan A\nKetentuan B'};
 const order={...o,receiptIdentity:snapshot};
 const text=receiptText(order,outlets[0]);
 for(const expected of ['*JADIWANGI LAUNDRY | PULOMAS*','WA: 080000000000','Alamat outlet contoh','JWPUL/20261225/001','*ORDER*','Dettol: Rp5.000','*KETENTUAN*\nKetentuan A\nKetentuan B','BELUM LUNAS'])assert.ok(text.includes(expected),expected);
 assert.match(text,/\*ORDER\*\n• .+\n   \+ Dettol: Rp5\.000/);
 assert.equal(typeof text,'string');
 assert.ok(text.startsWith('============\n*E-NOTA Order*\n============\n\n'));assert.ok(text.endsWith('Jadiwangi Laundry Team'));assert.equal(text.match(/Jadiwangi Laundry Team/g)?.length,1);
 assert.ok(!text.includes('data:image'));
 const completion=completionReceiptText({...order,status:'HANDED_OVER',payment:'PAID',method:'qris',handedAt:'2026-12-27T03:00:00Z'},outlets[0]);
 assert.ok(completion.startsWith('==================\n*E-NOTA Order Selesai*\n==================\n\n'));assert.ok(completion.endsWith('Jadiwangi Laundry Team'));assert.ok(completion.includes(o.number));assert.ok(completion.includes('QRIS • *LUNAS*'));assert.ok(completion.includes(snapshot.terms));
 assert.ok(!receiptText(o,outlets[0]).includes('Alamat outlet contoh'));
});

test('each order item gets its own bullet and add-ons stay attached to that item',()=>{
 const o=nextOrder(emptyBook,outlets[0],'Pelanggan B','',false,[priceItem(services[0],5),priceItem(services[1],5,true)],'','id2','2026-12-25T03:00:00Z');
 const section=receiptText(o,outlets[0]).split('*ORDER*\n')[1].split('\n\n')[0];
 assert.equal(section.split('\n').filter(line=>line.startsWith('• ')).length,2);
 assert.match(section,/\n   \+ Dettol: /);
});
