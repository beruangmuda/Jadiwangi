import type {LedgerEntry} from './finance';
const detergent=/\b(deterjen|detergen|detergent)\b/i;
const smallNumbers:Record<string,number>={satu:1,dua:2,tiga:3,empat:4,lima:5,enam:6,tujuh:7,delapan:8,sembilan:9,sepuluh:10};
export function hasDetergent(text:string){return detergent.test(text);}
export function parseJerrycans(text:string):number|null{
 const marker=text.match(/\[Jumlah jerigen: (\d+)\]/i);
 if(marker){const n=Number(marker[1]);return Number.isSafeInteger(n)&&n>0&&n<=10000?n:null;}
 const matches=[...text.toLowerCase().matchAll(/\b(\d+|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh)\s*(?:jirigen|jerigen|jerrycan|jerry\s+can)\b/g)];
 const values=matches.map(m=>smallNumbers[m[1]]??Number(m[1])).filter(n=>Number.isSafeInteger(n)&&n>0&&n<=10000);
 return values.length===1?values[0]:null;
}
export function isDetergentPurchase(row:Pick<LedgerEntry,'kind'|'category'|'note'>){
 const category=row.category.trim().toLowerCase();
 return row.kind==='expense'&&(hasDetergent(category)||['bahan laundry','operasional','lainnya'].includes(category)&&hasDetergent(row.note));
}
export type DetergentPurchase = {date:string;amount:number;jerrycans:number|null;details:LedgerEntry[];mixed:boolean};
export function detergentPurchases(rows:readonly LedgerEntry[]):DetergentPurchase[]{
 const unique=new Map(rows.filter(isDetergentPurchase).map(r=>[r.id,r]));
 const groups=new Map<string,DetergentPurchase>();
 for(const r of unique.values()){
  const qty=parseJerrycans(r.note);
  const g=groups.get(r.business_date)??{date:r.business_date,amount:0,jerrycans:0,details:[],mixed:false};
  g.amount+=r.amount;
  g.mixed||=/\b(dan|dengan|plus|serta|\+)\b.*\b(pewangi|plastik|pelicin|softener|parfum|pemutih)\b|\b(pewangi|plastik|pelicin|softener|parfum|pemutih)\b.*\b(dan|plus|serta)\b.*\b(deterjen|detergen|detergent)\b/i.test(r.note);
  g.jerrycans=g.jerrycans===null||qty===null?null:g.jerrycans+qty;
  g.details.push(r);groups.set(r.business_date,g);
 }
 return [...groups.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
export type DetergentCycle = DetergentPurchase & {end:string|null};
export function detergentCycles(rows:readonly LedgerEntry[]):DetergentCycle[]{
 const purchases=detergentPurchases(rows);
 return purchases.map((p,i)=>({...p,end:purchases[i+1]?.date??null}));
}
export function detergentCycleCost(amount:number,kg:number|null,pcs:number|null){
 const equivalent=kg!==null&&pcs!==null?kg+pcs:null;
 return {equivalent,costPerEquivalent:equivalent!==null&&equivalent>0?amount/equivalent:null};
}
export function parseJerrycanAnswer(text:string):number|null{
 const qty=parseJerrycans(text);
 if(qty!==null)return qty;
 const clean=text.trim().toLowerCase().replace(/[.!?]$/,'');
 const n=smallNumbers[clean]??(/^[1-9]\d{0,4}$/.test(clean)?Number(clean):NaN);
 return Number.isSafeInteger(n)&&n>0&&n<=10000?n:null;
}
export function withJerrycanNote(note:string,qty:number|null){return note.replace(/\s*\[Jumlah jerigen: [^\]]*\]/gi,'').trim().slice(0,450)+' [Jumlah jerigen: '+(qty===null?'belum diketahui':qty)+']';}

export type MonthVolume={kg:number|null;pcs:number|null;complete:boolean};
export type CycleSlice={month:string;days:number;kg:number|null;pcs:number|null;equivalent:number|null;complete:boolean};
export function estimateCycle(cycle:DetergentCycle,lookup:(month:string)=>MonthVolume){
 const slices:CycleSlice[]=[];
 if(!cycle.end)return {slices,kg:null,pcs:null,equivalent:null,rate:null,provisional:false};
 const day=(s:string)=>Date.parse(s+'T00:00:00Z')/86400000;
 let start=cycle.date;
 while(start<cycle.end){
  const month=start.slice(0,7);
  const nextDate=new Date(month+'-01T00:00:00Z');nextDate.setUTCMonth(nextDate.getUTCMonth()+1);
  const next=nextDate.toISOString().slice(0,10);
  const end=next<cycle.end?next:cycle.end;
  const days=day(end)-day(start),monthDays=day(next)-day(month+'-01');
  const v=lookup(month),kg=v.kg===null?null:v.kg*days/monthDays,pcs=v.pcs===null?null:v.pcs*days/monthDays;
  slices.push({month,days,kg,pcs,equivalent:kg!==null&&pcs!==null?kg+pcs:null,complete:v.complete});start=end;
 }
 const complete=slices.length>0&&slices.every(s=>s.equivalent!==null);
 const kg=complete?slices.reduce((n,s)=>n+s.kg!,0):null,pcs=complete?slices.reduce((n,s)=>n+s.pcs!,0):null;
 const estimated=detergentCycleCost(cycle.amount,kg,pcs);
 return {slices,kg,pcs,equivalent:estimated.equivalent,rate:cycle.mixed?null:estimated.costPerEquivalent,provisional:slices.some(s=>!s.complete)};
}
/** Replace purchase cost with consumption only where closed, estimable cycles cover the entire billing month. */
export function monthlyDetergentConsumption(cycles:DetergentCycle[],month:string,lookup:(month:string)=>MonthVolume){
 const start=month+'-01',date=new Date(start+'T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+1);const end=date.toISOString().slice(0,10);
 const relevant=cycles.filter(c=>c.date<end&&(c.end===null||c.end>start));
 let cursor=start,total=0,provisional=false;
 for(const c of relevant){
  if(c.date>cursor||!c.end)return {amount:null,provisional:false};
  const est=estimateCycle(c,lookup),slice=est.slices.find(s=>s.month===month);
  if(est.rate===null||!slice||slice.equivalent===null)return {amount:null,provisional:false};
  total+=est.rate*slice.equivalent;provisional||=est.provisional;
  if(c.end>cursor)cursor=c.end;
 }
 if(cursor<end)return {amount:null,provisional:false};
 return {amount:Math.round(total),provisional};
}

export const DETERGENT_REORDER_POINT=1;
export function forecastDetergentReorder(cycles:DetergentCycle[],today:string){
 const day=(s:string)=>Date.parse(s+'T00:00:00Z')/86400000;
 const now=day(today);
 const closed=cycles.filter(c=>c.end!==null&&c.end<=today&&c.jerrycans!==null&&c.jerrycans>0&&!c.mixed&&day(c.end)>day(c.date)).slice(-3);
 const current=cycles.findLast(c=>c.end===null&&c.date<=today);
 if(!current||current.jerrycans===null||!current.jerrycans||current.mixed||!closed.length)return null;
 const historicalDays=closed.reduce((n,c)=>n+day(c.end!)-day(c.date),0);
 const historicalQty=closed.reduce((n,c)=>n+c.jerrycans!,0);
 const dailyUse=historicalQty/historicalDays;
 if(!Number.isFinite(dailyUse)||dailyUse<=0)return null;
 const daysToThreshold=Math.max(1,Math.ceil(current.jerrycans/dailyUse));
 const reorderDay=day(current.date)+daysToThreshold;
 const remaining=Math.max(0,DETERGENT_REORDER_POINT+current.jerrycans-dailyUse*Math.max(0,now-day(current.date)));
 const remainingDays=reorderDay-now;
 return {currentDate:current.date,jerrycans:current.jerrycans,dailyUse,remaining,remainingDays,reorderDate:new Date(reorderDay*86400000).toISOString().slice(0,10),cyclesUsed:closed.length,needsOrder:remaining<=DETERGENT_REORDER_POINT||remainingDays<=0};
}
