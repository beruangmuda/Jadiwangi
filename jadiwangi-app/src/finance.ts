export type Outlet={id:string;name:string};
export type LedgerDraft={client_id:string;business_date:string;kind:'income'|'expense';category:string;amount:number;method:'cash'|'qris'|'transfer'|'other';note:string};
export type LedgerEntry=LedgerDraft&{id:string};
export function jakartaDate(date=new Date()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');}
export function totalLedger(rows:LedgerEntry[]){const income=rows.filter(r=>r.kind==='income').reduce((sum,r)=>sum+r.amount,0),expense=rows.filter(r=>r.kind==='expense').reduce((sum,r)=>sum+r.amount,0);return {income,expense,net:income-expense};}
export function parseAmount(v:string):number|null{const s=v.trim();if(!/^(?:[0-9]+|[1-9][0-9]{0,2}(?:\.[0-9]{3})+)$/.test(s))return null;const n=Number(s.replace(/\./g,''));return Number.isSafeInteger(n)&&n>0?n:null;}
export function exampleLedger():LedgerEntry[]{const d=jakartaDate();return [
{id:'demo-1',client_id:'demo-1',business_date:d,kind:'income',category:'Laundry kiloan',amount:180000,method:'qris',note:'Contoh transaksi'},
{id:'demo-2',client_id:'demo-2',business_date:d,kind:'income',category:'Laundry satuan',amount:95000,method:'cash',note:''},
{id:'demo-3',client_id:'demo-3',business_date:d,kind:'expense',category:'Detergen',amount:45000,method:'other',note:'Contoh pembelian detergen [Jumlah jerigen: 1]'},
{id:'demo-4',client_id:'demo-4',business_date:d,kind:'income',category:'Laundry kiloan',amount:120000,method:'transfer',note:''},
];}
