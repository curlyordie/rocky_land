import { weatherAt } from '../src/sky-clock.js';
import { finishFieldwork } from '../worker/fieldwork.js';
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

test('Ricky remembers what he found on his own and sometimes chooses to let Rocky row alone',()=>{
  let state=baseline;
  const boat=new Set();
  for(let slot=baseline.slot+1;slot<baseline.slot+55;slot++) {
    const plan=planResident(state,slot,{autonomous:true});
    Object.assign(plan,{action:slot%4===0 ? 'row' : 'quiet',location:slot%4===0 ? 'lake' : 'garden',interest:'nature',free:null});
    remember(plan,null,null);
    liveVisit(plan,null);
    state=plan.state;
    const stops=state.life.dog.stops;
    assert.ok(stops.filter(stop=>stop.mode!=='together').every(stop=>stop.location!==plan.location));
    if(plan.action==='row') boat.add(stops.some(stop=>stop.mode==='together'));
  }
  assert.deepEqual(boat,new Set([true,false]));
  assert.ok(Object.values(state.life.dog.familiarity).some(count=>count>2));
  assert.ok(state.life.dog.learned.some(item=>item.text.includes('Ricky')));
});

test('Rocky keeps a distinct takeaway for each subject even when a proposed reply repeats',()=>{
  let state=baseline;
  const repeated='That’s fascinating.';
  for(const [i,interest] of ['science','history','music'].entries()) {
    const plan=planResident(state,baseline.slot+i+1,{autonomous:true});
    const finding={title:['Parallax','Petra','Theremin'][i],source:'Article',
      observation:'Shapes that were common at the time are now considered unusual.',url:'https://en.wikipedia.org/wiki/'+interest};
    Object.assign(plan,{action:'study',activity:'Reading',location:'relay',interest,free:null});
    remember(plan,finding,{findings:[finding]});
    liveVisit(plan,finding,{voice:{thought:repeated}});
    state=plan.state;
    assert.equal(state.session.view,state.life.thought.text);
  }
  const opinions=state.life.opinions.map(item=>item.text);
  assert.equal(new Set(opinions).size,3);
  assert.ok(!opinions.includes(repeated));
});

test('visitor leads can fade while Rocky keeps his own work and takes care of his needs',()=>{
  const life = lifeState(null,baseline.slot);
  life.idea={title:'A ward puzzle',design:'Leave one route open through the lights.',at:baseline.slot,type:'circuit'};
  const plan=planResident({...baseline,life},baseline.slot+1,{autonomous:true,visitorTopic:'Tin whistles',night:true});
  assert.equal(plan.action,'sleep');
  assert.equal(plan.state.life.intentions.find(item=>item.source==='chat').step,'learn');
  const later=planResident(plan.state,baseline.slot+38,{autonomous:true,night:true});
  const intentions=publicResident(later.state).life.intentions;
  assert.equal(intentions.find(item=>item.subject==='Tin whistles').status,'faded');
  assert.equal(intentions.find(item=>item.subject==='A ward puzzle').status,'considering');
  assert.ok(intentions.every(item=>!item.results.length));
});


test('Rocky can choose to sail his finished ship after a long break in self-directed mode', () => {
  const life=lifeState(null,baseline.slot);
  life.ward={lake:{kind:'ship',stage:3,at:baseline.slot-70}};
  const previous={...baseline,location:'garden',life};
  const options={autonomous:true,selfDirected:true};
  const slots=Array.from({length:144},(_,i)=>baseline.slot+i+1);
  const sail=slots.map(slot=>planResident(previous,slot,options)).find(plan=>plan.action==='row');
  assert.ok(sail);
  remember(sail,null,null);
  liveVisit(sail,null);
  assert.equal(sail.state.experience.sailing,true);
  const recent={...previous,lastRow:baseline.slot};
  assert.ok(slots.slice(0,23).every(slot=>planResident(recent,slot,options).action!=='row'));
  assert.notEqual(planResident({...previous,energy:10},sail.state.slot,options).action,'row');
});

test('a verified shelter changes Rocky’s route on a later rainy visit and survives reload', () => {
  const start=baseline.slot;
  const slot=Array.from({length:10000},(_,offset)=>start+offset).find(slot=>weatherAt(slot*600000).kind==='rain');
  assert.ok(slot);
  const point=[-10.4,-3.1];
  const shelter={id:91,kind:'shelter',point,at:slot-5};
  const life=lifeState(null,slot-1);
  life.fieldBuilds=[shelter];
  life.fieldwork={want:'Find cover',location:'relay',criterion:'cover',anchor:point,phase:'verify',results:[]};
  const state={...baseline,life,slot:slot-2,experience:{},view:''};
  finishFieldwork(state,{free:{fieldwork:'verify'},location:'relay'});
  assert.equal(life.fieldNotes[0].objectId,shelter.id);
  const previous={...baseline,slot:slot-1,location:'relay',life:JSON.parse(JSON.stringify(life))};
  const options={autonomous:true,selfDirected:true};
  const plan=planResident(previous,slot,options);
  assert.equal(plan.free.fieldwork,'reuse');
  assert.deepEqual(plan.free.site,point);
  remember(plan,null,null);
  finishFieldwork(plan.state,plan);
  assert.deepEqual(plan.state.life.fieldworkReuse.visit.point,point);
  assert.equal(plan.state.life.lastShelterUse,slot);
  assert.notEqual(planResident(plan.state,slot+1,options).free?.fieldwork,'reuse');
  assert.notEqual(planResident({...previous,life:{...previous.life,fieldBuilds:[]}},slot,options).free?.fieldwork,'reuse');
  const moved={...shelter,point:[point[0]+1,point[1]]};
  assert.notEqual(planResident({...previous,life:{...previous.life,fieldBuilds:[moved]}},slot,options).free?.fieldwork,'reuse');
});
