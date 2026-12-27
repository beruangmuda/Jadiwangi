import type {PosTransaction} from './liveReports.ts';
import {formatReportDate,shiftReportDate} from './expenseReport.ts';
export type PeriodMode='month'|'lastweek'|'week'|'today'|'yesterday'|'range';
export const POS_PERIOD_OPTIONS:ReadonlyArray<{value:PeriodMode;label:string}>=[{value:'today',label:'Hari ini'},{value:'yesterday',label:'Kemarin'},{value:'week',label:'Minggu ini'},{value:'lastweek',label:'Minggu lalu'},{value:'month',label:'Bulan ini'},{value:'range',label:'Rentang tanggal'}];
export type PaymentFilter='all'|'cash'|'qris';
export type PosReportKind='finance'|'transactions'|'income';
// Only the dedicated finance report has both controls. Its single-row
// columns flex to the available card width, with extra room for the period.
export const POS_REPORT_FILTER_FLEX={period:1.35,payment:1} as const;
export function posReportFilters(kind:PosReportKind){
 return {period:kind!=='income',payment:kind!=='transactions',inline:kind==='finance'};
}

export const POS_PAYMENT_OPTIONS:ReadonlyArray<{value:PaymentFilter;label:string}>=[{value:'all',label:'Semua'},{value:'cash',label:'Cash'},{value:'qris',label:'QRIS'}];
export type PeriodSelection={mode:PeriodMode;start?:string;end?:string};
export type PosPeriod={outletId:string;start:string;end:string;checkedAt:string;offset:number;financial:{turnover:number;received:number;outstanding:number;cash:number;qris:number;pettySpent:number;payments:number;ownerInternalCount?:number;ownerInternalValue?:number};counts:{orders:number;kg:number;pcs:number;meters:number};transactions:PosTransaction[];financeTransactions?:PosTransaction[];financeTransactionCount?:number;paymentMethod?:PaymentFilter};
export function resolvePosPeriod(today:string,selection:PeriodSelection){
 const monday=shiftReportDate(today,-((new Date(today+'T12:00:00Z').getUTCDay()+6)%7));
 let start=today.slice(0,7)+'-01',end=today;
 switch(selection.mode){case 'today':start=today;break;case 'yesterday':start=end=shiftReportDate(today,-1);break;case 'week':start=monday;break;case 'lastweek':start=shiftReportDate(monday,-7);end=shiftReportDate(monday,-1);break;case 'range':start=selection.start??start;end=selection.end??end;break;}
 return {start,end,label:start===end?formatReportDate(start):formatReportDate(start)+' – '+formatReportDate(end)};
}
