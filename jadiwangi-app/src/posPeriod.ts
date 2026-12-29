import type {PosTransaction} from './liveReports.ts';
import {formatReportDate,shiftReportDate} from './expenseReport.ts';
export type PeriodMode='month'|'lastweek'|'week'|'today'|'yesterday'|'range';
export const POS_PERIOD_OPTIONS:ReadonlyArray<{value:PeriodMode;label:string}>=[{value:'today',label:'Hari ini'},{value:'yesterday',label:'Kemarin'},{value:'week',label:'Minggu ini'},{value:'lastweek',label:'Minggu lalu'},{value:'month',label:'Bulan ini'},{value:'range',label:'Rentang tanggal'}];
export type PaymentFilter='all'|'cash'|'qris';
export type FinancePaymentFilter=PaymentFilter|'owner_internal';
export const FINANCE_PAYMENT_OPTIONS:ReadonlyArray<{value:FinancePaymentFilter;label:string}>=[{value:'all',label:'Semua'},{value:'qris',label:'QRIS'},{value:'cash',label:'Tunai'},{value:'owner_internal',label:'Link Aja'}];
export type PosReportKind='finance'|'transactions'|'income';
// Dedicated finance shows the period first, then summaries and four payment tabs.
export const POS_REPORT_FILTER_FLEX={period:1.35,payment:1} as const;
export function posReportFilters(kind:PosReportKind){
 return {period:kind!=='income',payment:kind!=='transactions',inline:false};
}

export const POS_PAYMENT_OPTIONS:ReadonlyArray<{value:PaymentFilter;label:string}>=[{value:'all',label:'Semua'},{value:'cash',label:'Cash'},{value:'qris',label:'QRIS'}];
export type PeriodSelection={mode:PeriodMode;start?:string;end?:string};
export type PosPeriod={outletId:string;start:string;end:string;checkedAt:string;offset:number;financial:{turnover:number;received:number;outstanding:number;cash:number;qris:number;pettySpent:number;payments:number;ownerInternalCount?:number;ownerInternalValue?:number;cashCount?:number;qrisCount?:number;pettyCount?:number};counts:{orders:number;kg:number;pcs:number;meters:number};transactions:PosTransaction[];financeTransactions?:PosTransaction[];financeTransactionCount?:number;paymentMethod?:FinancePaymentFilter;unifiedRows?:import('./unifiedPeriod').UnifiedRow[];unifiedNoteCount?:number;archiveCount?:number;archivePaid?:number;withheldArchive?:number};
export function resolvePosPeriod(today:string,selection:PeriodSelection){
 const monday=shiftReportDate(today,-((new Date(today+'T12:00:00Z').getUTCDay()+6)%7));
 let start=today.slice(0,7)+'-01',end=today;
 switch(selection.mode){case 'today':start=today;break;case 'yesterday':start=end=shiftReportDate(today,-1);break;case 'week':start=monday;break;case 'lastweek':start=shiftReportDate(monday,-7);end=shiftReportDate(monday,-1);break;case 'range':start=selection.start??start;end=selection.end??end;break;}
 return {start,end,label:start===end?formatReportDate(start):formatReportDate(start)+' – '+formatReportDate(end)};
}

// The method selector changes the receipt list, never the period-wide totals.
export function financeNoteCount(f:PosPeriod['financial'],method:FinancePaymentFilter){
 return method==='qris'?f.qrisCount??0:method==='cash'?f.cashCount??0:method==='owner_internal'?f.ownerInternalCount??0:f.payments+(f.ownerInternalCount??0);
}
