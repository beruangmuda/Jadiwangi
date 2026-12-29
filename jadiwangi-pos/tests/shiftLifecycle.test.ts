import test from 'node:test';import assert from 'node:assert/strict';
import {createShiftLifecycle,guardedMutationData,requiresShift,shiftMutationActions,validateShiftMetadata,type OperationalShift} from '../src/shiftLifecycle.ts';
const day='2026-12-26',nextDay='2026-12-27',id='11111111-1111-4111-8111-111111111111',id2='22222222-2222-4222-8222-222222222222',id3='33333333-3333-4333-8333-333333333333';
const first={shiftId:id,day,startedAt:'2026-12-26T01:00:00Z'};
const next={shiftId:id2,day,startedAt:'2026-12-26T04:00:00Z'};
const closed={...first,closedAt:'2026-12-26T03:00:00Z'};
const clock=()=>new Date('2026-12-26T05:00:00Z');
test('login starts once; ordinary refresh resumes; logout and new session resume the server shift',async()=>{
 let calls=0;let response:OperationalShift=first;
 const deps={start:async()=>{calls++;return response},close:async()=>closed,clock};
 const session=createShiftLifecycle(deps);
 const [a,b]=await Promise.all([session.ensure('pulomas',day),session.ensure('pulomas',day)]);
 assert.deepEqual(a,first);assert.deepEqual(b,first);assert.equal(calls,1);
 assert.equal(await session.ensure('pulomas',day),a);assert.equal(calls,1);
 const restarted=createShiftLifecycle(deps);assert.deepEqual(await restarted.ensure('pulomas',day),first);assert.equal(calls,2);
 response={...first,shiftId:id3};assert.deepEqual(await restarted.ensure('other',day),response);
 assert.deepEqual(restarted.current('pulomas',day),first);
});
test('close targets exact shift, deduplicates calls, refresh does not start empty shift, next mutation starts fresh',async()=>{
 let starts=0,closes=0;
 const session=createShiftLifecycle({start:async()=>++starts===1?first:next,close:async(o,s,d)=>{assert.equal(o,'pulomas');assert.equal(s,id);assert.equal(d,day);closes++;return closed},clock});
 await session.ensure('pulomas',day);
 await assert.rejects(session.end('pulomas',day,id2),/Shift berubah/);
 const results=await Promise.all([session.end('pulomas',day,id),session.end('pulomas',day,id)]);
 assert.deepEqual(results,[closed,closed]);assert.equal(closes,1);
 assert.deepEqual(await session.end('pulomas',day,id),closed);assert.equal(closes,1);
 assert.deepEqual(await session.ensure('pulomas',day),closed);assert.equal(starts,1);
 assert.deepEqual(await session.ensure('pulomas',day,true),next);assert.equal(starts,2);
 await assert.rejects(session.end('pulomas',day,id),/Shift berubah/);
});
test('failed start blocks mutation; ambiguous close retries original ID, without opening another shift',async()=>{
 let failStart=true,closeAttempts=0;
 const session=createShiftLifecycle({start:async()=>{if(failStart)throw Error('RPC not ready');return first},close:async(_o,s)=>{assert.equal(s,id);if(++closeAttempts===1)throw Error('network lost');return closed},clock});
 await assert.rejects(session.ensure('pulomas',day,true),/RPC not ready/);assert.equal(session.current('pulomas',day),undefined);
 failStart=false;await session.ensure('pulomas',day);
 await assert.rejects(session.end('pulomas',day,id),/network lost/);
 assert.deepEqual(session.current('pulomas',day),first);
 assert.deepEqual(await session.end('pulomas',day,id),closed);assert.equal(closeAttempts,2);
});
test('WIB midnight refuses stale mutation/closing, start response crossing midnight cannot commit; new day is independent',async()=>{
 let now=new Date('2026-12-26T16:59:59Z');let release!:(x:OperationalShift)=>void;let firstCall=true;
 const start=async()=>{if(firstCall){firstCall=false;return new Promise<OperationalShift>(r=>{release=r})}return {shiftId:id3,day:nextDay,startedAt:'2026-12-26T17:00:01Z'}};
 const session=createShiftLifecycle({start,close:async()=>{throw Error('must not call')},clock:()=>now});
 const pending=session.ensure('pulomas',day,true);
 now=new Date('2026-12-26T17:00:01Z');release(first);
 await assert.rejects(pending,/Hari sudah berganti/);
 await assert.rejects(session.ensure('pulomas',day,true),/Hari sudah berganti/);
 await assert.rejects(session.end('pulomas',day,id),/Hari sudah berganti/);
 assert.equal(session.current('pulomas',day),undefined);
 assert.equal((await session.ensure('pulomas',nextDay,true)).shiftId,id3);
});
test('all operational mutation payloads enforce active shift guard and day including uploads; reads/fund remain compatible',()=>{
 const guard={expectedShiftId:id,expectedDay:day};const at=clock();
 for(const action of shiftMutationActions){
  assert.equal(requiresShift(action),true);assert.throws(()=>guardedMutationData(action,{},undefined,at),/Shift belum siap/);
  assert.deepEqual(guardedMutationData(action,{id:'order',expectedDay:'fake',expectedShiftId:'fake'},guard,at),{id:'order',...guard});
  assert.throws(()=>guardedMutationData(action,{},guard,new Date('2026-12-26T17:00:01Z')),/Hari sudah berganti/);
 }
 for(const a of ['get','get_with_drafts','outlets','fund'])assert.deepEqual(guardedMutationData(a,{id:'x'},undefined,at),{id:'x'});
});
test('malformed shift metadata rejected and owner report values never retained by employee UI',()=>{
 assert.throws(()=>validateShiftMetadata({...first,startedAt:'2026-12-25T01:00:00Z'},day),/Data shift/);
 assert.throws(()=>validateShiftMetadata({...first,shiftId:'bad'},day),/Data shift/);
 assert.throws(()=>validateShiftMetadata(first,day,true,id),/Closing shift/);
 assert.throws(()=>validateShiftMetadata({...closed,shiftId:id2},day,true,id),/Data shift/);
 assert.deepEqual(validateShiftMetadata({...first,paymentQRIS:100000,employee:'private'},day),first);
 assert.deepEqual(validateShiftMetadata({...closed,totalCash:200000},day,true,id),closed);
});
test('explicit choice refuses operation until selected, records two shifts for one employee without reopening',async()=>{
 const session=createShiftLifecycle({start:async()=>{throw Error('must never auto start')},close:async()=>closed,clock});
 assert.throws(()=>session.active('pulomas',day),/Pilih shift/);
 session.adopt('pulomas',day,{...first,slot:1});assert.equal(session.active('pulomas',day).slot,1);
 const closedShift=await session.end('pulomas',day,id);assert.equal(closedShift.slot,1);
 assert.throws(()=>session.active('pulomas',day),/Pilih shift/);
 session.adopt('pulomas',day,{...next,slot:2});assert.equal(session.active('pulomas',day).slot,2);assert.equal(session.active('pulomas',day).shiftId,id2);
 assert.throws(()=>session.active('other',day),/Pilih shift/);
 assert.throws(()=>validateShiftMetadata({...first,slot:3},day),/Pilihan shift/);
});
