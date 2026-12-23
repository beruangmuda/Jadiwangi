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

import {resolveActualCycle,cycleSegments,purchaseFingerprint} from '../src/detergentCycle.ts';
test('full completed payroll months link automatically; partial date ranges must be confirmed',()=>{
 const c=detergentCycles([row('1','2026-11-21',150000,'3 jerigen detergen'),row('2','2027-01-11',150000,'3 jerigen detergen')])[0];
 const lookup=(m:string)=>m==='2026-12'?{volume:{washingKg:1100,ironingKg:1200,pcs:30},complete:true}:{volume:{washingKg:900,ironingKg:900,pcs:20},complete:true};
 const segments=cycleSegments(c,lookup);
 assert.equal(segments.length,3);assert.equal(segments[0].automatic,false);assert.equal(segments[1].automatic,true);assert.equal(segments[2].automatic,false);
 assert.equal(resolveActualCycle(c,lookup).rate,null);
 const actual={startDate:c.date,endDate:c.end!,stockBeforeNext:1,manualSegments:{[segments[0].key]:{washingKg:300,ironingKg:250,pcs:10},[segments[2].key]:{washingKg:100,ironingKg:100,pcs:10}}};
 const r=resolveActualCycle(c,lookup,actual);
 assert.equal(r.washingKg,1500);assert.equal(r.ironingKg,1550);assert.equal(r.kg,1550);assert.equal(r.pcs,50);assert.equal(r.equivalent,1600);assert.equal(r.rate,150000/1600);
});
test('full month must be marked complete, and no rate if physical stock missing',()=>{
 const c=detergentCycles([row('1','2026-12-01',150000,'3 jerigen detergen'),row('2','2027-01-01',100000,'2 jerigen detergen')])[0];
 const lookup=()=>({volume:{washingKg:400,ironingKg:380,pcs:50},complete:true});
 const r=resolveActualCycle(c,lookup);
 assert.equal(r.kg,400);assert.equal(r.rate,null);
 assert.equal(resolveActualCycle(c,lookup,{startDate:c.date,endDate:c.end!,stockBeforeNext:1,manualSegments:{}}).rate,150000/450);
 assert.equal(cycleSegments(c,()=>({...lookup(),complete:false}))[0].volume,null);
});
test('physical stock fingerprint changes on same-day new purchase',()=>{
 const a=[row('1','2026-12-01',150000,'3 jerigen detergen')];
 assert.notEqual(purchaseFingerprint(a),purchaseFingerprint([...a,row('2','2026-12-01',50000,'1 jerigen detergen')]));
});

test('available kg auto-linked from full slip month, only missing pcs requested',()=>{
 const c=detergentCycles([row('1','2026-12-01',150000,'3 jerigen detergen'),row('2','2027-01-01',100000,'2 jerigen detergen')])[0];
 const lookup=()=>({volume:{washingKg:400,ironingKg:380},complete:true});
 const seg=cycleSegments(c,lookup)[0];assert.equal(seg.automatic,false);assert.equal(seg.auto.washingKg,400);assert.equal(seg.auto.pcs,undefined);
 const r=resolveActualCycle(c,lookup,{startDate:c.date,endDate:c.end!,stockBeforeNext:1,manualSegments:{[seg.key]:{pcs:50}}});
 assert.equal(r.rate,150000/450);
});

test('backdated purchase invalidates last confirmed stock too',()=>{const a=[row('later','2026-12-20',50000,'1 jerigen detergen')];assert.notEqual(purchaseFingerprint(a),purchaseFingerprint([...a,row('earlier','2026-12-10',50000,'1 jerigen detergen')]));});

import {monthlyDetergentSummary} from '../src/detergentCycle.ts';
test('monthly detergent purchases exclude prior/next months, deduplicate, never ask cycle volume, reorder assumes one',()=>{
 const rows=[row('a','2026-11-30',150000,'3 jerigen detergen'),row('b','2026-12-10',200000,'4 jerigen detergen'),row('c','2026-12-28',100000,'2 jerigen detergen'),row('d','2027-01-02',50000,'1 jerigen detergen')];
 assert.deepEqual(monthlyDetergentSummary([...rows,rows[1]],'2026-12'),{amount:300000,jerrycans:6,reorderStock:1,mixed:false});
 assert.deepEqual(monthlyDetergentSummary([...rows,row('e','2026-12-31',50000,'detergen')],'2026-12'),{amount:350000,jerrycans:null,reorderStock:1,mixed:false});
 assert.deepEqual(monthlyDetergentSummary(rows,'2026-10'),{amount:0,jerrycans:0,reorderStock:1,mixed:false});
});
