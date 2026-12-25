export type ClosingExpense={id:string;outletId:string;note:string;amount:number;date:string;createdAt:string;evidence?:{storagePath?:string;expiresAt?:string;verified?:boolean}};
export function expensesForClosing(rows:readonly ClosingExpense[],outletId:string,day:string){
 return rows.filter(row=>row.outletId===outletId&&row.date===day).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.id.localeCompare(b.id));
}
export function evidenceAvailable(expense:ClosingExpense,now=Date.now()){
 const ev=expense.evidence;
 return !!ev?.storagePath&&ev.verified!==false&&!!ev.expiresAt&&Date.parse(ev.expiresAt)>now;
}
