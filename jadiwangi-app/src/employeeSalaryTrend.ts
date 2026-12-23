import type {Book} from './data';

export const normalizeEmployee=(name:string)=>name.trim().toLowerCase().replace(/\s+/g,' ');

export function employeeTrendOptions(book:Book) {
  const employees=new Map<string,string>();
  // Prefer profile spelling, while still including employees in historic slips.
  for (const row of [...book.archives,...book.payroll]) {
    const key=normalizeEmployee(row.employee);
    if(key) employees.set(key,row.employee.trim());
  }
  for(const profile of book.profiles??[]) {
    const key=normalizeEmployee(profile.name);
    if(key) employees.set(key,profile.name.trim());
  }
  return [...employees].sort((a,b)=>a[1].localeCompare(b[1],'id')).map(([value,label])=>({value,label}));
}

export type SalaryTrendMonth={month:string;net:number|null;change:number|null;percent:number|null};
export function employeeSalaryTrend(book:Book,year:number,employee:string):SalaryTrendMonth[]{
  const key=normalizeEmployee(employee),values=new Map<string,number>();
  for(const record of book.archives) if(normalizeEmployee(record.employee)===key&&Number.isFinite(record.net)) values.set(record.month,record.net);
  // A current slip replaces the same employee-month archived record.
  for(const record of book.payroll) if(normalizeEmployee(record.employee)===key){
    const net=record.baseSalary+record.allowance+record.meal+record.ironing+record.washing+(record.washingPiecesPay??0)+record.delivery-record.cashAdvance-(record.lateDeduction??0);
    if(Number.isFinite(net)) values.set(record.month,net);
    else values.delete(record.month);
  }
  let previous=values.get((year-1)+'-12')??null;
  return Array.from({length:12},(_,i)=>{
    const month=year+'-'+String(i+1).padStart(2,'0'),net=values.get(month)??null;
    const change=previous!==null&&net!==null?net-previous:null;
    const percent=previous!==null&&previous>0&&change!==null?change/previous*100:null;
    previous=net;
    return {month,net,change,percent};
  });
}
