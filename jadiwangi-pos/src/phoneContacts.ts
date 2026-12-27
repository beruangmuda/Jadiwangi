import {Platform} from 'react-native';
import {exactCustomerPhone} from './customerDirectory';
export type ContactResult='created'|'existing'|'permission'|'unavailable'|'skipped';
/** Only on device after a successful order save. Never uploads the phonebook or sends messages. */
export async function ensureCustomerContact(name:string,number:string):Promise<ContactResult>{
 if(Platform.OS==='web')return 'unavailable';
 const normalized=exactCustomerPhone(number);if(!normalized)return 'skipped';
 try{
  const {Contact,ContactField,getPermissionsAsync,requestPermissionsAsync}=await import('expo-contacts');
  let permission=await getPermissionsAsync();if(!permission.granted&&permission.canAskAgain)permission=await requestPermissionsAsync();
  if(!permission.granted||permission.accessPrivileges==='limited')return 'permission';
  // Fetch only numbers, in bounded pages, and compare normalized numbers without changing existing contacts.
  const limit=100;
  for(let offset=0;;offset+=limit){
   const page=await Contact.getAllDetails([ContactField.PHONES],{limit,offset});
   if(page.some(c=>c.phones?.some(p=>{try{return exactCustomerPhone(p.number??'')===normalized}catch{return false}})))return 'existing';
   if(page.length<limit)break;
  }
  await Contact.create({givenName:name.trim(),phones:[{label:'mobile',number:'+'+normalized}]});
  return 'created';
 }catch{return 'unavailable';}
}
