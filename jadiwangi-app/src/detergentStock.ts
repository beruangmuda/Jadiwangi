export type DetergentStock = {quantity:number;checkedAt:string;purchaseFingerprint:string};

export function parseStockQuantity(value:string):number|null {
 const text=value.trim();
 if(!/^\d+(?:[.,]\d{1,2})?$/.test(text))return null;
 const number=Number(text.replace(',','.'));
 return Number.isFinite(number)&&number>=0&&number<=10000?number:null;
}

/** Only a real, finite, nonnegative count at a valid non-future timestamp can be displayed. */
export function stockStatus(stock:DetergentStock|null|undefined,fingerprint:string,now=Date.now()){
 const time=stock?Date.parse(stock.checkedAt):NaN;
 const valid=!!stock&&Number.isFinite(stock.quantity)&&stock.quantity>=0&&Number.isFinite(time)&&time<=now;
 if(!valid||!stock)return {last:null,confirmed:false,reorder:false};
 const confirmed=stock.purchaseFingerprint===fingerprint;
 return {last:stock,confirmed,reorder:confirmed&&stock.quantity<=1};
}
