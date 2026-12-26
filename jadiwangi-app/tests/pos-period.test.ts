import test from 'node:test';
import assert from 'node:assert/strict';
import {resolvePosPeriod,POS_PERIOD_OPTIONS,POS_PAYMENT_OPTIONS,POS_REPORT_FILTER_FLEX,posReportFilters} from '../src/posPeriod.ts';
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

test('Finance alone has both filters in one row, period has proportionally more space',()=>{
 assert.deepEqual(posReportFilters('finance'),{period:true,payment:true,inline:true});
 assert.deepEqual(posReportFilters('transactions'),{period:true,payment:false,inline:false});
 assert.deepEqual(posReportFilters('income'),{period:false,payment:true,inline:false});
 const fraction=POS_REPORT_FILTER_FLEX.period/(POS_REPORT_FILTER_FLEX.period+POS_REPORT_FILTER_FLEX.payment);
 assert.ok(fraction>=0.55&&fraction<=0.60);
 assert.equal(POS_PERIOD_OPTIONS.find(x=>x.value==='range')?.label,'Rentang tanggal');
 assert.deepEqual(range('2027-01-01',{mode:'range',start:'2026-12-28',end:'2027-01-01'}),['2026-12-28','2027-01-01']);
});
