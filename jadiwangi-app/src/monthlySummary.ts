export type MonthlySummary={month:string;turnover:number;received:number;expenses:number;annualRent:number|null;source:'pdf'|'manual'};
export function validateMonthlySummary(row:MonthlySummary,todayMonth:string):MonthlySummary{
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(row.month)||row.month<'1900-01'||row.month>todayMonth)throw Error('Periode belum valid.');
 for(const value of [row.turnover,row.received,row.expenses,...(row.annualRent===null?[]:[row.annualRent])])if(!Number.isSafeInteger(value)||value<0)throw Error('Masukkan nominal rupiah bulat, nol atau lebih.');
 if(!['pdf','manual'].includes(row.source))throw Error('Sumber ringkasan tidak valid.');
 return row;
}
export function parseSummaryAmount(input:string):number|null{
 const s=input.trim();if(!/^(0|[1-9]\d*|[1-9]\d{0,2}(?:\.\d{3})+)$/.test(s))return null;
 const value=Number(s.replace(/\./g,''));return Number.isSafeInteger(value)?value:null;
}
