import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchReturns, fetchRound, fetchStage } from '../src/fetch-round.js';
import { fetchPark } from '../src/life-world.js';
import { timedPath } from '../src/world-motion.js';

test('a park visit keeps launching new rounds from the shared clock',()=>{
  assert.equal(fetchRound(4,3,2,3),null);
  assert.deepEqual(fetchRound(5.5,3,2,3),{round:0,time:1,target:2});
  assert.deepEqual(fetchRound(24.5,3,2,3),{round:1,time:1,target:0});
  assert.equal(fetchReturns(false,0),false);
  assert.equal(fetchReturns(false,1),true);
});

test('Ricky reaches each ball and returns before the next launch',()=>{
  for(const target of fetchPark.targets) {
    const chase=timedPath(fetchPark.start,[target],3);
    const back=timedPath(target,[fetchPark.start],1.8);
    assert.ok(chase.duration>0 && back.duration>0);
    assert.equal(fetchStage(.6,chase.duration,back.duration).mode,'chase');
    assert.equal(fetchStage(1.95,chase.duration,back.duration).mode,'pickup');
    assert.equal(fetchStage(2.6,chase.duration,back.duration).mode,'return');
    assert.deepEqual(fetchStage(9,chase.duration,back.duration),{mode:'drop',seconds:1});
  }
});
