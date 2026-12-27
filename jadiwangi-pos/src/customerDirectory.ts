import {customerNaturalKey,formatCustomerContactName,phoneNumber,loyaltyFlag,type RegisteredCustomer} from './domain.ts';
export type DirectoryCustomer={id:string;name:string;phone:string;ownerInternal?:boolean;loyal?:boolean;lifetimePaid?:number};
export type CustomerLookupQuery={kind:'name'|'phone';value:string};
export const CUSTOMER_SEARCH_DELAY_MS=250;
const phoneCharacters=/^[+\d().\s-]+$/;
export function exactCustomerPhone(input:string):string{
 const value=input.trim();if(!value||!phoneCharacters.test(value))return '';
 const digits=value.replace(/[^0-9]/g,'').replace(/^6208/,'628');
 try{return phoneNumber(digits)}catch{return '';}
}
export function customerLookupQuery(name:string,phone:string,newCustomer:boolean):CustomerLookupQuery|undefined{
 const exact=exactCustomerPhone(phone);
 if(exact)return {kind:'phone',value:exact};
 // Do not send partial phone digits as a directory/name search.
 if(phone.trim())return undefined;
 if(newCustomer)return undefined;
 const value=name.trim();
 if(phoneCharacters.test(value)&&/\d/.test(value)){const normalized=exactCustomerPhone(value);return normalized?{kind:'phone',value:normalized}:undefined;}
 if(value.length<2)return undefined;
 return {kind:'name',value:value.toLocaleLowerCase('id-ID')};
}
export const customerLookupKey=(outletId:string,query:CustomerLookupQuery)=>outletId+'|'+query.kind+'|'+query.value;
export function validateDirectoryResults(value:unknown,query?:CustomerLookupQuery):DirectoryCustomer[]{
 if(!Array.isArray(value)||value.length>25)throw Error('Hasil pencarian pelanggan tidak valid.');
 return value.map(row=>{
  if(!row||typeof row!=='object'||typeof row.id!=='string'||!row.id.trim()||typeof row.name!=='string'||!row.name.trim()||typeof row.phone!=='string'||exactCustomerPhone(row.phone)!==row.phone||(query?.kind==='phone'&&row.phone!==query.value)||(row.ownerInternal!==undefined&&typeof row.ownerInternal!=='boolean')||(row.loyal!==undefined&&typeof row.loyal!=='boolean')||(row.lifetimePaid!==undefined&&(!Number.isSafeInteger(row.lifetimePaid)||row.lifetimePaid<0)))throw Error('Hasil pencarian pelanggan tidak valid.');
  return {id:row.id,name:row.name.trim(),phone:row.phone,...(typeof row.ownerInternal==='boolean'?{ownerInternal:row.ownerInternal}:{}),...(typeof row.loyal==='boolean'?{loyal:row.loyal}:{}),...(row.lifetimePaid===undefined?{}:{lifetimePaid:row.lifetimePaid})};
 });
}
export function mergeDirectoryCustomers(history:RegisteredCustomer[],directory:DirectoryCustomer[],outletName:string):RegisteredCustomer[]{
 const rows=new Map<string,RegisteredCustomer>(),verifiedPhoneFlags=new Map<string,boolean>(),historyLoyalty=new Map<string,{loyal:boolean;lifetimePaid?:number}>(),serverLoyalty=new Map<string,{loyal:boolean;lifetimePaid?:number}>();
 // History is already recent-first and scoped to this outlet.
 for(const row of history){
  const name=formatCustomerContactName(outletName,row.name);
  if(!name)continue;
  const key=customerNaturalKey(name,row.phone);
  if(!rows.has(key))rows.set(key,{...row,name});
  if(typeof row.ownerInternal==='boolean'&&!verifiedPhoneFlags.has(row.phone))verifiedPhoneFlags.set(row.phone,row.ownerInternal);
  const flag=loyaltyFlag(row);if(flag!==undefined&&!historyLoyalty.has(row.phone))historyLoyalty.set(row.phone,{loyal:flag,...(row.lifetimePaid===undefined?{}:{lifetimePaid:row.lifetimePaid})});
 }
 for(const remote of directory){
  // Preserve the authorized directory spelling; canonical prefix never duplicates.
  const name=formatCustomerContactName(outletName,remote.name),key=customerNaturalKey(name,remote.phone),prior=rows.get(key);
  const ownerInternal=typeof remote.ownerInternal==='boolean'?remote.ownerInternal:prior?.ownerInternal??verifiedPhoneFlags.get(remote.phone);
  rows.set(key,{name,phone:remote.phone,directoryId:remote.id,lastOrderAt:prior?.lastOrderAt??'',...(ownerInternal===undefined?{}:{ownerInternal})});
  const flag=loyaltyFlag(remote);
  if(flag!==undefined){const priorFlag=serverLoyalty.get(remote.phone);serverLoyalty.set(remote.phone,{loyal:flag&&(priorFlag?.loyal??true),...(remote.lifetimePaid===undefined?{}:{lifetimePaid:remote.lifetimePaid})});}
 }
 return [...rows.values()].map(row=>{
  const meta=serverLoyalty.get(row.phone)??historyLoyalty.get(row.phone);
  if(!meta)return row;
  return {...row,...meta,lifetimePaid:meta.lifetimePaid,loyal:row.ownerInternal===true?false:meta.loyal};
 });
}
export function filterDirectoryCustomers(rows:RegisteredCustomer[],query:CustomerLookupQuery):RegisteredCustomer[]{
 if(query.kind==='phone')return rows.filter(row=>row.phone===query.value);
 return rows.filter(row=>row.name.toLocaleLowerCase('id-ID').includes(query.value)).sort((a,b)=>Number(b.name.toLocaleLowerCase('id-ID')===query.value)-Number(a.name.toLocaleLowerCase('id-ID')===query.value)||Number(Boolean(b.directoryId))-Number(Boolean(a.directoryId))||b.lastOrderAt.localeCompare(a.lastOrderAt)||a.name.localeCompare(b.name,'id'));
}
export function canCreateCustomer(live:boolean,normalizedPhone:string,matches:RegisteredCustomer[],exactLookupSucceeded:boolean){
 return !!normalizedPhone&&!matches.some(row=>row.phone===normalizedPhone)&&(!live||exactLookupSucceeded);
}
// A delayed response for an earlier query/outlet is never allowed to replace a newer result.
export function createCustomerLookupGate(){
 let generation=0;
 const begin=()=>++generation;
 const cancel=()=>{generation++};
 const current=(ticket:number)=>generation===ticket;
 return {begin,cancel,current};
}
