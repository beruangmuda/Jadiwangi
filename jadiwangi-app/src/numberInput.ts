// Indonesian numeric entry. Display grouping dots and a decimal comma;
// no silently converting a decimal rupiah paste into a larger amount.
const group = (digits:string) => (digits.replace(/^0+(?=\d)/,'')||'0').replace(/\B(?=(\d{3})+(?!\d))/g,'.');
const grouped = /^\d{1,3}(?:\.\d{3})+$/;
const digits = /^\d+$/;
const singleEdit=(a:string,b:string)=>{let i=0;while(i<Math.min(a.length,b.length)&&a[i]===b[i])i++;let j=0;while(j<Math.min(a.length-i,b.length-i)&&a[a.length-1-j]===b[b.length-1-j])j++;return a.length-i-j<=1&&b.length-i-j<=1};
export function formatIntegerInput(text:string,previous=''):string{
 const t=text.trim();
 if(!t)return '';
 if(digits.test(t))return group(t);
 if(grouped.test(t)||(/^\d[\d.]*$/.test(t)&&previous.includes('.')&&singleEdit(t,previous)))return group(t.replace(/\./g,''));
 return previous;
}
export function formatDecimalInput(text:string,previous=''):string{
 const t=text.trim();
 if(!t)return '';
 if(t.includes(',')){
  if(!/^(?:\d[\d.]*)?,\d*$/.test(t))return previous;
  const [whole,fraction='']=t.split(',');
  if(whole.includes('.')&&!grouped.test(whole)&&!singleEdit(t,previous))return previous;
  return group(whole.replace(/\./g,''))+','+fraction;
 }
 // Decimal keypad can emit a dot. Make an explicitly entered decimal
 // separator a comma; grouping dots from existing formatted text stay dots.
 if(t==='.'||t===previous+'.'&&/^\d[\d.]*\.$/.test(t))return group(t.slice(0,-1).replace(/\./g,''))+',';
 if(digits.test(t)||grouped.test(t))return formatIntegerInput(t,previous);
 if(previous.includes('.')&&/^\d[\d.]*$/.test(t)&&singleEdit(t,previous))return formatIntegerInput(t,previous);
 if(/^\d*\.\d*$/.test(t)){const [whole,fraction='']=t.split('.');return group(whole)+','+fraction}
 return previous;
}
export function parseLocalizedNumber(text:string):number{
 const s=text.trim();
 if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d*)?$/.test(s))return NaN;
 const n=Number(s.replace(/\./g,'').replace(',','.'));
 return Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER?n:NaN;
}
