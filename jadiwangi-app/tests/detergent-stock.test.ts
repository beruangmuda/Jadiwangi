import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseStockQuantity,stockStatus,type DetergentStock} from '../src/detergentStock.ts';
const now=Date.parse('2026-12-23T07:00:00Z');
const stock:DetergentStock={quantity:1,checkedAt:'2026-12-23T06:00:00Z',purchaseFingerprint:'a'};
test('physical stock supports partial jerigen and zero, rejects estimates and excess decimals',()=>{
 for(const [input,expected] of [['1,25',1.25],['0',0],['2.5',2.5],[' 0,5 ',0.5]] as const)assert.equal(parseStockQuantity(input),expected);
 for(const input of ['','-1','1.234','1,001','2 jerigen','1e2','Infinity','1.','1,2.3'])assert.equal(parseStockQuantity(input),null);
});
test('reorder only from confirmed physical count at or below one',()=>{
 assert.deepEqual(stockStatus(stock,'a',now),{last:stock,confirmed:true,reorder:true});
 assert.equal(stockStatus({...stock,quantity:0},'a',now).reorder,true);
 assert.equal(stockStatus({...stock,quantity:1.01},'a',now).reorder,false);
 assert.deepEqual(stockStatus(stock,'b',now),{last:stock,confirmed:false,reorder:false});
});
test('no synthetic or future stock or date displayed when count unavailable or invalid',()=>{
 for(const value of [null,{...stock,checkedAt:'2026-12-24T06:00:00Z'},{...stock,checkedAt:'bad'},{...stock,quantity:-1},{...stock,quantity:NaN}])assert.deepEqual(stockStatus(value,'a',now),{last:null,confirmed:false,reorder:false});
});
