import test from 'node:test';
import assert from 'node:assert/strict';
import {formatIntegerInput,formatDecimalInput,parseLocalizedNumber} from '../src/numberInput.ts';
test('Indonesian nominal formats while typing, paste and deleting; no decimal-value escalation',()=>{
 assert.equal(formatIntegerInput('1000','100'),'1.000');
 assert.equal(formatIntegerInput('1.0000','1.000'),'10.000');
 assert.equal(formatIntegerInput('10.00','10.000'),'1.000');
 assert.equal(formatIntegerInput('1234567'),'1.234.567');
 assert.equal(formatIntegerInput('9.500'),'9.500');
 assert.equal(formatIntegerInput('1,25','150'),'150');
 assert.equal(formatIntegerInput('1.25','150'),'150');
 assert.equal(formatIntegerInput(''),'');
 assert.equal(formatIntegerInput('0'),'0');
});
test('weight retains fraction and quantity grouping; decimal key dot becomes comma',()=>{
 assert.equal(formatDecimalInput('2.','2'),'2,');
 assert.equal(formatDecimalInput('2,5','2,'),'2,5');
 assert.equal(formatDecimalInput('1.000.','1.000'),'1.000,');
 assert.equal(formatDecimalInput('1.000,5','1.000,'),'1.000,5');
 assert.equal(formatDecimalInput('1200.5'),'1.200,5');
 assert.equal(formatDecimalInput('1234'),'1.234');
 assert.equal(parseLocalizedNumber('1.234,50'),1234.5);
 assert.equal(parseLocalizedNumber('5,25'),5.25);
 assert.equal(parseLocalizedNumber('10.000'),10000);
 assert.ok(Number.isNaN(parseLocalizedNumber('1.25')));
 assert.ok(Number.isNaN(parseLocalizedNumber('a')));
});
