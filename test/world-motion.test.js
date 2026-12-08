import assert from 'node:assert/strict';
import { test } from 'node:test';
import { landmarks } from '../src/world-config.js';
import { activityPhase, dogAgenda, dogStops, thoughtAt, WORLD_SLOT_MS } from '../src/life-world.js';
import { pathAt, timedPath } from '../src/world-motion.js';
import { entryPhase, venueLayout } from '../src/venues.js';
import { pathBetween } from '../src/navigation.js';

test('a visitor arriving during the same trip sees the same location and a later time moves it forward',()=>{
  const trip=()=>timedPath(landmarks.relay.stop,[landmarks.garden.stop],2.4);
  const path=trip();
  assert.ok(path.duration>1);
  const half=path.duration/2;
  assert.deepEqual(pathAt(path,half),pathAt(trip(),half));
  assert.notDeepEqual(pathAt(path,half).point,pathAt(path,half+1).point);
  assert.deepEqual(pathAt(path,1000).point,landmarks.garden.stop);
  assert.equal(pathAt(path,1000).moving,false);
});

test('the boat and Ricky have independent, non-replaying phases',()=>{
  const slot=180000, epoch=slot*WORLD_SLOT_MS;
  const dog={from:'home',stops:[{location:'garden',mode:'sniff',at:35},{location:'pub',mode:'watch',at:410}]};
  const leaf=dogAgenda(dog,slot,epoch+74000);
  assert.equal(leaf.mode,'sniff');
  assert.deepEqual(dogAgenda(dog,slot,epoch+74000),leaf);
  assert.deepEqual(pathAt(timedPath(dogStops[leaf.from],[dogStops[leaf.location]],2.05),leaf.seconds).point,dogStops.garden);
  const next=dogAgenda(dog,slot,epoch+520000);
  assert.equal(next.mode,'watch');
  assert.equal(next.location,'pub');
  assert.equal(activityPhase('row',22),null);
  assert.ok(activityPhase('row',150)>0);
  assert.equal(activityPhase('row',410),null,'the same outing never starts again');
});

test('a thought appears on the world clock even if nobody opened the game earlier',()=>{
  const slot=180000, epoch=slot*WORLD_SLOT_MS;
  const life={thought:{text:'I’ve just got here.'},asides:[{at:81,text:'The reeds are moving.'}]};
  assert.equal(thoughtAt(life,slot,epoch+72000).text,life.thought.text);
  assert.equal(thoughtAt(life,slot,epoch+210000).text,life.asides[0].text);
});

test('visitors can find Rocky inside and the door closes once he passes it',()=>{
  assert.equal(entryPhase(4,5,105).open,0);
  assert.equal(entryPhase(6,5,105).open,1);
  assert.equal(entryPhase(6,5,105).inside,false);
  assert.equal(entryPhase(21,5,105).inside,true);
  assert.equal(entryPhase(21,5,105).open,0);
  assert.equal(entryPhase(114,5,105).inside,false);
  assert.equal(entryPhase(114,5,105).open,1);
  assert.equal(entryPhase(190,5,105).open,0);
  const rooms=Object.values(landmarks).filter(place=>place.enter!==false).map(venueLayout);
  assert.equal(new Set(rooms.map(room=>JSON.stringify(room.blocks))).size,rooms.length);
  for(const room of rooms) assert.deepEqual(pathBetween(room.door,room.station,room).at(-1),room.station,room.type);
});
