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

test('Finance has both filters with period above the summary and method tabs below',()=>{
 assert.deepEqual(posReportFilters('finance'),{period:true,payment:true,inline:false});
 assert.deepEqual(posReportFilters('transactions'),{period:true,payment:false,inline:false});
 assert.deepEqual(posReportFilters('income'),{period:false,payment:true,inline:false});
 const fraction=POS_REPORT_FILTER_FLEX.period/(POS_REPORT_FILTER_FLEX.period+POS_REPORT_FILTER_FLEX.payment);
 assert.ok(fraction>=0.55&&fraction<=0.60);
 assert.equal(POS_PERIOD_OPTIONS.find(x=>x.value==='range')?.label,'Rentang tanggal');
 assert.deepEqual(range('2027-01-01',{mode:'range',start:'2026-12-28',end:'2027-01-01'}),['2026-12-28','2027-01-01']);
});

import {FINANCE_PAYMENT_OPTIONS,financeNoteCount} from '../src/posPeriod.ts';
import {validateFinancePeriod} from '../src/financePeriodValidation.ts';
const finance={turnover:575000,received:425000,cash:110000,qris:315000,pettySpent:37000,outstanding:150000,payments:4,ownerInternalCount:1,ownerInternalValue:52500,cashCount:1,qrisCount:3,pettyCount:2};
test('dedicated finance includes Link Aja only in notes and preserves the period-wide totals',()=>{
 assert.deepEqual(FINANCE_PAYMENT_OPTIONS.map(x=>x.label),['Semua','QRIS','Tunai','Link Aja']);
 assert.deepEqual(FINANCE_PAYMENT_OPTIONS.map(x=>financeNoteCount(finance,x.value)),[5,3,1,1]);
 assert.equal(finance.received,finance.cash+finance.qris);
 const base={outletId:'pul',start:'2026-12-29',end:'2026-12-29',offset:0,paymentMethod:'owner_internal',checkedAt:'2026-12-29T09:00Z',financial:finance,counts:{orders:7,kg:35,pcs:1,meters:0},transactions:[],financeTransactionCount:1,financeTransactions:[{id:'owner',method:'owner_internal',payment:'PAID',ownerInternal:true,orderInPeriod:true,paidInPeriod:false}]};
 assert.equal(validateFinancePeriod(base,'pul','2026-12-29','2026-12-29',0,'owner_internal').financial.received,425000);
 assert.throws(()=>validateFinancePeriod({...base,financial:{...finance,received:477500}},'pul','2026-12-29','2026-12-29',0,'owner_internal'));
 assert.throws(()=>validateFinancePeriod({...base,financeTransactions:[{...base.financeTransactions[0],ownerInternal:false}]},'pul','2026-12-29','2026-12-29',0,'owner_internal'));
 assert.throws(()=>validateFinancePeriod(base,'other','2026-12-29','2026-12-29',0,'owner_internal'));
});
