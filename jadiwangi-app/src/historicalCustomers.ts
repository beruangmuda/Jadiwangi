export type HistoricalCustomerMonth={month:string;rows:number;transactions:number;nominal:number;recordedTurnover:number|null;difference:number|null};
export type HistoricalCustomerName={name:string;transactions:number;nominal:number;activeMonths:number;ambiguousSameMonth:boolean};
export type HistoricalCustomerSummary={outletId:string;start:string;end:string;source:'legacy_monthly_customer_aggregate';identityBasis:'reported_name';reportedMonths:number;rowCount:number;transactionCount:number;nominalTotal:number;distinctReportedNames:number;repeatReportedNames:number;months:HistoricalCustomerMonth[];topNames:HistoricalCustomerName[]};
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const num=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const signed=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v);
const month=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
const fail=():never=>{throw Error('Data histori pelanggan belum valid.')};
export function historicalCustomerRange(selectedMonth:string,year:number,todayMonth:string,mode:'month'|'year'){
 if(mode==='month')return {start:selectedMonth,end:selectedMonth};
 return {start:year+'-01',end:year===Number(todayMonth.slice(0,4))?todayMonth:year+'-12'};
}
export function validateHistoricalCustomers(v:unknown,outletId:string,start:string,end:string):HistoricalCustomerSummary{
 if(!rec(v)||v.outletId!==outletId||v.start!==start||v.end!==end||!month(start)||!month(end)||start>end||v.source!=='legacy_monthly_customer_aggregate'||v.identityBasis!=='reported_name'||
 !num(v.reportedMonths)||!num(v.rowCount)||!num(v.transactionCount)||!num(v.nominalTotal)||!num(v.distinctReportedNames)||!num(v.repeatReportedNames)||v.repeatReportedNames>v.distinctReportedNames||!Array.isArray(v.months)||!Array.isArray(v.topNames))return fail();
 const months=v.months.map((m):HistoricalCustomerMonth=>{
  if(!rec(m)||!month(m.month)||m.month<start||m.month>end||!num(m.rows)||!num(m.transactions)||!num(m.nominal)||!(m.recordedTurnover===null||num(m.recordedTurnover))||!(m.difference===null||signed(m.difference)))return fail();
  return {month:m.month,rows:m.rows,transactions:m.transactions,nominal:m.nominal,recordedTurnover:m.recordedTurnover,difference:m.difference};
 });
 const topNames=v.topNames.map((n):HistoricalCustomerName=>{
  if(!rec(n)||typeof n.name!=='string'||!n.name.trim()||!num(n.transactions)||!num(n.nominal)||!num(n.activeMonths)||n.activeMonths<1||typeof n.ambiguousSameMonth!=='boolean')return fail();
  return {name:n.name,transactions:n.transactions,nominal:n.nominal,activeMonths:n.activeMonths,ambiguousSameMonth:n.ambiguousSameMonth};
 });
 if(new Set(months.map(m=>m.month)).size!==months.length||months.length!==v.reportedMonths||months.reduce((s,m)=>s+m.rows,0)!==v.rowCount||months.reduce((s,m)=>s+m.transactions,0)!==v.transactionCount||months.reduce((s,m)=>s+m.nominal,0)!==v.nominalTotal||topNames.length>v.distinctReportedNames||topNames.some(n=>n.activeMonths>(v.reportedMonths as number)))return fail();
 if(v.reportedMonths===0&&(v.rowCount!==0||v.distinctReportedNames!==0||topNames.length!==0))return fail();
 return {outletId,start,end,source:'legacy_monthly_customer_aggregate',identityBasis:'reported_name',reportedMonths:v.reportedMonths,rowCount:v.rowCount,transactionCount:v.transactionCount,nominalTotal:v.nominalTotal,distinctReportedNames:v.distinctReportedNames,repeatReportedNames:v.repeatReportedNames,months,topNames};
}
