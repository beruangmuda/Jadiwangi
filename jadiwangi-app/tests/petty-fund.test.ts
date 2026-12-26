import test from 'node:test';
import assert from 'node:assert/strict';
import {createFundReview,validFundAmount,fundPayload,markFundAttempt,mayEditFund,matchesStoredFund} from '../src/pettyFund.ts';
test('review validates nominal, binds outlet and freezes amount/balance',()=>{
 for(const val of ['','0','1000000001','-500'])assert.equal(validFundAmount(val),false);
 assert.equal(validFundAmount('200.000'),true);
 const review=createFundReview('200.000','pulomas','Pulomas',50000,'id-1');
 assert.equal(review.amount,200000);assert.equal(review.balance+review.amount,250000);
 assert.deepEqual(fundPayload(review,'pulomas'),{id:'id-1',amount:200000});assert.throws(()=>fundPayload(review,'other'));
});
test('ambiguous retry retains same UUID, amount, outlet; back allowed before first attempt only',()=>{
 const review=createFundReview('200000','pulomas','Pulomas',50000,'id-1');
 assert.equal(mayEditFund(review),true);
 const attempted=markFundAttempt(review);
 assert.equal(mayEditFund(attempted),false);
 assert.deepEqual(fundPayload(attempted,'pulomas'),fundPayload(markFundAttempt(attempted),'pulomas'));
 assert.equal(matchesStoredFund(attempted,[{id:'id-2',amount:200000}]),false);
 assert.equal(matchesStoredFund(attempted,[{id:'id-1',amount:100000}]),false);
 assert.equal(matchesStoredFund(attempted,[{id:'id-1',amount:200000}]),true);
});
