import { paintComposition } from '../src/paintings.js';
import { artStyles } from '../src/art-studies.js';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import worker from '../worker/index.js';
import { runTick, SLOT_MS } from '../worker/simulation.js';
import { beginning, planResident } from '../worker/resident.js';
import { chooseSubject, drawingStatements, ensureDrawings, listDrawings, makeDrawing } from '../worker/drawings.js';
import { GALLERY_LIMIT, validStrokes, strokesToSvg } from '../src/drawings.js';
import { makePainting, validPaintingBrief } from '../worker/paintings.js';
import { lifeState } from '../worker/life.js';
import { isPng, strokesToPng } from '../src/png.js';
import { landmarks } from '../src/world-config.js';

const runtime = new Miniflare({
  cf: false, enableDevRegistry: false, telemetry: { enabled: false },
  workers: [{ config: {
    name: 'wall-tests', compatibilityDate: '2025-11-01',
    manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: 'export default {fetch(){return new Response()}}' } } },
    env: { WALL: { type: 'd1', id: 'WALL' }, EMPTY: { type: 'd1', id: 'EMPTY' }, PAINT: {type:'d1',id:'PAINT'} }
  } }]
});
let DB, EMPTY, PAINT;
before(async () => {
  const sql = (await Promise.all(['0001_world.sql', '0002_chat.sql'].map(file => readFile(new URL('../migrations/' + file, import.meta.url), 'utf8'))))
    .join('\n').split(';').filter(statement => statement.trim());
  for (const name of ['WALL', 'EMPTY', 'PAINT']) {
    const db = await runtime.getD1Database(name);
    await db.batch(sql.map(statement => db.prepare(statement)));
    if (name === 'WALL') DB = db; else if (name === 'EMPTY') EMPTY = db; else PAINT=db;
  }
});
after(() => runtime.dispose());

const reading = [
  { title: 'Kessler syndrome', interest: 'science', observation: 'A cascade of orbital collisions could make low orbit unusable. It is a feedback loop.', url: 'https://en.wikipedia.org/wiki/Kessler_syndrome' },
  { title: 'Tardigrade', interest: 'nature', observation: 'Tardigrades survive in space.', url: 'https://en.wikipedia.org/wiki/Tardigrade' },
  { title: 'Ramen', interest: 'cooking', observation: 'Noodles in broth.', url: 'https://en.wikipedia.org/wiki/Ramen' }
];

test('the wall is a labelled place that Rocky can walk to', () => {
  assert.equal(landmarks.wall.name, 'Rocky’s Chalk Wall');
  assert.equal(landmarks.wall.everyday, true);
  assert.equal(landmarks.wall.enter, false);
});

test('Rocky draws on some free visits and never when a need is pressing', () => {
  const slots = Array.from({ length: 400 }, (_, i) => 2_900_000 + i);
  const free = slots.map(slot => planResident({ ...beginning, slot: slot - 1, experience: { action: 'study' } }, slot, { night: false }));
  const drawn = free.filter(plan => plan.action === 'draw');
  assert.ok(drawn.length > 40 && drawn.length < 200, `draws a fair share (${drawn.length})`);
  assert.ok(drawn.every(plan => plan.location === 'wall'));
  const thirsty = slots.map(slot => planResident({ ...beginning, hydration: 5, slot: slot - 1 }, slot, { night: false }));
  assert.equal(thirsty.some(plan => plan.action === 'draw'), false);
  const sleepy = slots.map(slot => planResident({ ...beginning, energy: 10, slot: slot - 1 }, slot, { night: false }));
  assert.equal(sleepy.some(plan => plan.action === 'draw'), false);
  assert.equal(slots.map(slot => planResident(null, slot, { night: true })).some(plan => plan.action === 'draw'), false);
});

test('he draws what he has been reading about, never the same subject twice, and varies the motif', () => {
  const first = chooseSubject({ slot: 11, reading, drawn: [] });
  assert.ok(reading.some(item => item.title === first.topic) || first.topic === 'Ricky');
  const seen = [];
  for (let slot = 100; slot < 108; slot++) {
    const subject = chooseSubject({ slot, reading, drawn: seen, interests: ['history'] });
    assert.ok(subject.topic.length > 2);
    assert.ok(!seen.some(item => item.topic.toLowerCase() === subject.topic.toLowerCase()), `repeat: ${subject.topic}`);
    seen.unshift({ topic: subject.topic, motif: makeDrawing(subject, slot).motif });
  }
  const fallback = chooseSubject({ slot: 5, reading: [], drawn: [{ topic: 'Ricky', motif: 'dog' }], interests: ['the natural world'] });
  assert.equal(fallback.topic, 'the natural world');
  const hobby = chooseSubject({ slot: 12, reading: [], drawn: [{ topic: 'Ricky', motif: 'dog' }], hobbyTopics: [{ topic: 'Stargazing', interest: 'astronomy' }] });
  assert.ok(['Stargazing', 'the night sky'].includes(hobby.topic));
});

test('a drawing visit keeps a small picture, a caption and the reason, and costs no AI call', async () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  const slot = Math.floor(now / SLOT_MS);
  assert.equal(planResident(null, slot, { night: false }).action, 'draw');
  await DB.prepare("CREATE TABLE IF NOT EXISTS knowledge (url TEXT PRIMARY KEY, title TEXT NOT NULL, interest TEXT, source TEXT NOT NULL, observation TEXT NOT NULL, origin TEXT NOT NULL, slot INTEGER, learned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, recalled INTEGER NOT NULL DEFAULT 0, last_recalled_at TEXT)").run();
  await DB.prepare("INSERT INTO knowledge (url,title,interest,source,observation,origin) VALUES ('https://en.wikipedia.org/wiki/Tardigrade','Tardigrade','nature','Tardigrade · Wikipedia','Tardigrades are microscopic animals that survive in space.','research')").run();
  let calls = 0;
  assert.equal(await runTick({ DB, AI_MODE: 'cloudflare', LIFE_MODE:'legacy', AI: { run: () => { calls++; } } }, now), true);
  assert.equal(calls, 0);
  const [drawing] = await listDrawings(DB, 5);
  assert.equal(drawing.slot, slot);
  assert.equal(drawing.topic, 'Tardigrade');
  assert.equal(drawing.motif, 'tardigrade');
  assert.match(drawing.caption, /Tardigrade/);
  assert.match(drawing.why, /microscopic/);
  assert.ok(drawing.strokes.length > 5);
  const tick = await DB.prepare('SELECT location FROM ticks').first();
  assert.equal(tick.location, 'wall');
  const activity = await DB.prepare('SELECT kind, sentence FROM activity').first();
  assert.match(activity.sentence, /Chalk Wall/);
  const state = JSON.parse(await DB.prepare('SELECT state FROM resident_memory ORDER BY slot DESC').first('state'));
  assert.equal(state.experience.action, 'draw');
  assert.match(state.experience.activity, /Tardigrade/);
  assert.equal(await DB.prepare('SELECT COUNT(*) AS n FROM artifacts').first('n'), 0);
});

test('the gallery keeps the newest pictures and the oldest rotate off', async () => {
  assert.equal(await ensureDrawings(DB), true);
  for (let i = 0; i < GALLERY_LIMIT + 6; i++) {
    const drawing = makeDrawing({ topic: 'Topic ' + i, interest: '', why: null }, 5000 + i);
    await DB.batch(drawingStatements(DB, 5000 + i, drawing));
  }
  const all = await listDrawings(DB, 99);
  assert.equal(all.length, GALLERY_LIMIT);
  assert.equal(all[0].topic, 'Topic ' + (GALLERY_LIMIT + 5));
  assert.equal(all.at(-1).topic, 'Topic 6');
  assert.equal((await listDrawings(DB, 3)).length, 3);
  // Same slot twice never doubles up.
  await DB.batch(drawingStatements(DB, 5020, makeDrawing({ topic: 'Duplicate', interest: '' }, 5020)));
  assert.equal(await DB.prepare("SELECT COUNT(*) AS n FROM drawings WHERE topic='Duplicate'").first('n'), 0);
});

test('the drawings API is read-only, bounded and works before anything has been drawn', async () => {
  const ok = await worker.fetch(new Request('https://x.test/api/rocky/drawings?limit=2'), { DB, AI_MODE: 'mock' });
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('Content-Type'), /json/);
  const body = await ok.json();
  assert.equal(body.drawings.length, 2);
  assert.ok(Array.isArray(body.drawings[0].strokes));
  assert.equal(body.drawings[0].strokes[0].p.length >= 2, true);
  const wild = await (await worker.fetch(new Request('https://x.test/api/rocky/drawings?limit=9999'), { DB })).json();
  assert.equal(wild.drawings.length, GALLERY_LIMIT);
  const junk = await (await worker.fetch(new Request('https://x.test/api/rocky/drawings?limit=abc'), { DB })).json();
  assert.equal(junk.drawings.length, GALLERY_LIMIT);
  const post = await worker.fetch(new Request('https://x.test/api/rocky/drawings', { method: 'POST' }), { DB });
  assert.equal(post.status, 405);
  const empty = await worker.fetch(new Request('https://x.test/api/rocky/drawings'), { DB: EMPTY });
  assert.deepEqual((await empty.json()).drawings, []);
});


test('practicing different techniques changes the strokes, and revisions keep the source', () => {
  const subject={topic:'Mercury Lake', interest:'nature'};
  const url='https://en.wikipedia.org/wiki/Ukiyo-e';
  const first=makeDrawing(subject,18004,{style:'ukiyo',practices:0,source:url});
  const revised=makeDrawing(subject,18004,{style:'ukiyo',practices:1,source:url});
  const geometric=makeDrawing(subject,18004,{style:'bauhaus',practices:0,source:'https://en.wikipedia.org/wiki/Bauhaus'});
  assert.equal(first.topic,geometric.topic);
  assert.equal(revised.url,url);
  assert.notEqual(first.why,revised.why);
  assert.notDeepEqual(first.strokes,revised.strokes);
  assert.notDeepEqual(first.strokes,geometric.strokes);
  for(const drawing of [first,revised,geometric]) assert.ok(validStrokes(drawing.strokes));
});

const brief={title:'The Unfinished Arch',intent:'I put the rocks from my reading under Neon Ward’s streetlights.',
  critique:'The violet shadow needs more air.',scene:'street',subject:'custom',palette:'violet',framing:'wide',
  marks:'warm:29,50 36,27 46,23 50,28 43,31 39,50',change:'light'};

test('an original silhouette and its critique can carry through a revision',()=>{
  const slot=180004;
  const state={...beginning,slot,life:lifeState(null,slot)};
  assert.equal(validPaintingBrief({...brief,marks:'light:0,0 2,2 4,4'}),null);
  const first=makePainting(state,{brief:validPaintingBrief(brief)});
  const life={...state.life,paintings:[first.record]};
  const follow=makePainting({...state,life,slot:slot+10},
    {brief:validPaintingBrief({...brief,title:'The Same Arch After Dark',revisit:true,marks:''})});
  assert.equal(follow.record.revision,2);
  assert.equal(follow.record.seed,first.record.seed);
  assert.deepEqual(follow.record.marks,first.record.marks);
  assert.notEqual(follow.record.palette,first.record.palette,'the saved light critique changes the palette');
  assert.notDeepEqual(first.drawing.strokes,follow.drawing.strokes);
  assert.match(strokesToSvg(first.drawing.strokes),/fill-rule="evenodd"/);
});

test('an autonomous draw visit saves an AI-authored painting and renders it through Studio',async t=>{
  const day='2026-12-07';
  const start=Date.parse(day+'T08:00:00Z')/SLOT_MS;
  const slot=Array.from({length:30},(_,i)=>start+i).find(slot=>planResident(null,slot,{autonomous:true}).action==='draw');
  assert.ok(slot);
  t.mock.method(Date,'now',()=>slot*SLOT_MS);
  const DB={prepare:sql=>PAINT.prepare(sql.replaceAll("'now'", "'2026-12-07 09:00:00'")),batch:PAINT.batch.bind(PAINT)};
  let calls=0;
  const AI={run:async(_model,request)=>{
    calls++;
    assert.ok(request.response_format.json_schema.properties.marks);
    assert.ok(request.max_tokens<=220);
    return {response:brief,usage:{prompt_tokens:400,completion_tokens:104}};
  }};
  const env={DB,AI,AI_MODE:'cloudflare',AI_ACCOUNT_POLICY:'dedicated-free-ledger-only'};
  assert.equal(await runTick(env,slot*SLOT_MS),true);
  assert.equal(calls,1);
  const [painting]=await listDrawings(DB);
  assert.equal(painting.topic,brief.title);
  assert.equal(painting.caption,brief.critique);
  assert.ok(painting.strokes.some(mark=>mark.f && mark.p.some(point=>point[0]===46 && point[1]===23)));
  const saved=JSON.parse(await DB.prepare('SELECT state FROM resident_memory').first('state'));
  assert.equal(saved.life.paintings[0].critique,brief.critique);
  assert.equal(saved.life.thought.text,brief.critique);
  const file=await worker.fetch(new Request('https://x.test/media/drawings/'+painting.id+'.png'),env);
  assert.equal(file.status,200);
  assert.ok(isPng(new Uint8Array(await file.arrayBuffer())));
  const studio=await (await worker.fetch(new Request('https://x.test/api/rocky/gallery'),env)).json();
  assert.equal(studio.drawings[0].painting,true);
  assert.equal(studio.drawings[0].why,brief.intent);
});

test('the same composition changes its mark structure across studied media and each saves as PNG', async()=>{
  const composition={scene:'lake',subject:'boat',palette:'violet',framing:'close',revision:1,seed:175};
  const signatures=new Set();
  for (const style of Object.keys(artStyles)) {
    const marks=paintComposition({...composition,style});
    assert.ok(validStrokes(marks),style);
    assert.ok(isPng(await strokesToPng(marks)),style);
    signatures.add(marks.map(mark=>mark.f ? 'fill' : mark.w>2 ? 'dab' : 'line').join(','));
  }
  assert.equal(signatures.size,Object.keys(artStyles).length);
});

test('a run of similar briefs gives way to different subjects, layouts and learned media',()=>{
  const slot=180004;
  const state={...beginning,slot,life:lifeState(null,slot),art:{
    charcoal:{practices:2},ukiyo:{practices:2},pointillism:{practices:2}
  }};
  const repeated={...brief,marks:'',scene:'street',subject:'lantern',framing:'wide'};
  const first=makePainting(state,{brief:validPaintingBrief(repeated)});
  const next=makePainting({...state,slot:slot+10,life:{...state.life,paintings:[first.record]}},
    {brief:validPaintingBrief({...repeated,title:'The Same Lamp in Another Colour',palette:'silver'})});
  assert.notEqual(next.record.subject,first.record.subject);
  const records=[];
  for(let index=0;index<15;index++) {
    const result=makePainting({...state,slot:slot+100+index*10,life:{...state.life,paintings:records.slice(-6)}});
    assert.ok(validStrokes(result.drawing.strokes));
    records.push(result.record);
  }
  assert.ok(new Set(records.map(item=>item.subject)).size>=5);
  assert.ok(new Set(records.map(item=>item.scene)).size>=2);
  assert.ok(new Set(records.map(item=>item.style)).size>=3);
});
