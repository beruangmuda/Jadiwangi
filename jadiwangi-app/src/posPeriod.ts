import type {PosTransaction} from './liveReports.ts';
import {formatReportDate,shiftReportDate} from './expenseReport.ts';
export type PeriodMode='month'|'lastweek'|'week'|'today'|'yesterday'|'range';
export type PeriodSelection={mode:PeriodMode;start?:string;end?:string};
export type PosPeriod={outletId:string;start:string;end:string;checkedAt:string;offset:number;financial:{turnover:number;received:number;outstanding:number;cash:number;qris:number;pettySpent:number;payments:number};counts:{orders:number;kg:number;pcs:number;meters:number};transactions:PosTransaction[]};
export function resolvePosPeriod(today:string,selection:PeriodSelection){
 const monday=shiftReportDate(today,-((new Date(today+'T12:00:00Z').getUTCDay()+6)%7));
 let start=today.slice(0,7)+'-01',end=today;
 switch(selection.mode){case 'today':start=today;break;case 'yesterday':start=end=shiftReportDate(today,-1);break;case 'week':start=monday;break;case 'lastweek':start=shiftReportDate(monday,-7);end=shiftReportDate(monday,-1);break;case 'range':start=selection.start??start;end=selection.end??end;break;}
 return {start,end,label:start===end?formatReportDate(start):formatReportDate(start)+' – '+formatReportDate(end)};
}
