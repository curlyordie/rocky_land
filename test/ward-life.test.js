import assert from 'node:assert/strict';
import test from 'node:test';
import { galleryChangedAt, mothPrint, treeStage, wardRecap } from '../src/ward-life.js';
import { venueResources } from '../src/venue-resources.js';
import { finishWardCraft, wardCraftOptions } from '../worker/ward-craft.js';

test('gallery exhibits rotate on the ward clock and the phone recap includes at most three new changes',()=>{
  const slot=3000000;
  const featured=venueResources({theme:'gallery'},slot).featured;
  assert.notEqual(featured.id,venueResources({theme:'gallery'},slot+72).featured.id);
  assert.ok(galleryChangedAt(slot)<=slot);
  const snapshot={resident:{life:{dog:{cache:{at:slot}},cafeChat:{}}},city:{log:[]},workshop:[{slot:slot-2,title:'A small game'}]};
  assert.deepEqual(wardRecap({snapshot,since:slot,slot,featured}),[]);
  const changed=wardRecap({snapshot,since:slot-144,slot,featured});
  assert.equal(changed.length,3);
  assert.match(changed[0].text,/Ricky left a ball/);
  assert.ok(changed.every(item=>item.at<=slot));
  assert.ok(treeStage(slot,slot+500)>treeStage(slot,slot+20));
});

test('a print discussed in After Hours can lead to one optional stencil',()=>{
  const slot=3000000;
  const print=mothPrint(slot-10);
  const life={cafeChat:{exchanges:[{slot:slot-10,print}]}};
  const [[plan]]=wardCraftOptions(life,slot,()=>.1);
  assert.equal(plan.craft.kind,'stencil');
  assert.match(plan.craft.reason,/Moth/);
  finishWardCraft(life,plan.craft,slot);
  assert.equal(life.ward.works[0].target,'relay');
  assert.ok(!wardCraftOptions(life,slot+20,()=>.1).some(([plan])=>plan.craft.kind==='stencil'));
});
