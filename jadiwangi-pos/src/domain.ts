import {renderNotification,type NotificationSettings} from './waMessageTemplates.ts';
import {pulomasCatalog} from './pulomasCatalog.ts';
export const categories=['Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print','Air PAM','Listrik PLN','Wifi','Petty Cash','Kasbon'] as const;
export type Category=typeof categories[number];
export type Outlet={id:string;name:string;code:string};
export const outlets:Outlet[]=[{id:'pulomas-demo',name:'Pulomas',code:'JWPUL'},{id:'kalimulya-demo',name:'Kalimulya',code:'JWKAL'},{id:'ujungberung-demo',name:'Ujungberung',code:'JWUBE'}];
export type Service={id:string;name:string;item:string;group:string;unit:'kg'|'pcs'|'m';price:number;min:number;minutes:number;speed:'regular'|'express'|'standard'};
export const services:Service[]=pulomasCatalog.filter(x=>x.kind==='service').map(x=>({id:x.code,name:(['Bed Cover','Selimut'].includes(x.group)?x.group+' ':'')+x.item+(x.speed==='express'?' · Express 6 Jam':x.speed==='regular'?' · Regular':''),item:x.item,group:x.group,unit:x.unit,price:x.price,min:x.min??0,minutes:x.minutes!,speed:x.speed as Service['speed']}));
export const servicesForOutlet=(outletId:string)=>outletId===outlets[0].id?services:[];
export const dettolFor=(service:Service)=>service.group==='Karpet & Gorden'?undefined:service.unit==='kg'?pulomasCatalog.find(x=>x.code==='dettol-kg'):pulomasCatalog.find(x=>x.code==='dettol-premium');
export const softenerFor=(service:Service)=>service.group==='Karpet & Gorden'?undefined:service.unit==='kg'?pulomasCatalog.find(x=>x.code==='softener-kg'):pulomasCatalog.find(x=>x.code==='softener-premium');
export type Item={serviceId:string;name:string;unit:'kg'|'pcs'|'m';actual:number;billable:number;price:number;subtotal:number;minutes:number;speed?:Service['speed'];dettol?:boolean;addonPrice?:number;softener?:boolean;softenerPrice?:number};
export type OrderStatus='RECEIVED'|'IN_PROGRESS'|'READY'|'HANDED_OVER'|'CANCELLED';
export type PaymentStatus='UNPAID'|'PENDING'|'PAID'|'EXPIRED'|'FAILED';
export type Evidence={uri:string;capturedAt:string;expiresAt:string;verified:boolean};
export type Notice={event:'receipt'|'ready'|'completion'|'followup';state:'queued'|'skipped'|'preview'|'opened';at:string};
export const deliveryOptions=[{id:'none',label:'Tanpa ongkir',fee:0},{id:'pickup',label:'Jemput',fee:5000},{id:'delivery',label:'Antar',fee:5000},{id:'roundtrip',label:'Antar Jemput',fee:10000}] as const;
export type DeliveryMode=typeof deliveryOptions[number]['id'];
export function deliveryOption(mode:DeliveryMode='none'){const option=deliveryOptions.find(x=>x.id===mode);if(!option)throw Error('Pilihan ongkir tidak valid.');return option}
export type ProductionStage='WASHING'|'DRYER'|'IRON_QUEUE'|'PACKING'|'READY';
export const productionLabels:Record<ProductionStage,string>={WASHING:'Dicuci',DRYER:'Pengering',IRON_QUEUE:'Antrian Setrika',PACKING:'Packing',READY:'Siap di Ambil / di Antar'};
const allStages:ProductionStage[]=['WASHING','DRYER','IRON_QUEUE','PACKING','READY'];
export type StageEvent={stage:ProductionStage;at:string;worker?:string};
export type ReceiptIdentity={phone?:string;address?:string;terms?:string};
export type MessageSettings=NotificationSettings&{reviewUrl?:string;promoEnabled?:boolean;promoText?:string;ownerPhone?:string};
export type Order={ironingWorker?:string;ironingStartedAt?:string;handedBy?:string;isDraft?:boolean;rowVersion?:number;paymentSource?:'qris_static'|'midtrans';ownerInternal?:boolean;loyal?:boolean;lifetimePaid?:number;cashReceived?:number;receiptIdentity?:ReceiptIdentity;messageSettings?:MessageSettings;marketingConsent?:boolean;id:string;outletId:string;number:string;customer:string;phone:string;consent:boolean;items:Item[];total:number;createdAt:string;dueAt:string;status:OrderStatus;payment:PaymentStatus;method:'cash'|'qris'|'owner_internal'|null;paidAt?:string;evidence?:Evidence;notices:Notice[];notes:string;shiftId?:string;readyAt?:string;handedAt?:string;deliveryMode?:DeliveryMode;shippingFee?:number;deliveryRadiusConfirmed?:boolean;paymentDeferred?:boolean;stage?:ProductionStage;stageHistory?:StageEvent[]};
export const requiresDeliveryNotice=(order:Pick<Order,'deliveryMode'>)=>order.deliveryMode==='pickup'||order.deliveryMode==='delivery'||order.deliveryMode==='roundtrip';
export const readyStageLabel=(order:Pick<Order,'deliveryMode'>)=>requiresDeliveryNotice(order)?'Siap Diantar':'Siap Diambil';
export type Expense={id:string;outletId:string;category:Category;amount:number;vendor?:string;note:string;createdAt:string;date:string;evidence:Evidence;status:'SUBMITTED'|'APPROVED'|'NEEDS_REVISION';quantity?:number;unit?:string};
export type Fund={id:string;outletId:string;amount:number;source:'external'|'drawer';at:string;shiftId?:string};
export type Shift={id:string;outletId:string;openedAt:string;opening:number;closedAt?:string;counted?:number;expected?:number;variance?:number;reason?:string};
export type Book={currentWorker?:string;orders:Order[];checkoutDrafts?:Order[];expenses:Expense[];funds:Fund[];shifts:Shift[];closings?:DailyClosing[]};
export const emptyBook:Book={orders:[],expenses:[],funds:[],shifts:[],closings:[]};
export const rupiah=(n:number)=>'Rp'+Math.round(n).toLocaleString('id-ID');
// WIB is UTC+07:00, with no daylight-saving change. ISO output is independent of the device's locale and time zone.
const WIB_OFFSET_MS=7*60*60*1000, DAY_MS=24*60*60*1000;
export const localDay=(s:string|Date=new Date())=>new Date(new Date(s).getTime()+WIB_OFFSET_MS).toISOString().slice(0,10);
export function millisecondsUntilWibMidnight(s:string|Date=new Date()){
 const shifted=new Date(s).getTime()+WIB_OFFSET_MS;
 return DAY_MS-((shifted%DAY_MS+DAY_MS)%DAY_MS);
}
export const fmtDate=(s:string)=>new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(s));
export function expiry(at:string){const d=new Date(at),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+2);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.toISOString()}
export function phoneNumber(input:string){let s=input.replace(/[^0-9]/g,'');if(s.startsWith('0'))s='62'+s.slice(1);if(!s)return '';if(!/^628\d{7,12}$/.test(s))throw Error('Nomor WhatsApp tidak valid.');return s}
export function priceItem(service:Service,quantity:number,dettol=false,softener=false):Item {
 if(!Number.isFinite(quantity)||quantity<=0||quantity>10000||service.unit==='pcs'&&!Number.isInteger(quantity))throw Error('Jumlah tidak valid.');
 const actual=Math.round(quantity*1000)/1000;if(actual<=0)throw Error('Jumlah minimal 0,001.');
 const billable=Math.max(actual,service.min);const addon=dettol?dettolFor(service):undefined, soft=softener?softenerFor(service):undefined;
 if(dettol&&!addon)throw Error('Dettol tidak tersedia untuk layanan ini.');
 if(softener&&!soft)throw Error('Softener tidak tersedia untuk layanan ini.');
 return {serviceId:service.id,name:service.name,unit:service.unit,actual,billable,price:service.price,subtotal:Math.round((service.price+(addon?.price??0)+(soft?.price??0))*billable),minutes:service.minutes,speed:service.speed,dettol:!!addon,addonPrice:addon?.price,softener:!!soft,softenerPrice:soft?.price};
}
export function addCatalogItem(items:Item[],service:Service,quantity:number,dettol=false,softener=false):Item[]{
 priceItem(service,quantity,dettol,softener);
 const existing=items.find(x=>x.serviceId===service.id);
 if(existing&&(!!existing.dettol!==dettol||!!existing.softener!==softener))throw Error('Hapus rincian layanan yang sama sebelum mengubah pilihan tambahan.');
 const item=priceItem(service,quantity+(existing?.actual??0),dettol,softener);
 return [...items.filter(x=>x.serviceId!==service.id),item];
}
export function totalOf(items:Item[]){return items.reduce((s,i)=>s+i.subtotal,0)}
export function activeShift(b:Book,outletId:string){return b.shifts.find(s=>s.outletId===outletId&&!s.closedAt)}
export function nextReceiptNumber(b:Book,outlet:Outlet,at:string):string {
 const day=localDay(at),compact=day.replace(/-/g,'');
 const sameDay=b.orders.filter(o=>o.outletId===outlet.id&&localDay(o.createdAt)===day);
 // Keep the previous day's numbers and preserve all old (hyphenated) receipts.
 // Count and max protect against skipped/cancelled numbers in the stored preview.
 const maxSeq=sameDay.reduce((max,o)=>{
  const match=o.number.match(/(?:\/|-)(\d+)$/);
  const seq=match?Number(match[1]):0;
  return Number.isSafeInteger(seq)?Math.max(max,seq):max;
 },sameDay.length);
 return `${outlet.code}/${compact}/${String(maxSeq+1).padStart(3,'0')}`;
}
export function nextOrder(b:Book,outlet:Outlet,customer:string,phone:string,consent:boolean,items:Item[],notes:string,id:string,at:string,deliveryMode:DeliveryMode='none'):Order {const option=deliveryOption(deliveryMode);if(!customer.trim())throw Error('Masukkan nama pelanggan.');if(!items.length)throw Error('Tambahkan layanan.');if(consent&&!phone)throw Error('Nomor WhatsApp diperlukan untuk notifikasi.');const normal=phoneNumber(phone);return {id,outletId:outlet.id,number:nextReceiptNumber(b,outlet,at),customer:customer.trim(),phone:normal,consent,items,total:totalOf(items)+option.fee,deliveryMode:option.id,shippingFee:option.fee,deliveryRadiusConfirmed:option.id!=='none',createdAt:at,dueAt:new Date(new Date(at).getTime()+Math.max(...items.map(i=>i.minutes))*60000).toISOString(),status:'RECEIVED',payment:'UNPAID',method:null,notices:[],notes}}
// The broad order status remains stable for queue and report filters; stage shows operational progress.
export function productionRoute(order:Pick<Order,'items'>):ProductionStage[]{
 const isIronOnly=(i:Item)=>i.serviceId.startsWith('setrika-')||i.serviceId==='setrika';
 const isFoldOnly=(i:Item)=>i.serviceId.startsWith('lipat-')||i.serviceId==='lipat';
 const needsWash=order.items.some(i=>!isIronOnly(i)),needsIron=order.items.some(i=>!isFoldOnly(i));
 return allStages.filter(stage=>stage==='WASHING'||stage==='DRYER'?needsWash:stage==='IRON_QUEUE'?needsIron:true);
}
export function currentProductionStage(order:Order):ProductionStage|undefined{
 if(order.status==='READY'||order.status==='HANDED_OVER')return 'READY';
 if(order.status==='IN_PROGRESS')return order.stage??productionRoute(order)[0];
 return undefined;
}
export function nextProductionStage(order:Order):ProductionStage|undefined{
 if(order.isDraft)return undefined;
 if(order.status==='RECEIVED')return productionRoute(order)[0];
 if(order.status!=='IN_PROGRESS')return undefined;
 const route=productionRoute(order);return route[route.indexOf(currentProductionStage(order)!)+1];
}
export function stageLabel(order:Order):string{if(order.status==='RECEIVED')return 'Baru';if(order.status==='HANDED_OVER')return 'Selesai';if(order.status==='CANCELLED')return 'Batal';if(order.status==='READY')return readyStageLabel(order);return order.stage==='IRON_QUEUE'&&order.ironingWorker?'Sedang disetrika':productionLabels[currentProductionStage(order)??'READY'];}
export function advanceProduction(order:Order,at:string,evidence?:Evidence):Order{
 const next=nextProductionStage(order);if(!next)throw Error('Order tidak dapat dilanjutkan.');
 if(next==='READY'){if(currentProductionStage(order)!=='PACKING')throw Error('Tahap Packing belum selesai.');return {...order,status:'READY',stage:'READY',stageHistory:[...(order.stageHistory??[]),{stage:'READY',at}],readyAt:at,notices:order.notices.some(n=>n.event==='ready')?order.notices:[...order.notices,{event:'ready',state:order.consent&&order.phone?'preview':'skipped',at}]}}
 return {...order,status:'IN_PROGRESS',stage:next,stageHistory:[...(order.stageHistory??[]),{stage:next,at}]};
}
export function advanceOrder(order:Order,next:OrderStatus,at:string,evidence?:Evidence):Order{
 if(order.status==='RECEIVED'&&next==='IN_PROGRESS')return advanceProduction(order,at);
 if(order.status==='IN_PROGRESS'&&next==='READY'&&nextProductionStage(order)==='READY')return advanceProduction(order,at,evidence);
 if(order.status==='READY'&&next==='HANDED_OVER'){if(order.payment!=='PAID')throw Error('Order belum lunas.');return {...order,status:next,handedAt:at}}
 throw Error('Perubahan status tidak valid.');
}
export const isOwnerInternalOrder=(order:Pick<Order,'ownerInternal'|'method'>)=>order.ownerInternal===true||order.method==='owner_internal';
export const isOwnerInternalDraft=(order:Order)=>order.isDraft===true&&order.ownerInternal===true;
export function paymentMethodLabel(method:Order['method']){return method==='owner_internal'?'Link Aja':method==='qris'?'QRIS':method==='cash'?'Tunai':'';}
export function ownerInternalFinalizePayload(order:Order){
 if(!isOwnerInternalDraft(order)||order.status!=='RECEIVED'||!['UNPAID','FAILED','EXPIRED'].includes(order.payment)||!Number.isSafeInteger(order.rowVersion))throw Error('Pembayaran Link Aja belum tersedia untuk nota ini. Muat ulang nota.');
 return {id:order.id,rowVersion:order.rowVersion,mode:'owner_internal' as const};
}
// The server alone validates the configured customer and commits the paid order.
export async function finalizeOwnerInternalDraft(order:Order,submit:(payload:ReturnType<typeof ownerInternalFinalizePayload>)=>Promise<unknown>):Promise<Order>{
 const result=await submit(ownerInternalFinalizePayload(order)) as Order|undefined|null;
 if(!result||result.id!==order.id||result.outletId!==order.outletId||result.isDraft||typeof result.number!=='string'||!result.number||result.number==='Draft pembayaran'||result.ownerInternal!==true||result.payment!=='PAID'||result.method!=='owner_internal'||result.paymentDeferred===true||!result.paidAt||!Number.isFinite(Date.parse(result.paidAt))||result.cashReceived!=null||result.evidence!=null)throw Error('Pembayaran Link Aja belum terkonfirmasi. Muat ulang nota sebelum mengulang.');
 return result;
}
export function deferPayment(order:Order):Order{
 if(isOwnerInternalOrder(order)||order.status!=='RECEIVED'||order.payment==='PAID'||order.payment==='PENDING')throw Error('Pembayaran tidak dapat ditunda.');
 return {...order,paymentDeferred:true,payment:'UNPAID',method:null};
}
export function selectQrisPreview(order:Order):Order{
 if(isOwnerInternalOrder(order)||order.payment==='PAID'||order.payment==='PENDING'||order.status==='CANCELLED'||order.status==='HANDED_OVER')throw Error('Pembayaran tidak dapat dimulai.');
 return {...order,payment:'PENDING',method:'qris'};
}
// Local sandbox only, this MUST NOT be used to mark a real provider payment settled.
export function confirmQrisPreview(order:Order,at:string):Order{
 if(isOwnerInternalOrder(order)||order.payment!=='PENDING'||order.method!=='qris')throw Error('QRIS belum dimulai.');
 return {...order,payment:'PAID',paidAt:at};
}
export function qrisEvidenceReference(requestId:string){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId))throw Error('ID bukti belum valid. Ambil ulang foto.');
 return 'BUKTI-POS-'+requestId.toUpperCase();
}
export function normalizeQrisReference(value:string){return value.trim().replace(/\s+/g,'').toUpperCase()}
export function staticQrisDetailsValid(order:Order,amount:number,reference:string,checked:boolean,evidence?:Evidence){
 return !isOwnerInternalOrder(order)&&['UNPAID','FAILED','EXPIRED'].includes(order.payment)&&!['CANCELLED','HANDED_OVER'].includes(order.status)&&Number.isSafeInteger(amount)&&amount===order.total&&amount>0&&/^[A-Z0-9./_-]{4,80}$/.test(normalizeQrisReference(reference))&&checked&&!!evidence?.verified&&!!evidence.uri;
}
export function confirmStaticQrisPreview(order:Order,amount:number,reference:string,checked:boolean,evidence:Evidence,at:string):Order{
 if(!staticQrisDetailsValid(order,amount,reference,checked,evidence))throw Error('Periksa nominal, referensi dan bukti QRIS terlebih dahulu.');
 return {...order,payment:'PAID',method:'qris',paymentSource:'qris_static',paidAt:at};
}
export function recordReceiptPreview(order:Order,event:'receipt'|'completion',at:string):Order{
 if(event==='receipt'&&(order.status==='CANCELLED'||(order.payment!=='PAID'&&(!order.paymentDeferred||order.payment==='PENDING'))))throw Error('Pilih pembayaran terlebih dahulu.');
 if(event==='completion'&&(order.status!=='HANDED_OVER'||order.payment!=='PAID'))throw Error('Order harus selesai dan lunas.');
 if(order.notices.some(n=>n.event===event&&n.state==='preview'))return order;
 return {...order,notices:[...order.notices.filter(n=>n.event!==event),{event,state:order.phone&&order.consent?'preview':'skipped',at}]};
}
export function cashPayment(order:Order,received:number,shift:Shift|undefined,at:string):Order {if(isOwnerInternalOrder(order))throw Error('Gunakan Link Aja untuk nota ini.');if(order.payment==='PAID'||order.payment==='PENDING')throw Error('Pembayaran sudah lunas atau QRIS masih pending.');if(order.status==='CANCELLED'||order.status==='HANDED_OVER')throw Error('Order tidak aktif.');if(shift&&(shift.closedAt||shift.outletId!==order.outletId))throw Error('Shift tidak valid.');if(!Number.isSafeInteger(received)||received<order.total)throw Error('Uang diterima kurang dari tagihan.');return {...order,payment:'PAID',method:'cash',paidAt:at,cashReceived:received,shiftId:shift?.id}}
export type PettyEntry={kind:'fund';id:string;at:string;amount:number;fund:Fund}|{kind:'expense';id:string;at:string;amount:number;expense:Expense};
export function pettySummary(book:Book,outletId:string){
 const funds=[...new Map(book.funds.filter(f=>f.outletId===outletId).map(f=>[f.id,f])).values()];
 const expenses=[...new Map(book.expenses.filter(e=>e.outletId===outletId).map(e=>[e.id,e])).values()];
 const received=funds.reduce((a,f)=>a+f.amount,0),spent=expenses.reduce((a,e)=>a+e.amount,0);
 const entries:PettyEntry[]=[...funds.map(f=>({kind:'fund' as const,id:f.id,at:f.at,amount:f.amount,fund:f})),...expenses.map(e=>({kind:'expense' as const,id:e.id,at:e.createdAt,amount:e.amount,expense:e}))];
 entries.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.id.localeCompare(b.id));return {received,spent,balance:received-spent,entries};
}
export const fundBalance=(book:Book,outletId:string)=>pettySummary(book,outletId).balance;
// No automatic allocation. This records a real/explicitly simulated grant of cash, not an expense.
export function addFund(book:Book,f:Fund):Book{if(book.funds.some(x=>x.id===f.id))return book;if(!Number.isSafeInteger(f.amount)||f.amount<=0||!f.outletId)throw Error('Nominal dana tidak valid.');return {...book,funds:[f,...book.funds]}}
export function addExpense(book:Book,e:Expense,now:string):Book{if(book.expenses.some(x=>x.id===e.id))return book;if(!categories.includes(e.category)||!Number.isSafeInteger(e.amount)||e.amount<=0||!e.note.trim()||!e.evidence?.verified||!e.evidence.uri||e.evidence.expiresAt<=now)throw Error('Lengkapi keperluan, nominal, dan foto bukti.');if(e.amount>fundBalance(book,e.outletId))throw Error('Saldo petty cash tidak cukup.');return {...book,expenses:[{...e,note:e.note.trim()},...book.expenses]}}
export function cashExpected(book:Book,shift:Shift){return shift.opening+book.orders.filter(o=>!isOwnerInternalOrder(o)&&o.shiftId===shift.id&&o.payment==='PAID'&&o.method==='cash').reduce((sum,o)=>sum+o.total,0)-book.funds.filter(f=>f.shiftId===shift.id&&f.source==='drawer').reduce((sum,f)=>sum+f.amount,0)}
export function closeShift(book:Book,shift:Shift,counted:number,reason:string,at:string):Book{const exp=cashExpected(book,shift),variance=counted-exp;if(shift.closedAt||!Number.isSafeInteger(counted)||counted<0||variance!==0&&!reason.trim())throw Error('Hitung uang fisik dan isi alasan jika terdapat selisih.');return {...book,shifts:book.shifts.map(s=>s.id===shift.id?{...s,closedAt:at,counted,expected:exp,variance,reason}:s)}}
export const eNotaHeader='========\n*Nota Order*\n========';
const eNotaSignature='Jadiwangi Laundry Team';
function receiptItemLines(o:Order){
 const items=o.items.flatMap(i=>{
  const dettol=Math.round((i.dettol?i.addonPrice??0:0)*i.billable);
  const softener=Math.round((i.softener?i.softenerPrice??0:0)*i.billable);
  return [
   `• ${i.name} ${i.billable.toLocaleString('id-ID',{maximumFractionDigits:6})} ${i.unit}: ${rupiah(i.subtotal-dettol-softener)}`,
   ...(i.dettol?[`   + Dettol: ${rupiah(dettol)}`]:[]),
   ...(i.softener?[`   + Softener: ${rupiah(softener)}`]:[]),
  ];
 });
 if((o.shippingFee??0)>0)items.push('• Ongkir '+deliveryOption(o.deliveryMode).label+' • '+rupiah(o.shippingFee!));
 return items;
}
export function receiptText(o:Order,outlet:Outlet,identity:ReceiptIdentity=o.receiptIdentity??{},completion=false,includeThanks=true){
 const title=`*JADIWANGI LAUNDRY | ${outlet.name.toUpperCase()}*`;
 const header=[title,identity.phone?.trim()?'WA: '+identity.phone.trim():'',identity.address?.trim()??''].filter(Boolean).join('\n');
 const info=[`*${completion?'NOTA PENYELESAIAN':'NOTA'} ${o.number}*`,`Pelanggan: ${customerFacingName(outlet.name,o.customer)}`,`Masuk: ${fmtDate(o.createdAt)} WIB`,`Rencana selesai: ${fmtDate(o.dueAt)} WIB`].join('\n');
 const items=receiptItemLines(o);
 const method=paymentMethodLabel(o.method);const payment=o.payment==='PAID'?(method?method+' • *LUNAS*':'*LUNAS*'):'BELUM LUNAS';
 const summary=[`*Total: ${rupiah(o.total)}*`,`Pembayaran: ${payment}`,...(completion&&o.handedAt?['Status order: *Sudah Selesai*',`Serah terima: ${fmtDate(o.handedAt)} WIB`]:[])].join('\n');
 return [completion?'========\n*Nota Order Selesai*\n========':eNotaHeader,header,info,'*ORDER*\n'+items.join('\n'),summary,identity.terms?.trim()?'*KETENTUAN*\n'+identity.terms.trim():'',!completion&&!requiresDeliveryNotice(o)?'Untuk pengambilan, harap menunjukkan e-nota pada WhatsApp ini kepada pegawai kami.':'',includeThanks?'Terima kasih 😊\n#besoksudahwangi':'',includeThanks?eNotaSignature:''].filter(Boolean).join('\n\n');
}
export function readyText(o:Order,outlet:Outlet,settings:MessageSettings=o.messageSettings??{}){
 const delivery=requiresDeliveryNotice(o);
 const ready=delivery?'*Sudah Selesai dan Siap Diantar*':'*Sudah Selesai dan Siap Diambil*';
 const pickup=delivery?'':'Untuk pengambilan, harap menunjukkan e-nota pada WhatsApp ini kepada pegawai kami.';
 return renderNotification('ready',settings,{judul_nota:delivery?'Nota Order Siap Antar':'Nota Order Siap Ambil',nama:customerFacingName(outlet.name,o.customer),nota:o.number,outlet:outlet.name,status_siap:ready,total:rupiah(o.total),pembayaran:o.payment==='PAID'?(o.method==='owner_internal'?'Link Aja • *LUNAS*':'*LUNAS*'):'BELUM LUNAS',instruksi_pengambilan:pickup});
}
function followupBlocks(o:Order,settings:MessageSettings){
 const review=settings.reviewUrl?.trim();
 const reviewBlock=review&&/^https:\/\/(?:maps\.app\.goo\.gl|g\.page|(?:www\.)?google\.(?:com|co\.id))\//i.test(review)?`Bagikan pengalaman jujur Kakak di Google Maps:\n⭐ ${review}`:'';
 const promo=o.marketingConsent===true&&settings.promoEnabled===true&&settings.promoText?.trim()?`🎁 *PROMO KHUSUS PELANGGAN*\n${settings.promoText.trim()}`:'';
 let owner='';try{owner=phoneNumber(settings.ownerPhone??'')}catch{}
 const feedback=owner?`Punya saran atau kendala terkait hasil laundry? Hubungi langsung *Owner Jadiwangi Laundry* melalui WhatsApp:\nhttps://wa.me/${owner}\n\nMasukan Kakak akan dibaca langsung oleh pemilik.`:'';
 return {reviewBlock,promo,feedback};
}
export function followupText(o:Order,outlet:Outlet,settings:MessageSettings=o.messageSettings??{}){
 if(o.status!=='HANDED_OVER'||o.payment!=='PAID')throw Error('Order belum selesai dan lunas.');
 const {reviewBlock,promo,feedback}=followupBlocks(o,settings);
 return [`Terima kasih sudah laundry di Jadiwangi, Kak ${customerFacingName(outlet.name,o.customer)}! 💜`,settings.thankYou?.trim()||'Semoga puas dengan hasil laundry kami.',reviewBlock,promo,feedback,'Sampai jumpa di order berikutnya!\n#besoksudahwangi',eNotaSignature].filter(Boolean).join('\n\n');
}
export function completionMessageText(o:Order,outlet:Outlet,settings:MessageSettings=o.messageSettings??{}){
 if(o.status!=='HANDED_OVER'||o.payment!=='PAID'||!o.handedAt)throw Error('Order belum selesai.');
 const identity=o.receiptIdentity??{},method=paymentMethodLabel(o.method);
 const header=[`*JADIWANGI LAUNDRY | ${outlet.name.toUpperCase()}*`,identity.phone?.trim()?'WA: '+identity.phone.trim():'',identity.address?.trim()??''].filter(Boolean).join('\n');
 const {reviewBlock,promo,feedback}=followupBlocks(o,settings);
 return renderNotification('completion',settings,{identitas_outlet:header,nota:o.number,nama:customerFacingName(outlet.name,o.customer),masuk:fmtDate(o.createdAt),rencana_selesai:fmtDate(o.dueAt),layanan:receiptItemLines(o).join('\n'),total:rupiah(o.total),pembayaran:method?method+' • *LUNAS*':'*LUNAS*',serah_terima:fmtDate(o.handedAt),ulasan:reviewBlock,promo,feedback_owner:feedback});
}
export function completionReceiptText(o:Order,outlet:Outlet,includeThanks=true){if(o.status!=='HANDED_OVER'||o.payment!=='PAID'||!o.handedAt)throw Error('Order belum selesai.');return receiptText(o,outlet,o.receiptIdentity,true,includeThanks)}
export function purgePreview(book:Book,at:string){const uris:string[]=[];const expire=(e?:Evidence)=>{if(e?.uri&&e.expiresAt<=at){uris.push(e.uri);return {...e,uri:''}}return e};return {book:{...book,orders:book.orders.map(o=>({...o,evidence:expire(o.evidence)})),expenses:book.expenses.map(e=>({...e,evidence:expire(e.evidence)!}))},uris}}

// Dashboard and queue use the same selectors, so every tile's count equals its drill-down.
export type OrderFilter='ACTIVE'|'TODAY'|'TODAY_ACTIVE'|'INCOME_TODAY'|'PROCESSING'|'OVERDUE'|'RECEIVED'|'IN_PROGRESS'|'READY'|'HANDED_OVER';
export const LOYAL_CUSTOMER_SPEND=10_000_000;
export const isAwaitingProduction=(o:Order)=>o.status==='RECEIVED'||o.status==='IN_PROGRESS';
export const isActiveOrder=(o:Order)=>isAwaitingProduction(o)||o.status==='READY';
export const isExpressOrder=(o:Order)=>o.items.some(i=>i.speed==='express'||i.serviceId==='express'||i.serviceId.endsWith('-exp')||/^express\b/i.test(i.name));
export const isOverdueOrder=(o:Order,at:string)=>isAwaitingProduction(o)&&Date.parse(o.dueAt)<Date.parse(at);
export const overdueMinutes=(o:Order,at:string)=>isOverdueOrder(o,at)?Math.max(1,Math.floor((Date.parse(at)-Date.parse(o.dueAt))/60000)):0;
export function paidCustomerSpend(book:Book,phone:string):number {
  let normalized:string;try{normalized=phoneNumber(phone)}catch{return 0}if(!normalized)return 0;
  // No inferred history and no name matching. Preview only: real unified customer identity/paid net history is required in the live backend.
  return [...new Map(book.orders.map(o=>[o.id,o])).values()].filter(o=>!isOwnerInternalOrder(o)&&o.phone===normalized&&o.payment==='PAID'&&o.paidAt&&o.status!=='CANCELLED').reduce((sum,o)=>sum+o.total,0);
}
export type LoyaltyMetadata={loyal?:boolean;lifetimePaid?:number;ownerInternal?:boolean;method?:Order['method']};
// The server sends a boolean crown flag; exact recorded paid amount is optional for
// authorized roles. Staff never see the amount in POS. A conflicting/invalid amount
// cannot turn a false/unknown flag into a crown.
export function loyaltyFlag(value:LoyaltyMetadata):boolean|undefined{
 if(value.ownerInternal===true||value.method==='owner_internal')return false;
 const amountValid=Number.isSafeInteger(value.lifetimePaid)&&Number(value.lifetimePaid)>=0;
 if(typeof value.loyal==='boolean')return value.loyal&&(value.lifetimePaid===undefined||amountValid&&Number(value.lifetimePaid)>LOYAL_CUSTOMER_SPEND);
 if(value.lifetimePaid!==undefined)return amountValid&&Number(value.lifetimePaid)>LOYAL_CUSTOMER_SPEND;
 return undefined;
}
export function isLoyalCustomer(book:Book,phone:string,order?:Order):boolean{
 let normalized='';try{normalized=phoneNumber(phone)}catch{return false;}if(!normalized)return false;
 if(order){let same=false;try{same=phoneNumber(order.phone)===normalized}catch{}if(same){const authoritative=loyaltyFlag(order);if(authoritative!==undefined)return authoritative;}}
 // Legacy/pre-migration result has no server metadata: only confirmed matching
 // phone's actual live payments may supply a conservative fallback.
 const recent=book.orders.filter(o=>{try{return phoneNumber(o.phone)===normalized&&o.status!=='CANCELLED'}catch{return false}}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id));
 for(const o of recent){const flag=loyaltyFlag(o);if(flag!==undefined)return flag;}
 return paidCustomerSpend(book,normalized)>LOYAL_CUSTOMER_SPEND;
}
export function selectOrders(book:Book,outletId:string,filter:OrderFilter,at:string,search=''):Order[]{
 const day=localDay(at),needle=search.trim().toLowerCase(),digits=needle.replace(/\D/g,'');
 const matching=[...new Map(book.orders.map(o=>[o.id,o])).values()].filter(o=>o.outletId===outletId&&(
   filter==='ACTIVE'?isActiveOrder(o):filter==='TODAY_ACTIVE'?isActiveOrder(o)&&localDay(o.createdAt)===day:filter==='TODAY'?o.status!=='CANCELLED'&&localDay(o.createdAt)===day:
   filter==='INCOME_TODAY'?!isOwnerInternalOrder(o)&&o.status!=='CANCELLED'&&o.payment==='PAID'&&Boolean(o.paidAt&&localDay(o.paidAt)===day):
   filter==='PROCESSING'?isAwaitingProduction(o):filter==='OVERDUE'?isOverdueOrder(o,at):o.status===filter
 )&&(!needle||`${o.customer} ${o.number} ${o.phone}`.toLowerCase().includes(needle)||(digits.length>=3&&o.phone.includes(digits.replace(/^0/,'62')))));
 return matching.sort((a,b)=>{
  if(filter==='INCOME_TODAY')return (b.paidAt??'').localeCompare(a.paidAt??'')||a.id.localeCompare(b.id);
  if(filter==='HANDED_OVER')return (b.handedAt??b.createdAt).localeCompare(a.handedAt??a.createdAt)||a.id.localeCompare(b.id);
  // Express tasks always lead; newest created order first within both groups. Due time is only a deterministic tiebreaker.
  return Number(isExpressOrder(b))-Number(isExpressOrder(a))||Date.parse(b.createdAt)-Date.parse(a.createdAt)||Date.parse(a.dueAt)-Date.parse(b.dueAt)||a.id.localeCompare(b.id);
 });
}
export function dashboardOrders(book:Book,outletId:string,at:string){
 const todayOrders=selectOrders(book,outletId,'TODAY',at),paid=selectOrders(book,outletId,'INCOME_TODAY',at);
 return {income:paid.reduce((a,o)=>a+o.total,0),turnover:todayOrders.filter(o=>!isOwnerInternalOrder(o)).reduce((a,o)=>a+o.total,0),today:todayOrders.length,todayActive:selectOrders(book,outletId,'TODAY_ACTIVE',at).length,processing:selectOrders(book,outletId,'PROCESSING',at).length,ready:selectOrders(book,outletId,'READY',at).length,overdue:selectOrders(book,outletId,'OVERDUE',at).length};
}

// Daily closing uses the outlet's Indonesian business day and actual laundry quantities.
// Financial amounts are retained only for the eventual Owner report, never rendered on the employee dashboard.
export type DailyTotals={transactions:number;kg:number;pcs:number;meters:number;pettyBalance:number;income:number;turnover:number;cash:number;qris:number;pettySpent:number};
export type DailyClosing={outletId:string;day:string;closedAt:string;revision:number;totals:DailyTotals};
export function dailyTotals(book:Book,outletId:string,at:string):DailyTotals{
 const day=localDay(at),orders=selectOrders(book,outletId,'TODAY',at),paid=selectOrders(book,outletId,'INCOME_TODAY',at);
 const items=orders.flatMap(o=>o.items),qty=(unit:Item['unit'])=>Math.round(items.filter(i=>i.unit===unit).reduce((n,i)=>n+i.actual,0)*1000)/1000;
 const petty=pettySummary(book,outletId),cash=paid.filter(o=>o.method==='cash').reduce((n,o)=>n+o.total,0),qris=paid.filter(o=>o.method==='qris').reduce((n,o)=>n+o.total,0);
 return {transactions:orders.length,kg:qty('kg'),pcs:qty('pcs'),meters:qty('m'),pettyBalance:petty.balance,income:cash+qris,turnover:orders.filter(o=>!isOwnerInternalOrder(o)).reduce((n,o)=>n+o.total,0),cash,qris,pettySpent:petty.entries.filter(e=>e.kind==='expense'&&localDay(e.at)===day).reduce((n,e)=>n+e.amount,0)};
}
export function closingState(book:Book,outletId:string,at:string){
 const day=localDay(at),totals=dailyTotals(book,outletId,at),saved=(book.closings??[]).find(s=>s.outletId===outletId&&s.day===day);
 const unchanged=!!saved&&Object.keys(totals).every(k=>totals[k as keyof DailyTotals]===saved.totals[k as keyof DailyTotals]);
 return {day,totals,saved,unchanged};
}
// Local test storage only; no network acknowledgement is implied.
export function closeDayPreview(book:Book,outletId:string,at:string):Book{
 if(!outlets.some(o=>o.id===outletId))throw Error('Outlet tidak valid.');
 const {day,totals,saved,unchanged}=closingState(book,outletId,at);
 if(unchanged)return book;
 const closing:DailyClosing={outletId,day,totals,closedAt:at,revision:(saved?.revision??0)+1};
 return {...book,closings:[closing,...(book.closings??[]).filter(s=>s.outletId!==outletId||s.day!==day)]};
}

// Local fallback derives only from active-outlet order history. A customer identity
// is a natural pair of name and normalized phone, not name or phone alone.
export type RegisteredCustomer={name:string;phone:string;lastOrderAt:string;ownerInternal?:boolean;directoryId?:string;loyal?:boolean;lifetimePaid?:number};
export function formatCustomerContactName(outletName:string,name:string){
 const value=name.trim();if(!value||outletName.trim().toLocaleLowerCase('id-ID')!=='pulomas')return value;
 const bare=value.replace(/^pulomas\s*-\s*/i,'').trim();return bare?'Pulomas-'+bare:'';
}
// Prefix is internal to the directory/order lookup; customer-facing messages stay natural.
export function customerFacingName(outletName:string,name:string){
 const value=name.trim();if(outletName.trim().toLocaleLowerCase('id-ID')!=='pulomas')return value;
 return value.replace(/^pulomas\s*-\s*/i,'').trim()||value;
}
export const customerNaturalKey=(name:string,phone:string)=>name.trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID')+'|'+phone;
// This checkout opens a manual WA composer for order-specific notifications; it never sends automatically.
// Keep the latest explicitly recorded permission for a matching phone and outlet (including cancelled orders).
// A new number enables manual transaction handoff, never marketing. Do not infer permission from name.
export function customerMessagePermissions(previous:Order[],outletId:string,input:string){
 const phone=phoneNumber(input);if(!phone)return {consent:false,marketingConsent:false};
 const latest=[...previous].filter(o=>{if(o.outletId!==outletId)return false;try{return phoneNumber(o.phone)===phone}catch{return false}}).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id))[0];
 const consent=latest?latest.consent===true:true;
 return {consent,marketingConsent:consent&&latest?.marketingConsent===true};
}
export function registeredCustomers(previous:Order[],outletId:string,outletName=''):RegisteredCustomer[]{
 const byIdentity=new Map<string,RegisteredCustomer>(),recentFlags=new Map<string,boolean>(),recentLoyalty=new Map<string,{loyal:boolean;lifetimePaid?:number}>(),paidByPhone=new Map<string,number>(),counted=new Set<string>();
 for(const o of [...previous].filter(o=>o.outletId===outletId&&o.status!=='CANCELLED').sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.id.localeCompare(b.id))){
  let phone='';try{phone=phoneNumber(o.phone)}catch{continue}
  const name=formatCustomerContactName(outletName,o.customer),identity=customerNaturalKey(name,phone);
  if(!phone||!name)continue;
  const ownerInternal=typeof o.ownerInternal==='boolean'?o.ownerInternal:o.method==='owner_internal'?true:undefined;
  if(typeof ownerInternal==='boolean'&&!recentFlags.has(phone))recentFlags.set(phone,ownerInternal);
  const flag=loyaltyFlag(o);
  if(flag!==undefined&&!recentLoyalty.has(phone))recentLoyalty.set(phone,{loyal:flag,...(Number.isSafeInteger(o.lifetimePaid)&&Number(o.lifetimePaid)>=0?{lifetimePaid:o.lifetimePaid}:{})});
  if(!counted.has(o.id)&&!isOwnerInternalOrder(o)&&o.payment==='PAID'&&o.paidAt){counted.add(o.id);paidByPhone.set(phone,(paidByPhone.get(phone)??0)+o.total);}
  if(byIdentity.has(identity))continue;
  byIdentity.set(identity,{name,phone,lastOrderAt:o.createdAt,...(ownerInternal===undefined?{}:{ownerInternal})});
 }
 return [...byIdentity.values()].map(row=>{
  const ownerInternal=row.ownerInternal??recentFlags.get(row.phone),metadata=recentLoyalty.get(row.phone);
  const loyal=ownerInternal===true?false:metadata?.loyal??((paidByPhone.get(row.phone)??0)>LOYAL_CUSTOMER_SPEND?true:undefined);
  return {...row,...(ownerInternal===undefined?{}:{ownerInternal}),...(loyal===undefined?{}:{loyal}),...(metadata?.lifetimePaid===undefined?{}:{lifetimePaid:metadata.lifetimePaid})};
 });
}
export function findRegisteredCustomers(previous:Order[],outletId:string,name:string):RegisteredCustomer[]{
 const key=name.trim().toLocaleLowerCase('id-ID');if(key.length<2)return [];
 return registeredCustomers(previous,outletId).filter(x=>x.name.toLocaleLowerCase('id-ID').includes(key)).sort((a,b)=>Number(b.name.toLocaleLowerCase('id-ID')===key)-Number(a.name.toLocaleLowerCase('id-ID')===key)||b.lastOrderAt.localeCompare(a.lastOrderAt));
}
