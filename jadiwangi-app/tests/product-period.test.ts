import test from 'node:test';
import assert from 'node:assert/strict';
import {validateProductPeriod,peakSlots,activeHours,hourLabel} from '../src/productPeriod.ts';
const mock={outletId:'pul',start:'2026-12-01',end:'2026-12-29',checkedAt:'2026-12-29T09:00:00Z',periodOrders:5,lifetimeOrders:17,periodArchive:2,periodPos:3,lifetimeArchive:14,lifetimePos:3,withheldPeriod:0,withheldLifetime:0,firstDate:'2021-05-01',lastDate:'2026-12-29',unknownTime:1,priorAvailable:true,priorStart:'2025-12-01',priorEnd:'2025-12-29',period:[{label:'CKS',orders:3,priorOrders:2},{label:'Bed Cover',orders:2,priorOrders:0}],overall:[{label:'CKS',orders:10},{label:'Bed Cover',orders:7}],weekdays:Array.from({length:7},(_,i)=>({slot:i+1,orders:i===5?3:i===6?2:0})),hours:Array.from({length:24},(_,i)=>({slot:i,orders:i===9||i===10?2:0}))};
test('product periods validate scoped rankings, unique note counts and missing hour coverage',()=>{
 const v=validateProductPeriod(mock,'pul',mock.start,mock.end);assert.equal(v.periodOrders,5);assert.equal(v.lifetimeOrders,17);
 assert.throws(()=>validateProductPeriod(mock,'different',mock.start,mock.end));
 assert.throws(()=>validateProductPeriod({...mock,periodArchive:3},'pul',mock.start,mock.end));
 assert.throws(()=>validateProductPeriod({...mock,hours:mock.hours.map(x=>({...x,orders:x.orders+1}))},'pul',mock.start,mock.end));
 assert.throws(()=>validateProductPeriod({...mock,period:[...mock.period,{label:'CKS',orders:1,priorOrders:0}]},'pul',mock.start,mock.end));
});
test('peak hours preserve ties and do not invent a busiest hour for zero orders',()=>{
 assert.deepEqual(peakSlots(mock.hours).map(x=>x.slot),[9,10]);assert.equal(peakSlots(mock.weekdays)[0].slot,6);
 assert.deepEqual(activeHours(mock.hours).map(x=>x.slot),[9,10]);
 assert.deepEqual(activeHours(mock.hours.map(x=>({...x,orders:0}))),[]);
 assert.deepEqual(peakSlots(mock.hours.map(x=>({...x,orders:0}))),[]);
 assert.equal(hourLabel(23),'23.00–00.00');assert.equal(hourLabel(0),'00.00–01.00');
});
