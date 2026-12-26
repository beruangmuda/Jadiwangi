import test from 'node:test';import assert from 'node:assert/strict';
import {createExpenseConfirmationGate,prepareExpenseReview,PETTY_CONFIRM_DELAY_MS} from '../src/expenseConfirmation.ts';
const evidence={uri:'receipt.jpg',capturedAt:'2026-12-26T01:00:00Z',expiresAt:'2027-02-26T01:00:00Z',verified:true};
test('review requires complete positive amount within balance and loaded verified evidence',()=>{
 assert.equal(prepareExpenseReview('',20000,200000,evidence,true,false),undefined);
 assert.equal(prepareExpenseReview('Galon',200001,200000,evidence,true,false),undefined);
 assert.equal(prepareExpenseReview('Galon',1.5,200000,evidence,true,false),undefined);
 assert.equal(prepareExpenseReview('Galon',20000,200000,evidence,false,false),undefined);
 assert.equal(prepareExpenseReview('Galon',20000,200000,evidence,true,true),undefined);
 assert.equal(prepareExpenseReview('Galon',20000,200000,{...evidence,verified:false},true,false),undefined);
 assert.equal(prepareExpenseReview(' Galon ',20000,200000,evidence,true,false)?.note,'Galon');
});
test('rapid double-tap cannot submit first-stage or reviewed expense twice; successful save stays locked',()=>{
 const gate=createExpenseConfirmationGate(),data=prepareExpenseReview('Galon',20000,200000,evidence,true,false)!;
 assert.equal(gate.begin(1000),undefined);
 assert.ok(gate.open(data,1000));
 assert.equal(gate.open(data,1001),false);
 assert.equal(gate.begin(1001),undefined);
 assert.deepEqual(gate.begin(1000+PETTY_CONFIRM_DELAY_MS),data);
 assert.equal(gate.begin(2000),undefined);assert.equal(gate.back(),false);gate.finish(true);assert.equal(gate.begin(3000),undefined);
});
test('back/edit before saving; failed request retries same immutable review and cannot edit in between',()=>{
 const gate=createExpenseConfirmationGate(),data=prepareExpenseReview('Galon',20000,200000,evidence,true,false)!;
 assert.ok(gate.open(data,1000));assert.ok(gate.back());
 assert.equal(gate.begin(2000),undefined);
 assert.ok(gate.open({...data,note:'Gas'},2000));
 data.note='Moved';data.evidence.uri='elsewhere.jpg';
 const first=gate.begin(2000+PETTY_CONFIRM_DELAY_MS)!;
 assert.equal(first.note,'Gas');assert.equal(first.evidence.uri,'receipt.jpg');
 gate.finish(false);assert.equal(gate.back(),false);
 assert.equal(gate.begin(3000),first);gate.finish(true);
 assert.equal(gate.begin(4000),undefined);
});
