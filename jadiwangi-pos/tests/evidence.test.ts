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
