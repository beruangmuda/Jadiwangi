import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyBook,outlets,services,priceItem,nextOrder,receiptText,completionReceiptText} from '../src/domain.ts';
test('plain WhatsApp receipt renders configured outlet data, order details and terms',()=>{
 const o=nextOrder(emptyBook,outlets[0],'Pelanggan A','',false,[priceItem(services[0],5,true)],'','id','2026-12-25T03:00:00Z');
 const snapshot={phone:'080000000000',address:'Alamat outlet contoh',terms:'Ketentuan A\nKetentuan B'};
 const order={...o,receiptIdentity:snapshot};
 const text=receiptText(order,outlets[0]);
 for(const expected of ['*JADIWANGI LAUNDRY | PULOMAS*','WA: 080000000000','Alamat outlet contoh','JWPUL/20261225/001','*ORDER*','Dettol: Rp5.000','*KETENTUAN*\nKetentuan A\nKetentuan B','BELUM LUNAS'])assert.ok(text.includes(expected),expected);
 assert.equal(typeof text,'string');
 assert.ok(!text.includes('data:image'));
 const completion=completionReceiptText({...order,status:'HANDED_OVER',payment:'PAID',method:'qris',handedAt:'2026-12-27T03:00:00Z'},outlets[0]);
 assert.ok(completion.includes(o.number));assert.ok(completion.includes('QRIS • *LUNAS*'));assert.ok(completion.includes(snapshot.terms));
 assert.ok(!receiptText(o,outlets[0]).includes('Alamat outlet contoh'));
});
