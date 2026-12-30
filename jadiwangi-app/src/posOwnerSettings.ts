export type CatalogTariff={
 code:string;category:string;item_name:string;unit:string;unit_price:number;speed:string;kind:string;
};
export type CatalogGroup={key:string;label:string;tariffs:CatalogTariff[]};
export type CatalogSection={key:'kiloan'|'satuan';label:string;groups:CatalogGroup[]};
const categoryOrder=['Bed Cover','Selimut','Bantal & Boneka','Atasan','Bawahan','Ibadah','Sepatu & Tas','Karpet & Gorden','Kasur','Lainnya','Tambahan'];
const normalize=(value:string)=>value.normalize('NFKC').toLocaleLowerCase('id-ID').trim();
export function catalogSpeed(speed:string){return ({regular:'Reguler',express:'Express',standard:'Standar',addon:'Tambahan'} as Record<string,string>)[speed]??speed;}
function categoryLabel(tariff:CatalogTariff){
 if(tariff.kind==='addon')return 'Tambahan';
 if(tariff.unit==='kg')return 'Layanan Kiloan';
 return tariff.category.replace(/^Satuan\s*·\s*/i,'').trim()||'Lainnya';
}
export function groupCatalog(catalog:readonly CatalogTariff[],query:string):CatalogSection[]{
 const terms=normalize(query).split(/\s+/).filter(Boolean);
 const sections:CatalogSection[]=[{key:'kiloan',label:'Kiloan',groups:[]},{key:'satuan',label:'Satuan (Premium Care)',groups:[]}];
 for(const tariff of catalog){
  const section=sections[tariff.unit==='kg'?0:1],label=categoryLabel(tariff);
  const searchable=normalize([section.label,label,tariff.category,tariff.item_name,tariff.code,catalogSpeed(tariff.speed),tariff.speed,tariff.unit].join(' '));
  if(!terms.every(term=>searchable.includes(term)))continue;
  let group=section.groups.find(g=>g.label===label);
  if(!group){group={key:section.key+'|'+label,label,tariffs:[]};section.groups.push(group);}
  group.tariffs.push(tariff);
 }
 for(const section of sections){
  const rank=(label:string)=>label==='Layanan Kiloan'?-1:categoryOrder.indexOf(label)<0?categoryOrder.length:categoryOrder.indexOf(label);
  section.groups.sort((a,b)=>rank(a.label)-rank(b.label)||a.label.localeCompare(b.label,'id'));
  for(const group of section.groups)group.tariffs.sort((a,b)=>a.item_name.localeCompare(b.item_name,'id')||({regular:0,express:1,standard:2,addon:3}[a.speed as 'regular'|'express'|'standard'|'addon']??4)-({regular:0,express:1,standard:2,addon:3}[b.speed as 'regular'|'express'|'standard'|'addon']??4)||a.code.localeCompare(b.code));
 }
 return sections.filter(s=>s.groups.length);
}
export type CancellableOrder={status?:string;payment?:string;rowVersion?:number;ownerInternal?:boolean;method?:string};
export function canCancelOrder(order:CancellableOrder,role:string):boolean{
 return ['owner','super_admin'].includes(role)
  && ['RECEIVED','IN_PROGRESS','READY'].includes(order.status??'')
  && ['UNPAID','EXPIRED','FAILED'].includes(order.payment??'')
  && order.ownerInternal!==true&&order.method!=='owner_internal'
  && Number.isSafeInteger(order.rowVersion)&&Number(order.rowVersion)>0;
}
export function orderPaymentLabel(order:CancellableOrder){
 return order.status==='CANCELLED'?'Dibatalkan':order.ownerInternal===true||order.method==='owner_internal'?'Lunas · Link Aja':order.payment==='PAID'?'Lunas':['UNPAID','EXPIRED','FAILED'].includes(order.payment??'')?'Belum Lunas':order.payment==='PENDING'?'Menunggu pembayaran':'Status pembayaran belum diketahui';
}
