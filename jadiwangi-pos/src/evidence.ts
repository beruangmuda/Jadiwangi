// Only real compressed JPEG bytes are eligible for a local evidence preview or upload.
export function validateJpeg(bytes:ArrayBuffer):void{
 const b=new Uint8Array(bytes);
 if(b.length<4||b.length>2097152)throw Error('Foto bukti harus kurang dari 2 MB dan tidak boleh kosong.');
 if(b[0]!==0xff||b[1]!==0xd8||b[2]!==0xff||b[b.length-2]!==0xff||b[b.length-1]!==0xd9)throw Error('Foto bukti JPG tidak valid. Ambil ulang foto.');
}

// SDK 58 native File.copy is asynchronous. Never delete the source or read the
// target until its promise resolves; retain source if a target is bad.
export async function verifyEvidenceCopy(copy:()=>Promise<void>,readTarget:()=>Promise<ArrayBuffer>,removeSource:()=>void,removeTarget:()=>void,expectedSize:number):Promise<void>{
 try{
  await copy();
  const bytes=await readTarget();validateJpeg(bytes);
  if(bytes.byteLength!==expectedSize)throw Error('Salinan foto belum lengkap.');
 }catch(e){try{removeTarget()}catch{};throw e}
 try{removeSource()}catch{}
}
