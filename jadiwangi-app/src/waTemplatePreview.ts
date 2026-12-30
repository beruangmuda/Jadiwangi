// Preview of Nota Order POS using placeholders rather than real customer data.
export type Identity={phone?:string;address?:string;terms?:string};
export function waTemplatePreview(outlet:string,identity:Identity){
 const header=['*JADIWANGI LAUNDRY | '+outlet.toUpperCase()+'*',identity.phone?.trim()?'WA: '+identity.phone.trim():'',identity.address?.trim()||''].filter(Boolean).join('\n');
 const terms=identity.terms?.trim()?'*KETENTUAN*\n'+identity.terms.trim():'';
 return ['============\n*E-NOTA Order*\n============',header,'*NOTA [Nomor nota]*\nPelanggan: [Nama pelanggan]\nMasuk: [Tanggal & jam] WIB\nRencana selesai: [Tanggal & jam] WIB','*ORDER*\n• [Layanan] [Jumlah] [Unit]: [Harga]','*Total: [Total]*\nPembayaran: [Status & metode pembayaran]',terms,'Untuk pengambilan, harap menunjukkan e-nota pada WhatsApp ini kepada pegawai kami.','Terima kasih 😊\n#besoksudahwangi','Jadiwangi Laundry Team'].filter(Boolean).join('\n\n');
}
