import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nextOrder,nextReceiptNumber,outlets,emptyBook,priceItem,services,receiptText} from '../src/domain.ts';
const at='2026-12-25T10:00:00.000Z';
const make=(outlet=outlets[0],book=emptyBook,id='order1',time=at)=>nextOrder(book,outlet,'Pelanggan A','',false,[priceItem(services[0],5)],'',id,time);
test('three fixed outlet prefixes, separate sequences and receipt text',()=>{
 const first=make();
 assert.equal(first.number,'JWPUL/20261225/001');
 const book={...emptyBook,orders:[first]};
 assert.equal(make(outlets[0],book,'order2').number,'JWPUL/20261225/002');
 assert.equal(make(outlets[1],book).number,'JWKAL/20261225/001');
 assert.equal(make(outlets[2],book).number,'JWUBE/20261225/001');
 assert.ok(receiptText(first,outlets[0]).includes('JWPUL/20261225/001'));
});
test('date changes at midnight WIB, historical/cancelled orders remain numbered',()=>{
 const old=make();
 const book={...emptyBook,orders:[{...old,number:'PLM-20261225-009',status:'CANCELLED' as const}]};
 assert.equal(nextReceiptNumber(book,outlets[0],'2026-12-25T16:59:59.000Z'),'JWPUL/20261225/010');
 assert.equal(nextReceiptNumber(book,outlets[0],'2026-12-25T17:00:00.000Z'),'JWPUL/20261226/001');
 assert.equal(book.orders[0].number,'PLM-20261225-009');
 const big={...emptyBook,orders:[{...old,number:'JWPUL/20261225/999'}]};
 assert.equal(nextReceiptNumber(big,outlets[0],at),'JWPUL/20261225/1000');
});
