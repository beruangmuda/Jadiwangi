import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceResize,evidenceCompressionSteps,MAX_COMPRESSED_EVIDENCE_BYTES} from '../src/evidenceCompression.ts';
test('proof compression sizes longest edge, portrait or landscape, no upscale',()=>{
 assert.deepEqual(evidenceResize(4032,3024,1280),{width:1280});
 assert.deepEqual(evidenceResize(3024,4032,1280),{height:1280});
 assert.equal(evidenceResize(640,480,1280),null);
 assert.equal(evidenceResize(800,800,800),null);
 assert.equal(MAX_COMPRESSED_EVIDENCE_BYTES,409600);
 assert.ok(evidenceCompressionSteps.every((step,i)=>i===0||step.maxEdge<=evidenceCompressionSteps[i-1].maxEdge&&step.quality<=evidenceCompressionSteps[i-1].quality));
});
