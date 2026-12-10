import { openDigs } from '../src/dig-sites.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { archaeologyAt, artefactChat, artefactOption, digStop, openSite, rememberArtefact } from '../worker/artefacts.js';
import { roll, lifeState, publicLife } from '../worker/life.js';
import { freeBuildOption } from '../worker/free-build.js';
import { composeTune, validScore } from '../src/music.js';

test('Ricky discovers digging in loose soil and unfinished batches survive a week',()=>{
  const slot=8000;
  const first=archaeologyAt(null,slot,roll);
  assert.equal(first.batch.entries.length,4);
  const entry=first.batch.entries[0];
  const wandering={slot,from:entry.location,stops:[{mode:'sniff',location:entry.location}],archaeology:first};
  const dig=digStop(first,wandering,slot+8,(s,salt)=>salt===842 ? .11 : roll(s,salt));
  assert.equal(dig.mode,'dig');
  assert.equal(dig.relic,undefined);
  const learnt=archaeologyAt({...wandering,slot:slot+8,stops:[dig]},slot+9,roll);
  assert.equal(learnt.knows,true);
  assert.equal(learnt.digs[0].relic,undefined);
  const kept=archaeologyAt({...wandering,archaeology:learnt},slot+1500,roll);
  assert.equal(kept.batch.index,0);
  const complete={...kept,digs:kept.batch.entries.map((relic,i)=>({at:slot+i+10,point:relic.point,relic}))};
  const newer=archaeologyAt({...wandering,archaeology:complete},slot+1500,roll);
  assert.equal(newer.batch.index,1);
  assert.equal(newer.digs.length,4);
  const life=lifeState(null,slot);
  life.dog={archaeology:complete};
  assert.equal(publicLife(life).dog.archaeology.batch,undefined);
});

test('a discovered artefact can be told, understood and used separately',()=>{
  const life=lifeState(null,8000);
  const batch=archaeologyAt(null,8000,roll).batch;
  const relic=batch.entries.find(item=>item.skill==='weather');
  life.dog={archaeology:{digs:[{relic,location:relic.location}]}};
  const chat=artefactChat(life);
  assert.equal(chat.lines[0].who,'ricky');
  rememberArtefact(life,chat,8001);
  const study=artefactOption(life,8002,roll);
  assert.equal(study.understand,relic.id);
  assert.equal(study.interest,'science');
  assert.equal(life.artefacts[relic.id].understoodAt,undefined);
});

test('free builds choose valid terrain away from the garden and can be revised in place',()=>{
  const state={slot:12000,life:{fieldBuilds:[]}};
  const plan=freeBuildOption(state,[],roll);
  assert.ok(plan.site);
  assert.ok(openSite(plan.site));
  assert.notEqual(plan.location,'garden');
  assert.deepEqual(plan.fieldBuild.point,plan.site);
  state.life.fieldBuilds=[{...plan.fieldBuild,at:11900}];
  state.slot=12500;
  const revision=freeBuildOption(state,[],()=>.1);
  assert.equal(revision.fieldBuild.id,plan.fieldBuild.id);
  assert.deepEqual(revision.site,plan.site);
});

test('the music artefact makes an actual rest in the instrumental score',()=>{
  const tune=composeTune({seed:23,topic:'the shore',interest:'music',phraseRest:true});
  assert.ok(validScore(tune.score));
  assert.ok(tune.score.events.every(([beat])=>beat<16 || beat>=17));
  assert.match(tune.why,/music box/);
});


test('dig holes settle quickly and Rocky can plant directly in the soil Ricky disturbed',()=>{
  const slot=12000;
  const {point,location}=archaeologyAt(null,slot,roll).batch.entries[0];
  const dig={point,location,at:slot};
  assert.deepEqual(openDigs([dig],[],slot+1),[dig]);
  assert.deepEqual(openDigs([dig],[],slot+2),[]);
  const life={dog:{archaeology:{digs:[dig]}},fieldBuilds:[]};
  const selection=freeBuildOption({slot:slot+10,life},[],()=>.1);
  assert.equal(selection.fieldBuild.kind,'tree');
  assert.deepEqual(selection.fieldBuild.point,point);
  assert.match(selection.activity,/where Ricky dug/);
  assert.deepEqual(openDigs([dig],[selection.fieldBuild],slot+1),[]);
  assert.equal(life.dog.archaeology.digs.length,1);
});
