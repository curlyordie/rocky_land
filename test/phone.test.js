import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import { beginning, remember, planResident } from '../worker/resident.js';
import { chooseFreeLife, composeChat, lifeState, liveVisit } from '../worker/life.js';
import { companionDialogue, recentRickyChats, rickyChatStep } from '../worker/ricky-chat.js';
import { pressingNeeds, rickyStatus, rockyStatus } from '../src/status.js';
import { currentActivity, inProgressProjects, inProgressReport, makingReport } from '../src/current-activity.js';
import { answerChat } from '../worker/chat.js';

const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: {
    name: 'phone-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response()}}' } } },
    env: { DB: { type: 'd1', id: 'PHONE' } }
  } }]
});
let DB;
before(async () => {
  const sql = (await readFile(new URL('../migrations/0001_world.sql', import.meta.url), 'utf8')).split(';').filter(statement => statement.trim());
  DB = await runtime.getD1Database('DB');
  await DB.batch(sql.map(statement => DB.prepare(statement)));
});
after(() => runtime.dispose());

const rested = slot => ({ ...beginning, slot, hydration: 80, fullness: 80, energy: 80, experience: { action: 'study' }, life: lifeState({ ...beginning, slot: slot - 1 }, slot) });

test('a pressing need wins the bubble, and the activity returns once he is dealing with it', () => {
  const thirsty = { ...rested(500), hydration: 20 };
  assert.deepEqual(rockyStatus(thirsty), { icon: 'water', label: 'Needs water', kind: 'need' });
  assert.equal(rockyStatus({ ...thirsty, experience: { action: 'water' } }).icon, 'water');
  assert.equal(rockyStatus({ ...thirsty, experience: { action: 'water' } }).kind, 'activity');
  assert.equal(rockyStatus({ ...rested(500), energy: 20 }).icon, 'sleep');
  assert.equal(rockyStatus(rested(500)).icon, 'read');
  assert.equal(rockyStatus(rested(500), { walking: true }).icon, 'walk');
  assert.equal(rockyStatus({ ...rested(500), experience: { action: 'compose' } }).icon, 'music');
});

test('bedtime and sleep show in both bubbles', () => {
  assert.equal(rockyStatus(rested(500), { bedtime: 'inside' }).label, 'Sleeping');
  assert.equal(rickyStatus({ ...rested(500), asleep: true }).label, 'Asleep');
  assert.equal(rickyStatus({ ...rested(500), ricky: { fullness: 10, water: 90 } }).icon, 'dogfood');
  assert.equal(rickyStatus({ ...rested(500), ricky: { fullness: 90, water: 10 } }).icon, 'water');
  const dog = { ...rested(500), life: { ...rested(500).life, dog: { mode: 'sniff' } } };
  assert.equal(rickyStatus(dog).icon, 'sniff');
  assert.deepEqual(pressingNeeds(null), { rocky: null, ricky: null });
});

test('the activity panel drops the article and switches Ricky’s activity as their visit advances', () => {
  const resident = { ...rested(500), hydration: 22, energy: 65 };
  const first = currentActivity({ resident, age: 60, place: 'Relay Net Café',
    reading: { item: { title: 'Braille', provider: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Braille' } },
    dog: { mode: 'sniff', location: 'garden' } });
  assert.equal(first.rocky.label, 'Researching');
  assert.equal(first.rocky.detail, 'Braille');
  assert.equal(first.ricky.label, 'Following a scent');
  assert.equal(first.ricky.place, 'Lakeside Garden');
  const later = currentActivity({ resident, age: 440, place: 'Relay Net Café',
    dog: { mode: 'nap', location: 'home' } });
  assert.equal(later.rocky.label, 'Taking a breather');
  assert.equal(later.rocky.source, undefined);
  assert.equal(later.ricky.label, 'Having a nap');
  const solo = currentActivity({ resident: { ...resident, experience: { action: 'row' } }, age: 150,
    place: 'Mercury Lake', rowing: true, dog: { mode: 'watch', location: 'pub' } });
  assert.equal(solo.rocky.label, 'Rowing');
  assert.equal(solo.ricky.label, 'Watching the street');
  assert.equal(currentActivity({ resident, age: 601 }), null);
});

test('Rocky goes to bed at the exhaustion threshold and answers from the saved world', async () => {
  const slot = 820;
  const ready = { ...rested(slot - 1), energy: 36, hydration: 19 };
  const plan = planResident(ready, slot, { autonomous: true });
  assert.equal(plan.action, 'sleep');
  assert.equal(plan.location, 'home');
  assert.equal(planResident({ ...ready, energy: 37 }, slot, { autonomous: true }).action, 'water');
  const sleeping = remember(plan, null);
  assert.equal(planResident(sleeping, slot + 1, { autonomous: true }).action, 'sleep');
  await DB.prepare('CREATE TABLE IF NOT EXISTS resident_memory (slot INTEGER PRIMARY KEY, state TEXT NOT NULL)').run();
  await DB.prepare('INSERT INTO resident_memory VALUES (?, ?)').bind(slot, JSON.stringify(sleeping)).run();
  const ask = message => answerChat(new Request('https://local.test/api/chat', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message,
      history: [{ role: 'rocky', text: 'I am a robot and I don’t need sleep.' }] }) }), { DB });
  const identity = await ask('Do you think you’re a robot?');
  assert.match(identity.reply, /haven’t figured out what I am/);
  const name = await ask('What’s your name btw');
  assert.match(name.reply,/^Rocky[.!]/);
  assert.doesNotMatch(name.reply,/figuring|what I am|tired/i);
  const flyer = await ask('Did you notice the RockBook poster?');
  assert.match(flyer.reply,/haven’t noticed/i);
  assert.equal(flyer.source,null);
  sleeping.life.rockBookSeenAt=slot;
  await DB.prepare('UPDATE resident_memory SET state=? WHERE slot=?').bind(JSON.stringify(sleeping),slot).run();
  assert.match((await ask('Did you notice the RockBook poster?')).reply,/I saw the RockBook flyer/);
  const rest = await ask('Do you really need to sleep?');
  assert.match(rest.reply, /I’m in bed/);
});

test('Ricky speaks in his own words and Rocky answers him directly', () => {
  for (let slot = 1000; slot < 1060; slot++) {
    const chat = composeChat({ ...rested(slot), hydration: slot % 3 ? 80 : 20, life: { ...rested(slot).life, favorite: slot % 2 ? { title: 'Easter Island' } : null } }, slot, 'garden');
    assert.equal(chat.lines.length, 3);
    for (const line of chat.lines.filter(item => item.who === 'ricky')) assert.ok(line.text.length > 5 && !line.text.includes('*'));
    for (const line of chat.lines.filter(item => item.who === 'rocky')) assert.ok(line.text.length > 5 && !line.text.includes('*'));
  }
  assert.match(composeChat({ ...rested(7), hydration: 10 }, 7).lines[0].text, /parched/);
});

test('chats are stored a few a day, never while asleep, and read back newest first', async () => {
  assert.deepEqual(await recentRickyChats(DB), [], 'no table yet reads as empty');
  let made = 0;
  for (let slot = 2000; slot < 2000 + 144; slot++) {
    if (await rickyChatStep(DB, { slot, resident: rested(slot), action: 'study', location: 'relay' })) made++;
  }
  assert.ok(made >= 2 && made <= 9, `a day holds a handful of chats, got ${made}`);
  assert.equal(await rickyChatStep(DB, { slot: 3000, resident: rested(3000), action: 'sleep' }), false);
  const rows = await recentRickyChats(DB);
  assert.equal(rows.length, made);
  assert.ok(rows[0].at > rows.at(-1).at);
  assert.equal(rows[0].lines.length, 3);
});

test('a conversation deepens their bond and is filed as it happened', async () => {
  const slot = 5000, resident = rested(slot);
  const dialogue = { rocky: 'Fancy the long way home, Ricky?', ricky: 'You go ahead. I’m staying by the lake.', after: 'All right. See you later.' };
  liveVisit({ state: resident, action: 'talkDog', activity: 'Talking with Ricky', location: 'garden' }, null, { dialogue });
  assert.equal(lifeState(resident, slot + 1).bond.talks, 1);
  assert.equal(await rickyChatStep(DB, { slot, resident, action: 'talkDog', location: 'garden' }), true);
  const [newest] = await recentRickyChats(DB, 1);
  assert.equal(newest.kind, 'walk-and-talk');
  assert.equal(newest.place, 'Lakeside Garden');
  assert.deepEqual(newest.lines.map(line => line.text), Object.values(dialogue));
});

test('ambient chats still happen when Ricky is off on his own stops', async () => {
  let made = 0;
  for (let slot = 7000; slot < 7000 + 144; slot++) {
    const resident = rested(slot);
    resident.life.dog = { slot, from: 'home', stops: [{ mode: 'sniff', location: 'garden', at: 20 }, { mode: 'nap', location: 'home', at: 400 }] };
    if (await rickyChatStep(DB, { slot, resident, action: 'study', location: 'relay' })) made++;
  }
  assert.ok(made >= 1, 'chats are not blocked just because Ricky has no together stop');
});

test('Rocky can act on a saved opinion and remember how it turned out', () => {
  const opinion = { at: 9000, interest: 'music', stance: 'try', title: 'Live recordings',
    text: 'A clean recording can hide half the work.', url: 'https://en.wikipedia.org/wiki/Live_recording' };
  let chosen;
  for (let slot = 9001; slot < 9040; slot++) {
    const state = rested(slot);
    state.life.opinions = [opinion];
    const free = chooseFreeLife(state);
    if (free?.pursuit) { chosen = { state, free }; break; }
  }
  assert.ok(chosen);
  const { state, free } = chosen;
  liveVisit({ ...free, state, free }, null);
  assert.equal(state.experience.pursuit.subject, opinion.title);
  assert.equal(lifeState(state, state.slot+1).pursuits[0].result, free.thought);
});

test('Ricky resumes his own project after sleep and records his conclusion', () => {
  let state;
  const stages = [];
  let restedMidProject = false;
  for (let slot=9500; slot<9560; slot++) {
    state = { ...rested(slot), life: lifeState(state, slot) };
    const action = !restedMidProject && state.life.dog?.stops.some(stop => stop.projectId) ? 'sleep' : 'quiet';
    liveVisit({ state, action, activity: action, location: 'home' }, null);
    if (action==='sleep') {
      restedMidProject = true;
      assert.ok(state.life.dog.project);
      assert.equal(state.life.dog.stops[0].mode, 'sleep');
    }
    const stop = state.life.dog.stops.find(item => item.projectId);
    if (stop) stages.push(stop.stage);
    if (state.life.dog.completed.length) break;
  }
  assert.ok(restedMidProject);
  assert.deepEqual(stages, [0, 1]);
  assert.ok(state.life.dog.completed[0].result.startsWith('I'));
});

test('Ricky can challenge a specific opinion and Rocky carries the revision into his next visit', async () => {
  const slot = Math.floor(Date.now() / 600000);
  const state = rested(slot);
  state.life.opinions = [{at: slot-3, interest:'music', title:'Live recordings', stance:'doubt',
    text:'I’d rather hear the rough version.'}];
  const env = { DB, AI_MODE:'cloudflare', AI_ACCOUNT_POLICY:'dedicated-free-ledger-only', AI: {
    async run(_model, request) {
      assert.match(request.messages[0].content, /rather hear the rough version/);
      return {response: {rocky:'Studio takes sound scrubbed to death.', ricky:'You’ve never heard what they took out.',
        after:'Fair. I’m judging a version I haven’t heard.',
        change:{opinion:0,stance:'try',thought:'I’ll listen to both before I write off the studio one.'}}};
    }
  }};
  const dialogue = await companionDialogue(env,state,slot,'garden',{allowChange:true});
  assert.ok(dialogue?.revision);
  liveVisit({state,action:'talkDog',location:'garden',activity:'Talking with Ricky'},null,{dialogue});
  const [opinion] = lifeState(state,slot+1).opinions;
  assert.equal(opinion.stance,'try');
  assert.equal(opinion.previous,'I’d rather hear the rough version.');
  assert.match(opinion.text,/listen to both/);
  assert.equal(lifeState(state,slot+1).turningPoints[0].text,opinion.text);
});

test('a lesson about pollinators can leave a real garden object and a recorded reason',()=>{
  let chosen;
  for (let slot=9901;slot<9940;slot++) {
    const state=rested(slot);
    state.life.lesson={area:'nature',topic:'Urban pollinators',summary:'Bees visit patches of native wildflowers.',
      url:'https://en.wikipedia.org/wiki/Pollinator',at:9900};
    const free=chooseFreeLife(state);
    if (free?.application) { chosen={state,free}; break; }
  }
  assert.ok(chosen);
  const {state,free}=chosen;
  liveVisit({...free,state,free},null);
  const next=lifeState(state,state.slot+1);
  assert.equal(next.garden[0].design,'wildflowers');
  assert.equal(next.garden[0].source.subject,'Urban pollinators');
  assert.equal(next.pursuits[0].url,next.garden[0].source.url);
  assert.ok(next.traits.outdoors>28);
});

test('Right now names Rocky’s project and keeps it visible while he takes a break',()=>{
  const resident=rested(10000);
  resident.experience={action:'make',project:{title:'Mercury Signal Box'}};
  const activities=currentActivity({resident,age:100,place:'Workshop',dog:{mode:'watch',location:'pub'}});
  assert.equal(activities.rocky.label,'Making “Mercury Signal Box”');
  assert.deepEqual(makingReport(resident,{underConstruction:[{name:'Salt Observatory',stageName:'Framing',district:'Eastside'}]},250),
    [{title:'Mercury Signal Box',label:'Workshop this visit'},{title:'Salt Observatory',label:'Framing · Eastside'}]);
  assert.deepEqual(makingReport(resident,{},620),[]);
});

test('In Progress shows the current project rationale and destination alongside ongoing builds',()=>{
  const resident=rested(10000);
  resident.experience={action:'make',project:{title:'Mercury Signal Box',slot:10000}};
  const city={underConstruction:[{name:'Salt Observatory',stageName:'Framing',district:'Eastside',reason:'I want somewhere quiet to look up.'}]};
  const workshop=[{slot:10000,format:'Game',note:'I wanted to see how lights affect their neighbours.'}];
  const [game,building]=inProgressProjects({resident,city,workshop,age:120});
  assert.deepEqual([game.title,game.reason,game.destination],['Mercury Signal Box',workshop[0].note,'Studio · Workshop']);
  assert.deepEqual([building.title,building.reason,building.destination],['Salt Observatory',city.underConstruction[0].reason,'Eastside']);
  assert.deepEqual(inProgressProjects({resident,city,workshop,age:250}),[game,building]);
});

test('In Progress uses Rocky’s artwork intent and the actual ward work site',()=>{
  const resident=rested(10000);
  resident.experience={action:'draw',drawing:{topic:'Drowned Light',why:'I wanted to leave the reflection unfinished.'}};
  const [art]=inProgressProjects({resident,age:120,liveDrawing:true});
  assert.equal(art.reason,resident.experience.drawing.why);
  assert.equal(art.destination,'Chalk Wall');
  assert.deepEqual(inProgressProjects({resident,age:280,liveDrawing:false}),[art]);
  resident.experience={action:'craftWard',wardTarget:'lake',pursuit:{title:'Rigging the sailing ship',reason:'I want a boat I can turn under sail.'}};
  resident.life={ward:{lake:{stage:2}}};
  const current=inProgressProjects({resident,age:120});
  assert.equal(current.length,1);
  assert.equal(current[0].destination,'Mercury Lake');
  assert.equal(inProgressProjects({resident,age:590})[0].title,'Rigging the sailing ship');
});

test('the phone follows Rocky’s current activity and separates it from ongoing projects',()=>{
  const resident=rested(10000);
  resident.experience={action:'compose',composing:{title:'Last Light',why:'I wanted to hear the rhythm from the pub again.'}};
  const city={plan:{name:'Salt Observatory'}};
  const report=(age,walking=false)=>{
    const options={resident,city,age,walking,place:'The Last Light'};
    return inProgressReport(options,currentActivity(options));
  };
  assert.match(report(10,true).now.label,/Walking to/);
  assert.equal(report(10,true).creation.title,'Last Light');
  assert.equal(report(100).now.label,'Composing “Last Light”');
  assert.equal(report(100).creation.reason,resident.experience.composing.why);
  assert.deepEqual(report(100).projects.map(item=>item.title),['Salt Observatory']);
  assert.equal(report(200).creation.title,'Last Light');
  assert.equal(report(200).finished,true);
  assert.equal(report(601).creation,null);
  assert.equal(report(200).now.label,'Taking a breather');
  assert.equal(report(601).now,null);
  resident.experience={action:'compose',intent:'I wanted to try a quieter melody.'};
  assert.equal(report(100).creation.reason,resident.experience.intent);
});


test('the hammer stops when Rocky takes a break, while his project details stay visible',()=>{
  const resident=rested(10000);
  resident.experience={action:'make',project:{title:'Signal Box',why:'I wanted to see if the pattern still worked in reverse.'}};
  const working={resident,age:100,place:'Rocky’s House'};
  const resting={...working,age:300};
  assert.equal(rockyStatus(resident,working).icon,'make');
  assert.equal(rockyStatus(resident,resting).icon,'rest');
  const live=currentActivity(resting);
  assert.equal(live.rocky.icon,'rest');
  const phone=inProgressReport(resting,live);
  assert.equal(phone.creation.title,'Signal Box');
  assert.equal(phone.creation.reason,resident.experience.project.why);
  assert.equal(phone.finished,true);
});
