export type WorkQuantities={washingKg:number;ironingKg:number;washingPieces:number};
export type MyProduction={outletId:string;day:string;month:string;today:WorkQuantities;monthToDate:WorkQuantities};
function quantities(value:unknown):value is WorkQuantities{
 if(!value||typeof value!=='object')return false;
 const v=value as WorkQuantities;
 return [v.washingKg,v.ironingKg,v.washingPieces].every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0)&&Number.isSafeInteger(v.washingPieces);
}
export function validateMyProduction(value:unknown,outletId:string):MyProduction{
 const v=value as MyProduction|null;
 if(!v||v.outletId!==outletId||typeof v.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.day)||v.month!==v.day.slice(0,7)||!quantities(v.today)||!quantities(v.monthToDate)||(['washingKg','ironingKg','washingPieces'] as const).some(k=>v.today[k]>v.monthToDate[k]))throw Error('Data produktivitas belum valid.');
 return v;
}
