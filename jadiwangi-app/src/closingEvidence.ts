export type ClosingExpense={id:string;outletId:string;note:string;amount:number;date:string;createdAt:string;evidence?:{storagePath?:string;expiresAt?:string;verified?:boolean}};
export function expensesForClosing(rows:readonly ClosingExpense[],outletId:string,day:string){
 return expensesForPeriod(rows,outletId,day,day);
}
export function evidenceAvailable(expense:ClosingExpense,now=Date.now()){
 const ev=expense.evidence;
 return !!ev?.storagePath&&ev.verified!==false&&!!ev.expiresAt&&Date.parse(ev.expiresAt)>now;
}

// POS expense dates are already normalized to Asia/Jakarta by the shared RPC.
// Only expense rows are supplied here; fund/top-up allocations are not expenses.
export function expensesForPeriod(rows:readonly ClosingExpense[],outletId:string,start:string,end:string){
 if(start>end)return [];
 const seen=new Set<string>();
 return rows.filter(row=>{
  if(row.outletId!==outletId||row.date<start||row.date>end||seen.has(row.id))return false;
  seen.add(row.id);return true;
 }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.id.localeCompare(b.id));
}
