import {phoneNumber,receiptText,completionReceiptText,readyText,followupText,type Order,type Outlet,type MessageSettings,type Notice} from './domain.ts';
export type WhatsAppEvent=Notice['event'];
// The public GitHub repository contains no customer/contact numbers.
// Configure the owner hotline at build time for demo; live uses authorized outlet settings.
export function prepareWhatsApp(order:Order,outlet:Outlet,event:WhatsAppEvent,settings:MessageSettings=order.messageSettings??{}){
 if(order.outletId!==outlet.id)throw Error('Outlet order tidak sesuai.');
 if(!order.consent)throw Error('Izin notifikasi WhatsApp pelanggan belum diberikan.');
 const phone=phoneNumber(order.phone);
 if(!phone)throw Error('Nomor WhatsApp pelanggan belum tersedia.');
 if(order.status==='CANCELLED')throw Error('Order sudah dibatalkan.');
 if(event==='receipt'&&(order.payment!=='PAID'&&(!order.paymentDeferred||order.payment==='PENDING')))throw Error('Pilih pembayaran terlebih dahulu.');
 if(event==='ready'&&order.status!=='READY')throw Error('Order belum siap diambil/antar.');
 if((event==='completion'||event==='followup')&&(order.status!=='HANDED_OVER'||order.payment!=='PAID'))throw Error('Order harus selesai dan lunas.');
 const text=event==='receipt'?receiptText(order,outlet):event==='ready'?readyText(order,outlet,settings):event==='completion'?[completionReceiptText(order,outlet,false),followupText(order,outlet,settings)].join('\n\n'):followupText(order,outlet,settings);
 const encoded=encodeURIComponent(text);
 return {text,phone,nativeUrl:`whatsapp://send?phone=${phone}&text=${encoded}`,webUrl:`https://wa.me/${phone}?text=${encoded}`};
}
export async function openWhatsApp(order:Order,outlet:Outlet,event:WhatsAppEvent,platform:string,openUrl:(url:string)=>Promise<unknown>,settings:MessageSettings=order.messageSettings??{}){
 const draft=prepareWhatsApp(order,outlet,event,settings);
 // Native opens WhatsApp installed on this device; no server, no automatic send.
 await openUrl(platform==='web'?draft.webUrl:draft.nativeUrl);
 return draft;
}
export function recordWhatsAppOpened(order:Order,event:WhatsAppEvent,at:string):Order{
 return {...order,notices:[...order.notices.filter(n=>n.event!==event),{event,state:'opened',at}]};
}

// Once pickup/handover begins, the pickup reminder should not compete with payment or completion.
export function showReadyNotification(order:Order,finishing:boolean){return order.status==='READY'&&!finishing;}
