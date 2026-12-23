import type { LedgerDraft, Outlet } from './finance';
import {hasDetergent,parseJerrycans,parseJerrycanAnswer,withJerrycanNote} from './detergentCycle.ts';
export type ExpenseCategory='Bahan laundry'|'Listrik & air'|'Air PAM'|'Listrik'|'WiFi'|'Sewa ruko'|'Tabungan sewa ruko'|'Pembayaran gaji/kasbon'|'Operasional'|'Petty cash'|'Transportasi'|'Lainnya';
export type PaymentMethod=LedgerDraft['method'];
export type ExpenseState={amount?:number;category?:ExpenseCategory;description?:string;method?:PaymentMethod;date:string;outlet?:Outlet;issue?:string;cancelled?:boolean;blockedOutlet?:string;unpaid?:boolean;jerrycans?:number|null};
export type Question='amount'|'description'|'category'|'method'|'date'|'outlet'|'unpaid'|'jerrycans'|'complete'|'cancelled';
const words:Record<string,number>={nol:0,satu:1,dua:2,tiga:3,empat:4,lima:5,enam:6,tujuh:7,delapan:8,sembilan:9,sepuluh:10,sebelas:11,seratus:100,seribu:1000,sejuta:1000000};
const w=Object.keys(words).filter(k=>!['seribu','sejuta'].includes(k)).join('|')+'|belas|puluh|ratus|koma';
const moneyRegex=new RegExp('\\b(?:rp\\.?\\s*)?([0-9]+(?:[.,][0-9]+)*|(?:(?:'+w+')\\s+)*(?:'+w+'))\\s*(juta|jt|ribu|rb|rupiah)\\b|\\brp\\.?\\s*([0-9]+(?:[.,][0-9]+)*)|\\b(seribu|sejuta)\\b','gi');
function wordNum(v:string):number|null{
 const tokens=v.trim().split(/\s+/);let n=0,p=0;
 for(const t of tokens){if(t==='koma'){return null;}if(t==='belas'){p+=10;}else if(t==='puluh'){p*=10;}else if(t==='ratus'){p*=100;n+=p;p=0;}else if(t in words){p+=words[t];}else return null;}
 return n+p;
}
function numberText(v:string,mult:number):number|null{
 const raw=v.trim().toLowerCase();let n:number|null;
 if(/^[0-9]/.test(raw)){
   if(/^[0-9]+$/.test(raw)) n=Number(raw);
   else if(/^[1-9][0-9]{0,2}(?:\.[0-9]{3})+(?:,[0-9]+)?$/.test(raw))n=Number(raw.replace(/\./g,'').replace(',','.'));
   else if(mult>1&&/^\d+[.,]\d{1,2}$/.test(raw))n=Number(raw.replace(',','.'));
   else return null;
 }else n=wordNum(raw);
 const a=n===null?NaN:n*mult;return Number.isSafeInteger(a)&&a>0&&a<=100000000000?a:null;
}
function amounts(text:string,expected:Question):{values:number[];spans:string[];ambiguity:boolean}{
 const matches=[...text.matchAll(moneyRegex)];const values:number[]=[],spans:string[]=[];
 for(const m of matches){const scale=/^(juta|jt)$/i.test(m[2]||'')?1e6:/^(ribu|rb)$/i.test(m[2]||'')?1e3:1;const amount=numberText(m[1]||m[3]||m[4]||'',scale);if(amount!==null)values.push(amount);spans.push(m[0]);}
 // Recognize bare rupiah amounts in natural speech, e.g. "beli detergent 50.000 melalui Shopee".
 // Exclude dates and already matched currency expressions, and never guess between two amounts.
 let rest=text.replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}[-/]\d{1,2}[-/]\d{4}\b/g,m=>' '.repeat(m.length));
 rest=rest.replace(/\b(?:nomor|no\.?|invoice|resi|kode|id)\s*[:#-]?\s*\d[\d.\-]*/gi,m=>' '.repeat(m.length));
 for(const m of matches){if(m.index!==undefined)rest=rest.slice(0,m.index)+' '.repeat(m[0].length)+rest.slice(m.index+m[0].length);}
 const bare=[...rest.matchAll(/(?:^|[^\d.,/\-])([1-9]\d{0,2}(?:\.\d{3})+|[1-9]\d{3,})(?![\d/\-]|[.,]\d)/g)].filter(m=>!/^20\d{2}$|^19\d{2}$/.test(m[1]));
 for(const m of bare){const amount=numberText(m[1],1);if(amount!==null)values.push(amount);spans.push(m[1]);}
 if(!matches.length&&!bare.length&&expected==='amount'){
   const s=text.replace(/^(?:total|nominal|harganya|jumlahnya)\s*/i,'').trim().replace(/[.!?]$/,'');
   if(/^\d{3,}$|^[1-9][0-9]{0,2}(?:\.[0-9]{3})+$/.test(s)){const n=numberText(s,1);if(n!==null){values.push(n);spans.push(s);}}
 }
 const distinct=[...new Set(values)];return {values:distinct,spans,ambiguity:matches.length+bare.length>1||distinct.length>1||/\b(masing[- ]masing|per\s+(?:kg|liter|pcs|botol|bungkus|buah|unit|jerigen|jirigen|jerrycan)|\d+\s*(?:x|kali)\s*\d+)\b/i.test(text)||matches.some(m=>!m[0])};
}
function category(t:string):ExpenseCategory|undefined{
 if(/\b(petty[ -]?cash|kas kecil)\b/i.test(t))return 'Petty cash';
 if(/\b(bahan laundry|deterjen|detergen|detergent|sabun|pewangi|pelicin|softener|parfum|plastik|chemical|pemutih)\b/i.test(t))return 'Bahan laundry';
 if(/\b(tabungan|saving|cadangan|alokasi)\b.*\b(sewa|ruko)\b|\b(sewa|ruko)\b.*\b(tabungan|saving|cadangan|alokasi)\b/i.test(t))return 'Tabungan sewa ruko';
 if(/\b(sewa ruko|sewa toko|sewa tempat)\b/i.test(t))return 'Sewa ruko';
 if(/\b(wifi|wi-fi|internet)\b/i.test(t))return 'WiFi';
 if(/\b(gaji|kasbon|upah pegawai)\b/i.test(t))return 'Pembayaran gaji/kasbon';
 const electricity=/\b(listrik|pln|token listrik)\b/i.test(t),water=/\b(pam|pdam|tagihan air|air pam)\b/i.test(t);
 if(electricity&&(water||/\b(listrik\s*(?:dan|&)\s*air)\b/i.test(t)))return 'Listrik & air';
 if(electricity)return 'Listrik';if(water)return 'Air PAM';
 if(/\b(transportasi|bensin|bbm|ongkir|parkir|tol|gojek|grab|ojek|solar)\b/i.test(t))return 'Transportasi';
 if(/\b(operasional|sewa|servis|service|perbaikan|gaji|upah|alat|peralatan|makan|kasbon|internet|wifi|pulsa|galon|sampah|kebersihan|bersih-bersih|cleaning)\b/i.test(t))return 'Operasional';
 if(/\b(lainnya|lain lain|lain-lain)\b/i.test(t))return 'Lainnya';
 return undefined;
}
function methods(t:string):PaymentMethod[]{
 t=t.replace(/\bpetty[ -]?cash\b/gi,'kas kecil'); // the purpose is not a payment method
 const a:PaymentMethod[]=[];if(/\b(tunai|cash|uang kas|kontan)\b/i.test(t))a.push('cash');if(/\b(qris|qr is|kode qr)\b/i.test(t))a.push('qris');
 if(/\b(transfer|bank transfer|m banking|mobile banking|rekening|bca|mandiri|bri|bni)\b/i.test(t))a.push('transfer');if(/\b(e-money|emoney|e wallet|ewallet|e-wallet|gopay|ovo|dana|shopeepay|lainnya)\b/i.test(t))a.push('other');return a;
}
const labels:Record<PaymentMethod,string>={cash:'Tunai',qris:'QRIS',transfer:'Transfer',other:'Lainnya'};
export const methodLabel=(m:PaymentMethod)=>labels[m];
export function startExpense(today:string):ExpenseState{return {date:today}}
function normalizeOutlet(t:string){return t.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
function outletAliases(o:Outlet):string[]{
 const full=normalizeOutlet(o.name), short=full.replace(/^(?:outlet|cabang|jadiwangi laundry|jadiwangi)\s+/,'').replace(/\s+contoh$/,'');
 return [...new Set([full,short,short==='ujungberung'?'ujung berung':short==='ujung berung'?'ujungberung':''].filter(Boolean))];
}
function matchesOutlet(t:string,o:Outlet){const value=' '+normalizeOutlet(t)+' ';return outletAliases(o).some(n=>value.includes(' '+n+' '));}

function validDate(s:string){const dt=new Date(s+'T12:00:00Z');return /^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(dt.valueOf())&&dt.toISOString().slice(0,10)===s;}
function shift(s:string,d:number){const x=new Date(s+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+d);return x.toISOString().slice(0,10)}
export function nextQuestion(s:ExpenseState):Question{
 if(s.cancelled)return 'cancelled';if(s.blockedOutlet)return 'outlet';if(s.unpaid)return 'unpaid';if(s.issue==='date')return 'date';
 if(!s.amount)return 'amount';if(!s.description)return 'description';if(!s.category)return 'category';if(!s.outlet)return 'outlet';if(!s.method)return 'method';if(hasDetergent(s.description)&&s.jerrycans===undefined)return 'jerrycans';return 'complete';
}
export function questionText(s:ExpenseState,activeOutlet:string,outlets:Outlet[]=[{id:activeOutlet,name:activeOutlet}]):string{
 switch(nextQuestion(s)){
 case 'cancelled':return 'Baik, pencatatan dibatalkan. Belum ada pengeluaran yang disimpan.';
 case 'outlet':return (s.blockedOutlet?'Outlet belum cocok atau lebih dari satu. ':'Pengeluaran ini untuk outlet mana? ')+(outlets.length?'Pilih atau sebutkan: '+outlets.map(o=>o.name).join(', ')+'.':'Belum ada outlet terdaftar. Tambahkan outlet dahulu.');
 case 'unpaid':return 'Pengeluaran belum dibayar. Ini catatan arus kas; belum bisa disimpan. Setelah sudah dibayar, sebut metode pembayarannya atau batalkan.';
 case 'date':return 'Tanggal pengeluaran belum jelas. Sebutkan tanggal lengkap, misalnya 23-12-2026, hari ini, atau kemarin.';
 case 'amount':return s.issue==='ambiguousAmount'?'Ada beberapa nominal atau harga satuan. Berapa total yang benar-benar dibayar?':'Berapa total pengeluarannya? Contoh empat puluh lima ribu rupiah.';
 case 'description':return 'Pengeluaran itu untuk apa? Sebutkan barang atau keperluannya.';
 case 'category':return 'Masuk kategori apa: bahan laundry, listrik, air PAM, WiFi, sewa ruko, tabungan sewa, petty cash, operasional, transportasi, atau lainnya?';
 case 'method':return s.issue==='ambiguousMethod'?'Aku mendengar beberapa metode pembayaran. Pilih satu metode yang digunakan.':'Pembayarannya menggunakan tunai, QRIS, transfer, atau metode lainnya?';
 case 'jerrycans':return 'Berapa jerigen detergen yang kamu beli? Sebut jumlah jerigen, atau tidak tahu jika memang belum diketahui.';
 case 'complete':return 'Semua informasi sudah lengkap.';
 }
}
export function applyExpense(previous:ExpenseState,utterance:string,today:string,activeOutlet:string,outlets:Outlet[]=[{id:activeOutlet,name:activeOutlet}]):ExpenseState{
 const text=utterance.trim().slice(0,500),t=text.toLowerCase().replace(/\s+/g,' '),expected=nextQuestion(previous);if(!text)return previous;
 if(/\b(batal(?:kan)?|jangan (?:catat|simpan)|hapus draft|tidak jadi)\b/.test(t))return {...previous,cancelled:true};
 const state:ExpenseState={...previous,issue:undefined,cancelled:false};
 if(expected==='jerrycans'){
  const qty=parseJerrycanAnswer(text);
  if(qty!==null)return {...state,jerrycans:qty};
  if(/^(?:tidak tahu|nggak tahu|gak tahu|belum tahu|bukan jerigen|bukan jirigen|tidak ada|lewati)[.!?]?$/i.test(text))return {...state,jerrycans:null};
 }
 if(hasDetergent(t)||hasDetergent(state.description??'')){
  const qty=parseJerrycans(text);
  if(qty!==null)state.jerrycans=qty;
 }
 if(/\b(belum (?:lunas|bayar|dibayar|beli)|utang|hutang|bayar nanti|rencana|mau beli|akan beli)\b/.test(t))state.unpaid=true;
 else if(state.unpaid&&/\b(sudah (?:lunas|bayar|dibayar))\b/.test(t))state.unpaid=false;
 const exact=outlets.filter(o=>outletAliases(o).includes(normalizeOutlet(t).replace(/^(?:outlet|cabang) /,'')));
 const matches=exact.length?exact:outlets.filter(o=>matchesOutlet(t,o));
 const active=outlets.find(o=>o.name===activeOutlet);
 const explicitActive=/\b(?:outlet|cabang) aktif\b/.test(t);
 const ambiguous=matches.length>1||(matches.length===1&&explicitActive&&matches[0].id!==active?.id)||/\b(?:bukan|jangan|tidak)\b/.test(t)&&matches.length>0;
 if(ambiguous){delete state.outlet;state.blockedOutlet='ambigu';}
 else if(matches.length===1){state.outlet=matches[0];state.blockedOutlet=undefined;}
 else if(explicitActive&&active){state.outlet=active;state.blockedOutlet=undefined;}
 else if(/\b(?:outlet|cabang)\b/.test(t)||expected==='outlet'){delete state.outlet;state.blockedOutlet='belum jelas';}
 const dateMatch=t.match(/\b(\d{4}-\d{2}-\d{2})\b|\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/);
 if(/\b(kemarin lusa|dua hari lalu|2 hari lalu)\b/.test(t))state.date=shift(today,-2);
 else if(/\bkemarin\b/.test(t))state.date=shift(today,-1);
 else if(/\bhari ini\b/.test(t))state.date=today;
 else if(dateMatch){const ds=dateMatch[1]||dateMatch[4]+'-'+dateMatch[3].padStart(2,'0')+'-'+dateMatch[2].padStart(2,'0');if(validDate(ds)&&ds<=today)state.date=ds;else state.issue='date';}
 else if(/\b(tanggal|tgl|bulan lalu|minggu lalu|besok|tadi malam)\b/.test(t)||expected==='date')state.issue='date';
 const a=amounts(t.replace(/\b\d+\s*(?:jirigen|jerigen|jerrycan|jerry\s+can)\b/gi,' '),expected);
 if(a.ambiguity){delete state.amount;state.issue=state.issue||'ambiguousAmount';}
 else if(a.values.length===1)state.amount=a.values[0];
 else if(expected==='amount'&&/\b(seratus|puluh|ratus|sejuta|seribu)\b/.test(t)){state.amount=undefined;}
 const m=methods(t);
 if(m.length>1||/\b(bukan|tidak)\s+(?:tunai|cash|qris|transfer)\b/.test(t)){delete state.method;state.issue=state.issue||'ambiguousMethod';}
 else if(m.length===1&&expected!=='category')state.method=m[0];
 const cat=category(t);if(cat&&!(expected==='method'&&t==='lainnya'))state.category=cat;
 // Only extract a description from the first expense or an explicit answer, never from payment/amount replies.
 if((!state.description||expected==='description')&&!(expected==='outlet'&&!a.values.length)){
 let detail=text.replace(/\bpetty[ -]?cash\b/gi,'petty cash').replace(/\bpetty cash\b/gi,'kas kecil').replace(/^(?:aku|saya|ak)\s+(?:baru\s+)?/i,'');
 for(const o of matches)for(const n of outletAliases(o))detail=detail.replace(new RegExp('\\b'+n.replace(/ /g,'\\s+')+'\\b','gi'),' ');
 for(const span of a.spans)detail=detail.replace(new RegExp(span.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i'),' ');
 detail=detail.replace(/\b(?:bayar(?:\s+pakai|\s+via|\s+dengan)?|dibayar|tunai|cash|qris|transfer|bca|mandiri|bri|bni|kontan|uang kas|hari ini|kemarin|outlet aktif|outlet|cabang)\b/gi,' ').replace(/\b\d{1,4}[-/]\d{1,2}[-/]\d{2,4}\b/g,' ').replace(/\b(?:rp|rupiah|nominal|total|pengeluaran|catat|sebesar|untuk)\b/gi,' ').replace(/[,.!?;:-]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:beli|membeli)\s*$/i,'');
 if(/[a-z]{3,}/i.test(detail)&&!/^\s*(?:lainnya|operasional|petty cash|bahan laundry|listrik dan air|transportasi|sudah lunas|sudah bayar)\s*$/i.test(detail))state.description=detail.slice(0,400);
 else if(expected==='description'&&cat&&detail.length>3)state.description=detail.slice(0,400);
 }
 return state;
}
export function toExpenseDraft(s:ExpenseState,clientId:string):LedgerDraft{
 if(nextQuestion(s)!=='complete'||!s.amount||!s.category||!s.description||!s.outlet||!s.method)throw Error('Informasi pengeluaran belum lengkap.');
 return {client_id:clientId,business_date:s.date,kind:'expense',category:s.category,amount:s.amount,method:s.method,note:hasDetergent(s.description)?withJerrycanNote(s.description,s.jerrycans??null):s.description};
}
