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

export const serviceCategories=[
 {label:'Layanan Kiloan',category:'Kiloan',unit:'kg',speed:'regular',days:2},
 {label:'Bed Cover',category:'Bed Cover',unit:'pcs',speed:'regular',days:2},
 {label:'Selimut',category:'Selimut',unit:'pcs',speed:'regular',days:2},
 {label:'Bantal & Boneka',category:'Bantal & Boneka',unit:'pcs',speed:'standard',days:3},
 {label:'Atasan',category:'Satuan · Atasan',unit:'pcs',speed:'regular',days:2},
 {label:'Bawahan',category:'Satuan · Bawahan',unit:'pcs',speed:'regular',days:2},
 {label:'Ibadah',category:'Satuan · Ibadah',unit:'pcs',speed:'regular',days:2},
 {label:'Sepatu & Tas',category:'Sepatu & Tas',unit:'pcs',speed:'standard',days:3},
 {label:'Karpet & Gorden',category:'Karpet & Gorden',unit:'m',speed:'standard',days:3},
 {label:'Kasur',category:'Kasur',unit:'pcs',speed:'standard',days:3},
 {label:'Lantai',category:'Lantai',unit:'pcs',speed:'standard',days:3},
] as const;
export type ServiceCategory=typeof serviceCategories[number];
export type CatalogCreateDraft={requestId:string;category:string;name:string;price:string;expressPrice:string;days:string;process:'cks'|'lipat'|'setrika'};
export function catalogCreatePayload(d:CatalogCreateDraft,number:(s:string)=>number){
 const c=serviceCategories.find(x=>x.category===d.category),name=d.name.trim(),price=number(d.price),expressPrice=d.expressPrice.trim()?number(d.expressPrice):null,days=c?.speed==='regular'?2:number(d.days);
 if(!c||name.length<2||name.length>100||!Number.isSafeInteger(price)||price<=0||price>1e9||!Number.isInteger(days)||days<1||days>30||!['cks','lipat','setrika'].includes(d.process)||!(/^[0-9a-f-]{36}$/i.test(d.requestId)))throw Error('Lengkapi nama, harga, dan waktu pengerjaan yang valid.');
 if(expressPrice!==null&&(c.speed!=='regular'||!Number.isSafeInteger(expressPrice)||expressPrice<=0||expressPrice>1e9))throw Error('Harga Express tidak valid.');
 return {requestId:d.requestId,category:c.category,name,price,expressPrice,days,process:c.unit==='kg'?d.process:'cks',reason:'Tambah layanan melalui Jadiwangi App'};
}

/** An incorrect manual payment may be voided only by the Owner before production/closing. */
export function canVoidWrongPayment(order:CancellableOrder&{paymentSource?:string;isDraft?:boolean},role:string):boolean{
 return role==='owner'&&order.status==='RECEIVED'&&order.payment==='PAID'&&!order.isDraft
 && order.ownerInternal!==true&&(['cash','qris'].includes(order.method??''))
 && order.paymentSource!=='midtrans'&&Number.isSafeInteger(order.rowVersion)&&Number(order.rowVersion)>0;
}
