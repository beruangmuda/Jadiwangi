// In-memory, bounded and local to an outlet report session. Never persist customer data.
export class ReportCache<T>{
 private values=new Map<string,T>();
 private capacity:number;
 constructor(capacity=12){if(!Number.isInteger(capacity)||capacity<1)throw Error('Invalid cache capacity');this.capacity=capacity}
 get(key:string):T|undefined{return this.values.get(key)}
 set(key:string,value:T){this.values.delete(key);this.values.set(key,value);while(this.values.size>this.capacity){const oldest=this.values.keys().next().value;if(oldest===undefined)break;this.values.delete(oldest)}}
 clear(){this.values.clear()}
}
