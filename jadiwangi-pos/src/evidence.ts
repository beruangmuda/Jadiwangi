// Only real compressed JPEG bytes are eligible for a local evidence preview or upload.
export function validateJpeg(bytes:ArrayBuffer):void{
 const b=new Uint8Array(bytes);
 if(b.length<4||b.length>2097152)throw Error('Foto bukti harus kurang dari 2 MB dan tidak boleh kosong.');
 if(b[0]!==0xff||b[1]!==0xd8||b[2]!==0xff||b[b.length-2]!==0xff||b[b.length-1]!==0xd9)throw Error('Foto bukti JPG tidak valid. Ambil ulang foto.');
}
