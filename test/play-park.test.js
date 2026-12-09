import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchPark } from '../src/life-world.js';
import { cityLayout, pathBetween, walkable } from '../src/navigation.js';
import { landmarks } from '../src/world-config.js';
import { beginning } from '../worker/resident.js';
import { lifeState, liveVisit } from '../worker/life.js';

test('the launcher, landing spots and park entrance are reachable',()=>{
  const layout=cityLayout();
  for (const point of [landmarks.playpark.stop,...fetchPark.targets]) {
    assert.ok(walkable(point,layout.bounds,layout.blocks),String(point));
    assert.deepEqual(pathBetween(fetchPark.start,point,layout).at(-1),point);
  }
});

test('Ricky can discover the park and fetch on his own, with observation only when Rocky is there',()=>{
  let previous=null, sawDiscovery=false, sawFetch=false, sawTogether=false;
  for(let slot=10000;slot<10500;slot++) {
    const life=lifeState(previous,slot);
    const action=sawFetch && slot%2===0 ? 'watchFetch' : 'quiet';
    const state={...beginning,slot,life,experience:{action}};
    const location=action==='watchFetch' ? 'playpark' : 'garden';
    liveVisit({state,action,location,activity:'Out in the ward'},null);
    const fetch=life.dog.stops.find(stop=>stop.mode==='fetch');
    if(life.dog.familiarity.playpark) sawDiscovery=true;
    if(fetch) {
      assert.ok(sawDiscovery);
      if(action==='watchFetch') {
        assert.equal(life.fetchObservedAt,slot);
        sawTogether=true;
      } else {
        assert.notEqual(life.fetchObservedAt,slot);
        sawFetch=true;
      }
    }
    previous=state;
    if(sawTogether) break;
  }
  assert.ok(sawFetch && sawTogether);
});
