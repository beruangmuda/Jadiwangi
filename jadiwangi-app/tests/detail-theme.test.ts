import test from 'node:test';
import assert from 'node:assert/strict';
import {detailColors as d,detailSurface} from '../src/detailTheme.ts';
function luminance(hex:string){
 const rgb=hex.substring(1).match(/../g)!.map(x=>parseInt(x,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
 return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;
}
test('approved Steel Blue details and text retain readable status and accent contrast',()=>{
 assert.equal(detailSurface.backgroundColor,'#2D4563');
 assert.equal(detailSurface.borderColor,'#587493');
 assert.equal(d.text,'#EDF5FF');assert.equal(d.muted,'#CEDDED');
 for(const text of [d.text,d.muted,d.danger,d.ownerName,'#F6ACD2','#61E1B0','#67DBFF']){
  assert.ok((luminance(text)+0.05)/(luminance(d.fill)+0.05)>=4.5,text);
 }
});
