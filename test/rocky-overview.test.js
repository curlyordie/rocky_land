import assert from 'node:assert/strict';
import test from 'node:test';
import { rockyOverview } from '../src/rocky-overview.js';

test('overview distinguishes what Rocky is doing, learning and where he left his last work',()=>{
  const snapshot={world:{slot:90},resident:{experience:{action:'study'},life:{lesson:{at:90,topic:'Cypress trees',summary:'They keep their needles through winter.'}}},
    workshop:[{type:'zine',title:'Notes',slot:89},{type:'custom',title:'Lantern Game',slot:87}]};
  const live={rocky:{icon:'read',label:'Learning about Cypress trees'}};
  const report=rockyOverview({snapshot,live,progress:{walking:false}});
  assert.equal(report.now.label,live.rocky.label);
  assert.equal(report.learning.active,true);
  assert.equal(report.recent.title,'Lantern Game');
  assert.equal(report.recent.place,'Relay Net Café · Arcade');
  assert.equal(rockyOverview({snapshot,live:{rocky:{icon:'rest'}},progress:{}}).learning.active,false);
});

test('a piece currently being worked on stays out of the last finished work row',()=>{
  const snapshot={world:{slot:90},resident:{latestTune:{slot:85,title:'Dusk'}},workshop:[{slot:90,title:'Lantern Game',type:'custom'}]};
  const report=rockyOverview({snapshot,progress:{creation:{title:'Lantern Game'},finished:false}});
  assert.equal(report.making.title,'Lantern Game');
  assert.equal(report.recent.title,'Dusk');
  assert.match(report.recent.place,/Jukebox/);
});
