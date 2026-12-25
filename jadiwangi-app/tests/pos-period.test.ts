import test from 'node:test';
import assert from 'node:assert/strict';
import {resolvePosPeriod,POS_PERIOD_OPTIONS,POS_PAYMENT_OPTIONS} from '../src/posPeriod.ts';
const range=(today:string,mode:Parameters<typeof resolvePosPeriod>[1])=>{const {start,end}=resolvePosPeriod(today,mode);return [start,end]};
test('period presets use Monday-Sunday inclusive in WIB',()=>{
 assert.deepEqual(range('2026-12-25',{mode:'lastweek'}),['2026-12-14','2026-12-20']);
 assert.deepEqual(range('2026-12-25',{mode:'week'}),['2026-12-21','2026-12-25']);
 assert.deepEqual(range('2026-12-25',{mode:'month'}),['2026-12-01','2026-12-25']);
 assert.deepEqual(range('2026-12-25',{mode:'yesterday'}),['2026-12-24','2026-12-24']);
 assert.deepEqual(range('2026-12-25',{mode:'today'}),['2026-12-25','2026-12-25']);
 assert.deepEqual(range('2027-01-01',{mode:'lastweek'}),['2026-12-21','2026-12-27']);
 assert.deepEqual(range('2027-01-01',{mode:'range',start:'2026-12-28',end:'2027-01-01'}),['2026-12-28','2027-01-01']);
});

test('period selector places shortest presets before month and custom range',()=>{assert.deepEqual(POS_PERIOD_OPTIONS.map(x=>x.value),['today','yesterday','week','lastweek','month','range'])});

test('payment filter has all, cash, QRIS in that order',()=>assert.deepEqual(POS_PAYMENT_OPTIONS.map(x=>x.value),['all','cash','qris']));
