import assert from 'node:assert/strict';
import test from 'node:test';
import { crossesDoor, streetPortal, venueLayout } from '../src/venues.js';
import { cottagePlaces, landmarks, cityLocation } from '../src/world-config.js';
import { walkable, cityLayout } from '../src/navigation.js';

test('doorway crossings work in all orientations and are limited to the opening',()=>{
  for(const front of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const place={center:[4,6],size:[3,4,3],front};
    const from=streetPortal(place,.95), to=streetPortal(place,.64), door=streetPortal(place);
    assert.ok(crossesDoor(from,to,door,front));
    assert.equal(crossesDoor(to,from,door,front),false);
    const alongside=([x,z])=>[x+front[1]*1.1,z-front[0]*1.1];
    assert.equal(crossesDoor(alongside(from),alongside(to),door,front),false);
  }
});

test('cottages and venues have a reachable street entrance and an indoor walk-out threshold',()=>{
  const layout=cityLayout();
  for(const [id,place] of [...cottagePlaces.map(place=>[place.id,place]),['relay',landmarks.relay],['home',landmarks.home]]) {
    assert.equal(cityLocation(id),id);
    assert.ok(walkable(streetPortal(place,.95),layout.bounds,layout.blocks),id);
    const [x,z]=venueLayout(place).exit;
    assert.ok(crossesDoor([x,z-.2],[x,z+.1],[x,z],[0,-1]));
  }
});

test('Ricky can choose independent indoor stops at cottages and completed buildings',async()=>{
  const { lifeState, liveVisit }=await import('../worker/life.js');
  const { beginning }=await import('../worker/resident.js');
  const built=[{id:'rocky-12',name:'Test Gallery',enter:true}];
  const seen=new Set();
  let previous=null;
  for(let slot=30000;slot<31000;slot++) {
    const life=lifeState(previous,slot);
    const state={...beginning,slot,life,experience:{action:'quiet'}};
    liveVisit({state,action:'quiet',location:'garden',activity:'At the garden',built},null);
    const stop=life.dog.stops.find(item=>item.inside);
    if(stop) seen.add(stop.location);
    if(seen.has('rocky-12') && [...seen].some(location=>location.startsWith('cottage-'))) break;
    previous=state;
  }
  assert.ok(seen.has('rocky-12'));
  assert.ok([...seen].some(location=>location.startsWith('cottage-')));
});
