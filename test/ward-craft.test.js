import { CatmullRomCurve3, Vector3 } from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import { wardCraftOptions, finishWardCraft } from '../worker/ward-craft.js';
import { heightAt, pier, sailingWaypoints, setLakeInlet, waterDistance, waterLevel } from '../src/world-map.js';

test('a maritime question can develop into a persistent three-visit construction project', () => {
  const roll = () => .2;
  const life = {opinions:[]};
  assert.deepEqual(wardCraftOptions(life,100,roll),[]);
  life.lesson = {topic:'Sea shanties',summary:'Work songs kept sailors in step.',url:'https://en.wikipedia.org/wiki/Sea_shanty',at:99};
  const [first] = wardCraftOptions(life,100,roll);
  assert.equal(first[0].craft.stage,1);
  for (const [slot, expectation] of [[100,1],[106,2],[112,3]]) {
    const [option] = wardCraftOptions(life,slot,roll);
    assert.equal(option[0].craft.stage,expectation);
    finishWardCraft(life,option[0].craft,slot);
  }
  assert.equal(life.ward.lake.stage,3);
  assert.equal(life.ward.lake.url,life.lesson.url);
  assert.deepEqual(wardCraftOptions(life,121,roll),[]);
});

test('Rocky can work on existing facades and replace one feature without clearing the rest', () => {
  const roll = () => .2;
  const life = {opinions:[]};
  for (const [slot,title,kind] of [[100,'Street art','graffiti'],[110,'Heraldry','banner'],[120,'Gothic architecture','architecture'],[130,'Pigments','paint'],[140,'Murals','graffiti']]) {
    life.lesson = {topic:title,summary:'Something he was curious about.',url:'https://en.wikipedia.org/wiki/'+title,at:slot-1};
    const [[{craft}]] = wardCraftOptions(life,slot,roll);
    assert.equal(craft.kind,kind);
    assert.notEqual(craft.target,'garden');
    finishWardCraft(life,craft,slot);
  }
  assert.deepEqual(life.ward.works.map(item=>item.kind),['graffiti','paint','architecture','banner']);
});

test('the new inlet adds navigably distinct water beyond the old lake shore', () => {
  const point=[27,-46.5];
  assert.ok(waterDistance(point)>0);
  try {
    setLakeInlet(true);
    assert.ok(waterDistance(point)<0);
    assert.ok(heightAt(...point)<waterLevel);
    assert.ok(waterDistance([22,-24.15])>0,'the pier approach stays above water');
  } finally {setLakeInlet(false);}
});


test('the expanded inlet stays connected and the full sailing circuit clears the shoreline', () => {
  const inlet=[29,-49];
  const oldHeight=heightAt(...inlet);
  assert.ok(waterDistance(inlet)>0);
  const harbor=[pier.center[0]+pier.dir[0]*pier.length/2+1.25,pier.center[1]+pier.dir[1]*pier.length/2+.4];
  const track=new CatmullRomCurve3([harbor,...sailingWaypoints].map(([x,z])=>new Vector3(x,0,z)),true,'centripetal');
  try {
    setLakeInlet(true);
    assert.ok(heightAt(...inlet)<waterLevel);
    for (const {x,z} of track.getPoints(360)) {
      assert.ok(waterDistance([x,z]) < -2,`boat clearance at ${x}, ${z}`);
    }
  } finally {
    setLakeInlet(false);
  }
  assert.equal(heightAt(...inlet),oldHeight);
});
