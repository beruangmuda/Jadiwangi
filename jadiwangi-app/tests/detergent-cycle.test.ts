import {test} from 'node:test';import assert from 'node:assert/strict';
import {detergentCycles,parseJerrycans,detergentCycleCost} from '../src/detergentCycle.ts';
import type {LedgerEntry} from '../src/finance.ts';
const row=(id:string,business_date:string,amount:number,note:string,kind:LedgerEntry['kind']='expense'):LedgerEntry=>({id,client_id:id,business_date,amount,note,kind,category:'Bahan laundry',method:'cash'});
test('purchase dates define closed and open detergent cycles; same-day purchases grouped',()=>{
 const rows=[row('1','2026-12-01',50000,'beli 1 jirigen detergent'),row('2','2026-12-01',100000,'deterjen 2 jerigen'),row('3','2026-12-11',150000,'tiga jerigen detergen'),row('4','2026-12-02',100000,'pewangi'),row('5','2026-12-20',50000,'deterjen','income')];
 const cycles=detergentCycles([...rows,rows[0]]);
 assert.equal(cycles.length,2);assert.equal(cycles[0].amount,150000);assert.equal(cycles[0].jerrycans,3);assert.equal(cycles[0].end,'2026-12-11');assert.equal(cycles[1].end,null);
 assert.equal(detergentCycleCost(150000,400,50).equivalent,450);assert.equal(detergentCycleCost(150000,400,50).costPerEquivalent,150000/450);
});
test('missing or ambiguous jerrycan count never invented',()=>{assert.equal(parseJerrycans('deterjen 50.000'),null);assert.equal(parseJerrycans('beli dua jerigen detergen'),2);assert.equal(parseJerrycans('2 jerigen 3 jerigen'),null);assert.equal(detergentCycleCost(150000,null,50).costPerEquivalent,null);});
import {estimateCycle,monthlyDetergentConsumption} from '../src/detergentCycle.ts';
test('prorate by calendar days across months, one pcs equals one kg',()=>{
 const cycles=detergentCycles([row('1','2026-11-21',200000,'deterjen 2 jerigen'),row('2','2026-12-11',100000,'deterjen 1 jerigen')]);
 const volume=(m:string)=>m==='2026-11'?{kg:900,pcs:30,complete:true}:{kg:930,pcs:31,complete:true};
 const r=estimateCycle(cycles[0],volume);
 assert.equal(r.slices.length,2);assert.equal(r.slices[0].days,10);assert.equal(r.slices[1].days,10);assert.equal(r.kg,600);assert.equal(r.pcs,20);assert.equal(r.equivalent,620);assert.equal(r.rate,200000/620);
 assert.equal(estimateCycle(cycles[1],volume).rate,null);
});
test('monthly consumption replaces purchases only for complete closed cycle coverage',()=>{
 const cycles=detergentCycles([row('1','2026-11-01',300000,'deterjen 2 jerigen'),row('2','2026-12-01',310000,'1 jerigen deterjen'),row('3','2027-01-01',100000,'1 jerigen deterjen')]);
 const vol=()=>({kg:900,pcs:30,complete:true});
 assert.deepEqual(monthlyDetergentConsumption(cycles,'2026-12',vol),{amount:310000,provisional:false});
 assert.equal(monthlyDetergentConsumption(cycles,'2027-01',vol).amount,null);
 assert.equal(monthlyDetergentConsumption(cycles,'2026-12',()=>({kg:null,pcs:null,complete:false})).amount,null);
});
import {forecastDetergentReorder} from '../src/detergentCycle.ts';
test('one-jerrycan reorder: steady-state uses purchased quantity between order dates',()=>{
 const cycles=detergentCycles([row('1','2026-12-01',150000,'3 jerigen detergent'),row('2','2026-12-11',200000,'4 jerigen detergen'),row('3','2026-12-21',100000,'2 jerigen deterjen')]);
 const r=forecastDetergentReorder(cycles,'2026-12-23')!;
 assert.equal(r.dailyUse,0.35);assert.ok(Math.abs(r.remaining-2.3)<1e-9);assert.equal(r.reorderDate,'2026-12-27');assert.equal(r.remainingDays,4);assert.equal(r.needsOrder,false);
 assert.equal(forecastDetergentReorder(cycles,'2026-12-27')?.needsOrder,true);
 assert.equal(forecastDetergentReorder([cycles[2]],'2026-12-23'),null);
});
