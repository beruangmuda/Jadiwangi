// System-managed WhatsApp notification formats.
export type NotificationKind='ready'|'completion';
export type NotificationSettings={readyIntro?:string;thankYou?:string;readyTemplate?:string;completionTemplate?:string};
export const readyDefault='Terima kasih sudah mempercayakan cucian Kakak kepada kami. 💜';
export const thankYouDefault='Semoga puas dengan hasil laundry kami.';
const readyHeader='========\n*{{judul_nota}}*\n========';
export const orderHeader='============\n*E-NOTA Order*\n============';
export const completionHeader='==================\n*E-NOTA Order Selesai*\n==================';
const pickupHeader='=====================\n*E-NOTA Order Siap Ambil*\n=====================';
const deliveryHeader='====================\n*E-NOTA Order Siap Antar*\n====================';
const signature='Jadiwangi Laundry Team';
export function defaultNotificationTemplate(kind:NotificationKind,settings:NotificationSettings){
 if(kind==='ready')return [readyHeader,'Halo Kak {{nama}} 👋','Cucian Kakak dengan nomor nota *{{nota}}* di Jadiwangi Laundry {{outlet}}.\n\n{{status_siap}}','Total: {{total}}\nStatus pembayaran: {{pembayaran}}','{{instruksi_pengambilan}}',settings.readyIntro?.trim()||readyDefault,'#besoksudahwangi',signature].join('\n\n');
 return [completionHeader,'{{identitas_outlet}}','*NOTA PENYELESAIAN {{nota}}*\nPelanggan: {{nama}}\nMasuk: {{masuk}} WIB\nRencana selesai: {{rencana_selesai}} WIB','*ORDER*\n{{layanan}}','*Total: {{total}}*\nPembayaran: {{pembayaran}}\nStatus order: *Sudah Selesai*\nSerah terima: {{serah_terima}} WIB','Terima kasih sudah laundry di Jadiwangi, Kak {{nama}}! 💜',settings.thankYou?.trim()||thankYouDefault,'{{ulasan}}','{{promo}}','{{feedback_owner}}','Sampai jumpa di order berikutnya!\n#besoksudahwangi',signature].join('\n\n');
}
const required={ready:['nama','nota','outlet','status_siap','total','pembayaran','instruksi_pengambilan'],completion:['identitas_outlet','nota','nama','masuk','rencana_selesai','layanan','total','pembayaran','serah_terima']} as const;
const optional={ready:['judul_nota'],completion:['ulasan','promo','feedback_owner']} as const;
export function notificationTemplateError(kind:NotificationKind,template:string){
 if(!template.trim()||template.length>2400)return 'Template harus berisi 1–2.400 karakter.';
 const tokens=[...template.matchAll(/\{\{([^{}]+)\}\}/g)].map(m=>m[1]);
 const allowed:string[]=[...required[kind],...optional[kind]];
 const bad=tokens.find(t=>!allowed.includes(t));if(bad)return 'Placeholder tidak dikenal: '+bad;
 const missing=required[kind].filter(t=>!tokens.includes(t));if(missing.length)return 'Jangan hapus: '+missing.map(t=>'{{'+t+'}}').join(', ');
 if(/[{}]/.test(template.replace(/\{\{[^{}]+\}\}/g,'')))return 'Periksa tanda kurung placeholder.';
 return '';
}
export function notificationTemplate(kind:NotificationKind,settings:NotificationSettings){
 return (kind==='ready'?settings.readyTemplate:settings.completionTemplate)??defaultNotificationTemplate(kind,settings);
}
// Replace only tokens from the template, not token-shaped customer input.
// Omit empty conditional blocks without creating large blank gaps.
export function renderNotification(kind:NotificationKind,settings:NotificationSettings,values:Record<string,string>,fallbackInvalid=true){
 let template=notificationTemplate(kind,settings);
 if(fallbackInvalid&&notificationTemplateError(kind,template))template=defaultNotificationTemplate(kind,settings);
 const actualHeader=kind==='ready'?(values.judul_nota==='E-NOTA Order Siap Antar'?deliveryHeader:pickupHeader):completionHeader;
 template=template.replace(/^=+\n\*(?:E-NOTA|(?:E-NOTA |Nota )Order(?: Siap (?:Ambil|Antar)| Selesai)?|\{\{judul_nota\}\})\*\n=+/,actualHeader);
 return template.replace(/\{\{([^{}]+)\}\}/g,(match,key)=>Object.hasOwn(values,key)?values[key]:match).replace(/\n{3,}/g,'\n\n').trim();
}
