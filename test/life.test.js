import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beginning, planResident, publicResident, remember } from '../worker/resident.js';
import { chooseFreeLife, lifeState, liveVisit } from '../worker/life.js';
import { projectHtml } from '../worker/workshop.js';

const baseline={ ...beginning, slot:180000, energy:88, hydration:90, fullness:85 };
const evidence={title:'A vanished bird',observation:'The last bird died and the colony was lost.',url:'https://en.wikipedia.org/wiki/Dodo'};
const profile={hobbies:[{id:'birdwatching',label:'birdwatching',interest:'nature',status:'active',strength:9}]};

test('reading can leave Rocky sad, which changes the likelihood of his next activities',()=>{
  const plan=planResident(baseline,180001,{autonomous:true,profile});
  Object.assign(plan,{action:'study',activity:'Reading about a bird',interest:'nature',location:'relay',free:null});
  remember(plan,{...evidence,source:'Dodo'},null);
  liveVisit(plan,evidence);
  assert.equal(plan.state.life.mood.kind,'Sad');
  assert.equal(plan.state.life.mood.source,evidence.url);
  assert.ok(plan.state.life.traits.empathy>39);
  const count=kind=>Array.from({length:180},(_,i)=>{
    const state={...baseline,slot:180002+i,life:{...plan.state.life,mood:{kind},free:['draw']}};
    const choice=chooseFreeLife(state,profile);
    return choice?.action;
  }).filter(action=>action==='quiet' || action==='talkDog').length;
  assert.ok(count('Sad')>count('Motivated'));
});

test('hobbies, diary entries and encounters are recorded from things Rocky actually does',()=>{
  const plan=planResident(baseline,180001,{autonomous:true,profile});
  const free={action:'practice',location:'garden',interest:'nature',activity:'Watching birds',thought:'I counted two along the bank.',hobby:profile.hobbies[0]};
  Object.assign(plan,{...free,free});
  remember(plan,null,null);
  liveVisit(plan,null,{visitor:1800000});
  const {life}=plan.state;
  assert.equal(life.habits.birdwatching.count,1);
  assert.equal(life.journal[0].where,'Lakeside Garden');
  assert.ok(life.encounter.text);
  const next={state:{...plan.state,slot:180002,life:lifeState(plan.state,180002)},action:'diary',location:'home',
    activity:'Writing in the diary',interest:'art',free:{thought:'I stopped to write.'}};
  next.state.experience={action:'diary'};
  const diary=liveVisit(next,null);
  assert.match(diary,/Lakeside Garden.*two along the bank/);
  assert.equal(next.state.life.lastDiary,180002);
  assert.equal(life.journal.length,1,'old memory remains intact');
  assert.ok(next.state.life.asides.length);
  assert.ok(next.state.life.asides.every(aside=>!life.asides.some(old=>old.text===aside.text)));
});

test('a project escaping outside text is still a standalone original game',()=>{
  const html=projectHtml({slot:180000,type:'trail',topic:'A lake',title:'<script>alert(1)</script>',note:'Lights & rocks'});
  assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html,/<script>alert/);
  assert.match(html,/Find the three lanterns/);
  assert.match(html,/data-seed="180000"/);
});

test('saved visitors from before the life update have a mood, a thought and a dog schedule immediately',()=>{
  const state={...baseline,location:'relay',view:'That passage deserves a second look.',
    experience:{action:'study',activity:'Reading an old note'}};
  const result=publicResident(state,{location:'relay',slot:state.slot});
  assert.equal(result.life.mood.kind,'Curious');
  assert.equal(result.life.thought.text,state.view);
  assert.equal(result.life.thought.where,'Relay Net Café');
  assert.equal(result.life.dog.stops.length,2);
  assert.ok(result.life.dog.stops.every(stop=>stop.mode!=='together'));
});
