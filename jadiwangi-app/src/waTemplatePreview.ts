import {renderNotification,readyDefault,thankYouDefault,type NotificationSettings} from './waMessageTemplates.ts';
export {readyDefault,thankYouDefault};
// Preview of the POS WhatsApp text format, with placeholders instead of customer data.
// Keep in sync with jadiwangi-pos/src/domain.ts and whatsapp.ts.
export type Identity={phone?:string;address?:string;terms?:string};
export type Messages=NotificationSettings&{reviewUrl?:string;ownerPhone?:string;promoEnabled?:boolean;promoText?:string};
export type TemplateKind='receipt'|'ready'|'completion';
const header='========\n*E-NOTA*\n========';
const signature='Jadiwangi Laundry Team';
const pickup='Untuk pengambilan, harap menunjukkan e-nota pada WhatsApp ini kepada pegawai kami.';
const join=(parts:string[])=>parts.filter(Boolean).join('\n\n');
export function waTemplatePreview(kind:TemplateKind,outlet:string,identity:Identity,messages:Messages){
 const note='[Nomor nota]',name='[Nama pelanggan]',total='[Total]';
 if(kind==='ready')return renderNotification('ready',messages,{nama:name,nota:note,outlet,status_siap:'*Sudah Selesai dan Siap Diambil*',total,pembayaran:'[Status pembayaran]',instruksi_pengambilan:pickup},false);
 const completion=kind==='completion';
 const outletHeader=[`*JADIWANGI LAUNDRY | ${outlet.toUpperCase()}*`,identity.phone?.trim()?'WA: '+identity.phone.trim():'',identity.address?.trim()||''].filter(Boolean).join('\n');
 const info=[`*${completion?'NOTA PENYELESAIAN':'NOTA'} ${note}*`,`Pelanggan: ${name}`,'Masuk: [Tanggal & jam] WIB','Rencana selesai: [Tanggal & jam] WIB'].join('\n');
 const items='*ORDER*\n• [Layanan] [Jumlah] [Unit]: [Harga]';
 const payment=completion?'[Metode pembayaran] • *LUNAS*':'[Status & metode pembayaran]';
 const summary=[`*Total: ${total}*`,`Pembayaran: ${payment}`,...(completion?['Status order: *Sudah Selesai*','Serah terima: [Tanggal & jam] WIB']:[])].join('\n');
 const terms=identity.terms?.trim()?'*KETENTUAN*\n'+identity.terms.trim():'';
 if(!completion)return join([header,outletHeader,info,items,summary,terms,pickup,'Terima kasih 😊\n#besoksudahwangi',signature]);
 const review=messages.reviewUrl?.trim();
 const reviewBlock=review&&/^https:\/\/(?:maps\.app\.goo\.gl|g\.page|(?:www\.)?google\.(?:com|co\.id))\//i.test(review)?'Bagikan pengalaman jujur Kakak di Google Maps:\n⭐ '+review:'';
 const promo=messages.promoEnabled&&messages.promoText?.trim()?'🎁 *PROMO KHUSUS PELANGGAN*\n'+messages.promoText.trim():'';
 let phone=(messages.ownerPhone??'').replace(/[^0-9]/g,'');if(phone.startsWith('0'))phone='62'+phone.slice(1);
 const feedback=/^628\d{7,12}$/.test(phone)?'Punya saran atau kendala terkait hasil laundry? Hubungi langsung *Owner Jadiwangi Laundry* melalui WhatsApp:\nhttps://wa.me/'+phone+'\n\nMasukan Kakak akan dibaca langsung oleh pemilik.':'';
 return renderNotification('completion',messages,{identitas_outlet:outletHeader,nota:note,nama:name,masuk:'[Tanggal & jam]',rencana_selesai:'[Tanggal & jam]',layanan:'• [Layanan] [Jumlah] [Unit]: [Harga]',total,pembayaran:payment,serah_terima:'[Tanggal & jam]',ulasan:reviewBlock,promo,feedback_owner:feedback},false);
}
