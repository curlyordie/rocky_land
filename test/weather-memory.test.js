import assert from 'node:assert/strict';
import test from 'node:test';
import { WORLD_SLOT_MS } from '../src/life-world.js';
import { weatherAt } from '../src/sky-clock.js';
import { noticeWeather } from '../worker/weather-memory.js';
import { discoverWardEditing, finishWardCraft, wardCraftOptions } from '../worker/ward-craft.js';
import { chooseCuriosity } from '../worker/learning-core.js';

test('Rocky remembers weather he encountered and compares real changes in the visible sky', () => {
  const life = {};
  const start = Date.parse('2026-12-01T00:00:00Z') / WORLD_SLOT_MS;
  for(let slot=start; slot<start+432; slot+=6) noticeWeather(life,slot);
  const notices = life.weather.notices;
  assert.ok(notices.length>1);
  for(const notice of notices) {
    assert.equal(notice.kind,weatherAt(notice.at*WORLD_SLOT_MS).kind);
    assert.match(notice.question,/\?$/);
  }
  const choices=Array.from({length:80},(_,slot)=>chooseCuriosity({slot,seasonal:notices}));
  assert.ok(choices.some(pick=>pick.kind==='experience' && pick.area==='science' && notices.some(notice=>notice.topic===pick.title)));
  assert.ok(choices.some(pick=>!notices.some(notice=>notice.topic===pick.title)));
});

test('Rocky can discover editing through his own work, then accommodate rain or undo a change', () => {
  const roll = () => .2;
  const life = {weather:{notices:[{kind:'rain',at:180},{kind:'rain',at:30}]}};
  assert.equal(discoverWardEditing(life,'walkDog',180,roll),null);
  finishWardCraft(life,{kind:'banner',target:'pub',color:'#e17763',origin:19},20);
  assert.equal(discoverWardEditing(life,'sleep',181,roll),null);
  assert.ok(discoverWardEditing(life,'walkDog',182,roll));
  assert.equal(discoverWardEditing(life,'walkDog',183,roll),null);
  const options=wardCraftOptions(life,200,roll).map(([plan])=>plan.craft);
  const shelter=options.find(craft=>craft.kind==='awning');
  finishWardCraft(life,shelter,200);
  finishWardCraft(life,options.find(craft=>craft.edit==='remove'),210);
  assert.deepEqual(life.ward.works.map(craft=>craft.kind),['awning']);
  const revising=wardCraftOptions(life,400,()=>.7).map(([plan])=>plan.craft);
  assert.equal(revising[0].edit,'revise');
  assert.notEqual(revising[0].color,life.ward.works[0].color);
});
