import {parseLocalizedNumber} from './numberInput.ts';
export type FundReview={id:string;outletId:string;outletName:string;amount:number;balance:number;attempted:boolean};
export function validFundAmount(input:string){
 const n=parseLocalizedNumber(input);
 return Number.isSafeInteger(n)&&n>0&&n<=1_000_000_000;
}
export function createFundReview(input:string,outletId:string,outletName:string,balance:number,id:string):FundReview{
 if(!validFundAmount(input)||!outletId||!id||!Number.isSafeInteger(balance))throw Error('Nominal atau saldo belum valid.');
 return {id,outletId,outletName,amount:parseLocalizedNumber(input),balance,attempted:false};
}
// Confirmation always submits the reviewed snapshot, never a mutable text field.
export function fundPayload(review:FundReview,outletId:string){
 if(review.outletId!==outletId)throw Error('Outlet berubah. Periksa kembali pengisian dana.');
 return {id:review.id,amount:review.amount};
}
export function markFundAttempt(review:FundReview):FundReview{return {...review,attempted:true};}
export function mayEditFund(review:FundReview){return !review.attempted;}
export function matchesStoredFund(review:FundReview,funds:readonly {id:string;amount:number}[]){
 return funds.some(f=>f.id===review.id&&f.amount===review.amount);
}
