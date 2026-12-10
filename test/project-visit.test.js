import assert from 'node:assert/strict';
import test from 'node:test';
import { cityLayout, walkable } from '../src/navigation.js';
import { viewingPath } from '../src/world-motion.js';
import { inProgressReport } from '../src/current-activity.js';
import { rockyOverview } from '../src/rocky-overview.js';
import { drawingVisit, tuneVisit, workshopVisit } from '../src/project-destination.js';

test('a project report takes a visitor to the exact outdoor work instead of the nearby landmark',()=>{
  const point=[13.2,-15];
  const resident={experience:{action:'craftWard',site:point,pursuit:{title:'Planted a tree'}}};
  const project=inProgressReport({resident,age:270,location:'university'}).creation;
  assert.deepEqual(project.visit,{point,location:'university'});
  const city=cityLayout();
  const route=viewingPath([4,0],point,city);
  assert.ok(route?.length);
  const end=route.at(-1);
  assert.ok(walkable(end,city.bounds,city.blocks));
  assert.ok(Math.hypot(end[0]-point[0],end[1]-point[1])>=1.75);
});

test('finished works and media retain their own destination',()=>{
  const snapshot={world:{slot:9},resident:{life:{fieldBuilds:[{at:8,kind:'bench',point:[13,-15],location:'university'}]}}};
  assert.deepEqual(rockyOverview({snapshot}).recent.visit,{point:[13,-15],location:'university'});
  assert.equal(workshopVisit({slot:23,type:'custom'}).slot,23);
  assert.equal(workshopVisit({slot:23,type:'zine'}),null);
  assert.equal(tuneVisit({id:7,title:'Some Rain'}).tuneId,7);
  assert.equal(drawingVisit({id:8,topic:'Moonlight'}).drawingId,8);
});
