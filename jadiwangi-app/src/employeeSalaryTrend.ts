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

// A signed, zero-based chart; missing months are never rendered as zero.
export function salaryChartGeometry(rows:readonly SalaryTrendMonth[],height:number){
 const values=rows.flatMap(r=>r.net===null?[]:[r.net]);
 const high=Math.max(0,...values),low=Math.min(0,...values),span=high-low;
 const y=(n:number)=>span===0?height:Math.max(0,Math.min(height,(high-n)/span*height));
 const zero=y(0);
 const ticks=span===0?[{value:0,y:zero}]:[high,Math.round((high+low)/2),low].filter((v,i,a)=>a.indexOf(v)===i).map(value=>({value,y:y(value)}));
 return {zero,ticks,bars:rows.map(r=>{
  if(r.net===null)return null;
  const point=y(r.net),length=Math.max(2,Math.abs(point-zero)),top=Math.min(point,zero);
  return {top:Math.max(0,Math.min(height-length,top)),height:length};
 })};
}
