import test from 'node:test';
import assert from 'node:assert/strict';
import {ReportCache} from '../src/reportCache.ts';

test('report cache keeps only exact outlet, page and filter scopes',()=>{
 const cache=new ReportCache<number>(2);
 cache.set('pulomas|finance|today|cash',100);
 assert.equal(cache.get('pulomas|finance|today|cash'),100);
 assert.equal(cache.get('pulomas|finance|today|qris'),undefined);
 assert.equal(cache.get('kalimulya|finance|today|cash'),undefined);
 cache.set('pulomas|transactions|today|all',6);
 cache.set('pulomas|finance|month|all',200);
 assert.equal(cache.get('pulomas|finance|today|cash'),undefined);
 assert.equal(cache.get('pulomas|transactions|today|all'),6);
 cache.clear();
 assert.equal(cache.get('pulomas|finance|month|all'),undefined);
});
