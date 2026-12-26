import test from 'node:test';
import assert from 'node:assert/strict';
import {validateJpeg} from '../src/evidence.ts';

test('only bounded, recognizable JPEG files can enter the evidence pipeline',()=>{
 assert.doesNotThrow(()=>validateJpeg(Uint8Array.from([0xff,0xd8,0xff,0xe0,0x00,0xff,0xd9]).buffer));
 assert.throws(()=>validateJpeg(new ArrayBuffer(0)));
 assert.throws(()=>validateJpeg(Uint8Array.from([1,2,3,4,5,6,7]).buffer));
 assert.throws(()=>validateJpeg(Uint8Array.from([0xff,0xd8,0xff,0x00,0x00]).buffer));
 assert.throws(()=>validateJpeg(new ArrayBuffer(2097153)));
});

import {verifyEvidenceCopy} from '../src/evidence.ts';
test('native asynchronous copy must finish before target read and source deletion',async()=>{
 const order:string[]=[];let copied=false;
 const bytes=Uint8Array.from([0xff,0xd8,0xff,0xe0,0x00,0xff,0xd9]).buffer;
 await verifyEvidenceCopy(async()=>{order.push('copy started');await new Promise(resolve=>setTimeout(resolve,10));copied=true;order.push('copy finished')},async()=>{assert.equal(copied,true);order.push('read target');return bytes},()=>order.push('delete source'),()=>order.push('delete target'),bytes.byteLength);
 assert.deepEqual(order,['copy started','copy finished','read target','delete source']);
});
test('copy/read failure preserves original and cleans corrupt destination',async()=>{
 let removedSource=false,removedTarget=false;
 await assert.rejects(verifyEvidenceCopy(async()=>{},async()=>{throw Error('ENOENT')},()=>{removedSource=true},()=>{removedTarget=true},7),/ENOENT/);
 assert.equal(removedSource,false);assert.equal(removedTarget,true);
 await assert.rejects(verifyEvidenceCopy(async()=>{},async()=>Uint8Array.from([0xff,0xd8,0xff,0xd9]).buffer,()=>{removedSource=true},()=>{},7),/belum lengkap/);
 assert.equal(removedSource,false);
});
