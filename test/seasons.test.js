import assert from 'node:assert/strict';
import test from 'node:test';
import { celebrations, easterSunday, seasonAt } from '../src/seasons.js';
import { chooseCuriosity } from '../worker/learning-core.js';

const at=time=>seasonAt(Date.parse(time+'Z'));
test('seasonal scenery uses Dubai midnight and movable Gregorian Easter',()=>{
  assert.ok(at('2026-11-30T19:59:59').events.includes('andrews'));
  assert.deepEqual(at('2026-11-30T20:00:00').events.slice(0,2),['christmas','union']);
  assert.ok(at('2026-12-09T12:00:00').snow);
  assert.equal(at('2026-10-31T12:00:00').snow,false);
  assert.equal(new Date(easterSunday(2026)).toISOString().slice(0,10),'2026-04-05');
  assert.equal(new Date(easterSunday(2027)).toISOString().slice(0,10),'2027-03-28');
  assert.ok(at('2027-03-28T12:00:00').events.includes('easter'));
  assert.ok(at('2026-12-31T12:00:00').events.includes('newyear'));
});

test('noticing a holiday can yield a research question alongside unrelated curiosity',()=>{
  const result=Array.from({length:45},(_,slot)=>chooseCuriosity({slot,seasonal:[celebrations.christmas]}));
  assert.ok(result.some(item=>item.title==='Christmas tree'));
  assert.ok(result.some(item=>item.title!=='Christmas tree'));
});
