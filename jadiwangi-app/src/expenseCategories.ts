export const expenseCategories=['Detergen','Pewangi','Plastik & Hanger','Dettol','Kertas Print','Air PAM','Listrik PLN','Wifi','Petty Cash','Kasbon'] as const;
export type ExpenseCategory=typeof expenseCategories[number];
export function isExpenseCategory(value:string):value is ExpenseCategory{return expenseCategories.some(c=>c===value);}
const normalize=(v:string)=>v.toLowerCase().trim().replace(/\s+/g,' ');
const rules:ReadonlyArray<[ExpenseCategory,RegExp]>=[
 ['Detergen',/\b(detergen|deterjen|detergent|sabun (?:cuci|laundry))\b/],
 ['Pewangi',/\b(pewangi|parfum|softener|pelicin|pelembut)\b/],
 ['Plastik & Hanger',/\b(plastik|hanger|gantungan(?: baju)?)\b/],
 ['Dettol',/\b(dettol|detol)\b/],
 ['Kertas Print',/\b(kertas|paper|thermal paper|print paper)\b/],
 ['Air PAM',/\b(pam|pdam|air pam|tagihan air|air ledeng)\b/],
 ['Listrik PLN',/\b(listrik|pln|token listrik)\b/],
 ['Wifi',/\b(wifi|wi-fi|wi fi|internet|indihome)\b/],
 ['Petty Cash',/\b(petty[ -]?cash|kas kecil)\b/],
 ['Kasbon',/\b(kasbon|kas bon|uang muka gaji|pinjaman pegawai)\b/],
];
export function matchingExpenseCategories(text:string):ExpenseCategory[]{
 const t=normalize(text);
 const exact=expenseCategories.find(c=>normalize(c)===t);if(exact)return [exact];
 // Combined electric/water bills cannot be automatically attributed to either.
 if(/\blistrik\s*(?:dan|&)\s*air\b/.test(t))return ['Air PAM','Listrik PLN'];
 return rules.filter(([,pattern])=>pattern.test(t)).map(([category])=>category);
}
export function inferExpenseCategory(text:string):ExpenseCategory|undefined{
 const matches=matchingExpenseCategories(text);return matches.length===1?matches[0]:undefined;
}
// Historic rows are never rewritten on read. A clear old label or note is shown
// under the new category; a combined or unclassifiable transaction stays visible.
export function historicalExpenseCategory(row:{category:string;note:string}):ExpenseCategory|undefined{
 const raw=normalize(row.category),canonical=expenseCategories.find(c=>normalize(c)===raw);
 if(canonical)return canonical;
 if(raw==='listrik & air'||raw==='listrik dan air')return inferExpenseCategory(row.note);
 if(raw==='pembayaran gaji/kasbon')return /\b(gaji|upah)\b/.test(normalize(row.note))&&!/\bkasbon\b/.test(normalize(row.note))?undefined:inferExpenseCategory(row.note);
 const specific=inferExpenseCategory(row.category);
 return specific??inferExpenseCategory(row.note);
}
export const unresolvedExpenseLabel='Perlu pilih kategori';
export function displayLedgerCategory(row:{kind:string;category:string;note:string}):string{
 return row.kind==='expense'?historicalExpenseCategory(row)??unresolvedExpenseLabel:row.category;
}
