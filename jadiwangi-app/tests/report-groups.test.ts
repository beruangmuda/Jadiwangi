import test from 'node:test';
import assert from 'node:assert/strict';
import {reportGroups} from '../src/reportGroups.ts';
test('annual remains separate; expense and COGS are last among all report groups',()=>{
 assert.deepEqual(reportGroups.map(g=>g.id),['salary','finance','transactions','products','customers','closing','expenses','cogs']);
 assert.deepEqual(reportGroups.map(g=>g.icon),['01','02','03','04','05','06','07','08']);
 assert.equal(new Set(reportGroups.map(g=>g.id)).size,8);
});
