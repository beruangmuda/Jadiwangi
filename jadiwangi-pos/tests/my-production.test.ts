import test from 'node:test';import assert from 'node:assert/strict';
import {validateMyProduction} from '../src/myProduction.ts';
const today={washingKg:3,ironingKg:1,washingPieces:2};
const value={outletId:'PUL',day:'2026-12-26',month:'2026-12',today,monthToDate:{washingKg:9,ironingKg:5,washingPieces:2}};
test('validate current worker actual quantities; reject wrong outlet or invalid totals',()=>{
 assert.deepEqual(validateMyProduction(value,'PUL'),value);
 assert.throws(()=>validateMyProduction(value,'KAL'));
 assert.throws(()=>validateMyProduction({...value,monthToDate:{washingKg:1,ironingKg:5,washingPieces:2}},'PUL'));
 assert.throws(()=>validateMyProduction({...value,month:'2026-11'},'PUL'));
 assert.throws(()=>validateMyProduction({...value,today:{...today,washingPieces:1.2}},'PUL'));
});
