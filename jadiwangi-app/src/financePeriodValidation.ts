import {financeNoteCount,type FinancePaymentFilter,type PosPeriod} from './posPeriod.ts';
const count=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
export function validateFinancePeriod(raw:unknown,outlet:string,start:string,end:string,offset:number,method:FinancePaymentFilter):PosPeriod{
 const v=raw as PosPeriod;
 const f=v?.financial;
 if(!v||v.outletId!==outlet||v.start!==start||v.end!==end||v.offset!==offset||v.paymentMethod!==method||
 !f||!v.counts||!Array.isArray(v.transactions)||!Array.isArray(v.financeTransactions)||v.financeTransactions.length>25||
 ![f.turnover,f.received,f.cash,f.qris,f.outstanding,f.pettySpent,f.payments,f.cashCount,f.qrisCount,f.pettyCount,f.ownerInternalCount,f.ownerInternalValue,v.financeTransactionCount].every(count)||
 f.received!==f.cash+f.qris||f.payments!==f.cashCount!+f.qrisCount!||v.financeTransactionCount!==financeNoteCount(f,method)||
 v.financeTransactions.some(o=>o.payment!=='PAID'||!['cash','qris','owner_internal'].includes(o.method??'')||(method!=='all'&&o.method!==method)||
 (o.method==='owner_internal'?(o.ownerInternal!==true||o.orderInPeriod!==true):o.paidInPeriod!==true)))
  throw Error('Laporan pembayaran POS belum valid.');
 return v;
}
