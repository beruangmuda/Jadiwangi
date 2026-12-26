import type {Evidence} from './domain';
export const PETTY_CONFIRM_DELAY_MS=500;
export type ExpenseReview={note:string;amount:number;evidence:Evidence};
export function prepareExpenseReview(note:string,amount:number,balance:number,evidence:Evidence|undefined,previewReady:boolean,photoBusy:boolean):ExpenseReview|undefined{
 if(!note.trim()||!Number.isSafeInteger(amount)||amount<=0||amount>balance||!evidence?.verified||!evidence.uri||!previewReady||photoBusy)return;
 return {note:note.trim(),amount,evidence:{...evidence}};
}
// Refs (not React state) guard queued presses before a render. An ambiguous
// failure keeps the original payload and request ID so retry is idempotent.
export function createExpenseConfirmationGate(){
 let review:ExpenseReview|undefined,readyAt=0,inFlight=false,attempted=false,completed=false;
 return {
  open(value:ExpenseReview,at:number){if(review||inFlight||completed)return false;review={...value,evidence:{...value.evidence}};readyAt=at+PETTY_CONFIRM_DELAY_MS;return true;},
  back(){if(!review||inFlight||attempted||completed)return false;review=undefined;return true;},
  begin(at:number){if(!review||inFlight||completed||at<readyAt)return;inFlight=true;attempted=true;return review;},
  finish(success:boolean){if(!inFlight)return;inFlight=false;completed=success;},
  attempted(){return attempted;},
  busy(){return inFlight;},
 };
}
