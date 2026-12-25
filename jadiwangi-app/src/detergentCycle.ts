import type {LedgerEntry} from './finance';
const detergent=/\b(deterjen|detergen|detergent)\b/i;
const smallNumbers:Record<string,number>={satu:1,dua:2,tiga:3,empat:4,lima:5,enam:6,tujuh:7,delapan:8,sembilan:9,sepuluh:10};
export function hasDetergent(text:string){return detergent.test(text);}
export function parseJerrycans(text:string):number|null{
 const marker=text.match(/\[Jumlah jerigen: (\d+)\]/i);
 if(marker){const n=Number(marker[1]);return Number.isSafeInteger(n)&&n>0&&n<=10000?n:null;}
 const matches=[...text.toLowerCase().matchAll(/(?<![\d.,])\b([1-9]\d{0,2}(?:\.\d{3})+|\d+|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh)(?![\d.,])\s*(?:jirigen|jerigen|jerrycan|jerry\s+can)\b/g)];
 const values=matches.map(m=>smallNumbers[m[1]]??Number(m[1].replace(/\./g,''))).filter(n=>Number.isSafeInteger(n)&&n>0&&n<=10000);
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
 const n=smallNumbers[clean]??(/^(?:[1-9]\d{0,4}|[1-9]\d{0,2}(?:\.\d{3})+)$/.test(clean)?Number(clean.replace(/\./g,'')):NaN);
 return Number.isSafeInteger(n)&&n>0&&n<=10000?n:null;
}
export function withJerrycanNote(note:string,qty:number|null){return note.replace(/\s*\[Jumlah jerigen: [^\]]*\]/gi,'').trim().slice(0,450)+' [Jumlah jerigen: '+(qty===null?'belum diketahui':qty)+']';}


export type ActualVolume={washingKg:number;ironingKg:number;pcs:number};
export type MonthlyActual={volume:Partial<ActualVolume>|null;complete:boolean};
export type CycleActual={startDate:string;endDate:string;manualSegments:Record<string,Partial<ActualVolume>>;stockBeforeNext:number};
export type ActualSegment={key:string;start:string;end:string;month:string;volume:ActualVolume|null;automatic:boolean;auto:Partial<ActualVolume>};
const validVolume=(v:Partial<ActualVolume>|undefined|null):v is ActualVolume=>!!v&&typeof v.washingKg==="number"&&Number.isFinite(v.washingKg)&&v.washingKg>=0&&typeof v.ironingKg==="number"&&Number.isFinite(v.ironingKg)&&v.ironingKg>=0&&typeof v.pcs==="number"&&Number.isSafeInteger(v.pcs)&&v.pcs>=0;
export function cycleSegments(cycle:DetergentCycle,lookup:(month:string)=>MonthlyActual,actual?:CycleActual):ActualSegment[]{
 if(!cycle.end)return [];
 const result:ActualSegment[]=[];
 let start=cycle.date;
 while(start<cycle.end){
  const month=start.slice(0,7);const date=new Date(month+'-01T00:00:00Z');date.setUTCMonth(date.getUTCMonth()+1);
  const next=date.toISOString().slice(0,10),end:string=next<cycle.end?next:cycle.end,key=start+'|'+end;
  const m=lookup(month),fullMonth=start===month+'-01'&&end===next&&m.complete;
  const auto:Partial<ActualVolume>=fullMonth?m.volume??{}:{};const automatic=validVolume(auto);
  const merged={...(actual?.manualSegments?.[key]??{}),...auto};
  result.push({key,start,end,month,automatic,auto,volume:validVolume(merged)?merged:null});start=end;
 }
 return result;
}
export function resolveActualCycle(cycle:DetergentCycle,lookup:(month:string)=>MonthlyActual,actual?:CycleActual){
 const segments=cycleSegments(cycle,lookup,actual);
 const complete=segments.length>0&&segments.every(s=>s.volume!==null);
 const washingKg=complete?segments.reduce((n,s)=>n+s.volume!.washingKg,0):null;
 const ironingKg=complete?segments.reduce((n,s)=>n+s.volume!.ironingKg,0):null;
 const pcs=complete?segments.reduce((n,s)=>n+s.volume!.pcs,0):null;
 const kg=washingKg!==null&&ironingKg!==null?Math.max(washingKg,ironingKg):null;
 const stock=actual?.stockBeforeNext;
 const stockKnown=stock!==undefined&&Number.isFinite(stock)&&stock>=0&&stock<=10000;
 const cost=detergentCycleCost(cycle.amount,kg,pcs);
 return {segments,washingKg,ironingKg,kg,pcs,equivalent:cost.equivalent,stock:stockKnown?stock!:null,rate:complete&&stockKnown&&!cycle.mixed?cost.costPerEquivalent:null,missing:segments.filter(s=>s.volume===null).length};
}
export function purchaseFingerprint(rows:readonly LedgerEntry[]){
 const purchases=detergentPurchases(rows);
 if(!purchases.length)return 'no-purchase';
 // Deterministic fingerprint changes after any new purchase (including backdated ones).
 const value=purchases.map(g=>g.date+':'+g.amount+':'+g.details.map(r=>r.id).sort().join('|')).join(';');
 let hash=2166136261;
 for(let i=0;i<value.length;i++){hash=Math.imul(hash^value.charCodeAt(i),16777619);}
 return 'v2:'+purchases.reduce((n,g)=>n+g.details.length,0)+':'+(hash>>>0).toString(16);
}

// Monthly view uses only recorded purchase transactions, without cycle volume entries.
export function monthlyDetergentSummary(rows:readonly LedgerEntry[],month:string){
 const purchases=detergentPurchases(rows.filter(r=>r.business_date.slice(0,7)===month));
 return {amount:purchases.reduce((sum,p)=>sum+p.amount,0),
  jerrycans:purchases.some(p=>p.jerrycans===null)?null:purchases.reduce((sum,p)=>sum+(p.jerrycans??0),0),
  reorderStock:1 as const,mixed:purchases.some(p=>p.mixed)};
}
