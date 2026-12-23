import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import worker from '../worker/index.js';
import { runTick, SLOT_MS } from '../worker/simulation.js';
import { beginning, planResident } from '../worker/resident.js';
import { chooseSubject, drawingStatements, ensureDrawings, listDrawings, makeDrawing } from '../worker/drawings.js';
import { GALLERY_LIMIT, validStrokes, strokesToSvg } from '../src/drawings.js';
import { developDrawing, drawingIdea, makePainting, paintingRequest, validPaintingBrief } from '../worker/paintings.js';
import { lifeState } from '../worker/life.js';
import { groupWallDrawings, wallDrawing, wallGallery } from '../src/wall.js';
import { isPng, rasterise, strokesToPng } from '../src/png.js';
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

const brief={title:'The Unfinished Arch',intent:'I put the rocks from my reading under the streetlights.',
  critique:'The violet shadow needs more air.',style:'Stained-glass noir',
  marks:'f a83bd2 29,50 36,27 46,23 50,28 43,31 39,50;e fc8 64,15 4,8;l 3f4 .6 8,9 9,11 12,9'};

test('Rocky authors every mark and can build on an earlier piece',async()=>{
  const slot=180004;
  const state={...beginning,slot,life:lifeState(null,slot)};
  assert.equal(validPaintingBrief({...brief,marks:'f red 0,0 2,2 4,4'}),null);
  assert.equal(validPaintingBrief({...brief,marks:'l abc 1 1,2 3,99'}),null);
  const {schema}=paintingRequest(state);
  assert.equal(schema.properties.style.enum,undefined);
  assert.equal(schema.properties.subject,undefined);
  assert.equal(schema.properties.scene,undefined);
  assert.equal(makePainting(state),null);
  const first=makePainting(state,{brief:validPaintingBrief(brief)});
  assert.equal(first.drawing.strokes.length,3);
  assert.equal(first.drawing.strokes[0].hex,'#a83bd2');
  assert.match(strokesToSvg(first.drawing.strokes),/fill="#a83bd2"/);
  const png=await strokesToPng(first.drawing.strokes);
  assert.ok(isPng(png));
  // First full-strength foreground color in the PNG palette.
  assert.deepEqual([...png.slice(53,56)],[0xa8,0x3b,0xd2]);
  const life={...state.life,paintings:[first.record]};
  const follow=makePainting({...state,life,slot:slot+10},
    {brief:validPaintingBrief({...brief,revisit:true,marks:'l fff 1 1,1 3,3'})});
  assert.equal(follow.record.revision,2);
  assert.deepEqual(follow.drawing.strokes.slice(0,3),first.drawing.strokes);
  assert.equal(follow.drawing.strokes.length,4);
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
    assert.ok(request.max_tokens<=256);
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
  assert.equal(studio.drawings[0].study.style,brief.style);
});

test('Rocky rejects near-identical layouts across titles and palettes and waits for authored art', () => {
  const state={slot:180004,life:lifeState(null,180004)};
  state.life.insights=[{at:20,title:'Pointillism',summary:'Separate colour marks can blend at a distance.',url:'https://example.test/study',style:'pointillism'}];
  const free={directed:{subject:'Late light',study:20},interest:'art'};
  const idea=drawingIdea(state,free,[]);
  assert.equal(idea.insight.at,20);
  assert.match(paintingRequest(state,null,idea).prompt.currentIdea.study.takeaway,/blend at a distance/);
  assert.equal(developDrawing(state,free,idea),null);
  const first=validPaintingBrief({...brief,marks:'f a83bd2 20,40 40,15 60,40;l fff 1 10,30 60,30'});
  const second=validPaintingBrief({...brief,title:'A different title',style:'New style',marks:'f 123 21,41 41,15 59,40;l 987 1 11,31 60,30'});
  const {drawing}=developDrawing(state,free,idea,first);
  assert.equal(drawing.url,'https://example.test/study');
  assert.equal(developDrawing(state,free,drawingIdea(state,free,[drawing]),second),null);
});

test('Rocky’s authored layout and palette survive a new painting and its revision', () => {
  const state={slot:180004,life:lifeState(null,180004)};
  const marks='f 234 0,0 100,0 100,64 0,64;f f81 15,40 60,28 60,51 15,53;f bdc 35,29 43,14 55,23;'+
    'e f81 73,15 5,5;l bdc 1 12,59 55,53;l 234 2 18,42 59,30;l bdc 1 20,47 40,44';
  const original={directed:{subject:'Late light',styleName:'Glass dusk',marks},interest:'art',thought:'An experiment with warm light.'};
  const first=developDrawing(state,original,drawingIdea(state,original,[]));
  assert.deepEqual([...new Set(first.drawing.strokes.map(stroke=>stroke.hex))],['#223344','#ff8811','#bbddcc']);
  assert.equal(first.drawing.strokes.length,7);
  assert.equal(first.drawing.motif,'painting-open-1:Glass dusk');
  state.life.practice=[{...first.record,at:state.slot}];
  state.slot++;
  const edit={directed:{subject:'Late light',previous:state.slot-1,composition:'off-center'},
    interest:'art',thought:'Moving the light off-centre.'};
  const revision=developDrawing(state,edit,drawingIdea(state,edit,[first.drawing]));
  assert.equal(revision.record.parent,state.slot-1);
  assert.notDeepEqual(first.drawing.strokes,revision.drawing.strokes);
  assert.deepEqual(first.drawing.strokes.map(stroke=>stroke.hex),revision.drawing.strokes.map(stroke=>stroke.hex));
  const wall=wallGallery([revision.drawing,first.drawing,{topic:'Garden sculpture'},{topic:'The pier'},{topic:'the pier'}]);
  assert.deepEqual(wall.map(drawing=>drawing.topic),['Garden sculpture','The pier']);
});

test('brushes survive the drawing store and preserve size, colour and opacity in exports', async () => {
  const slot = 180006;
  const state = {...beginning, slot, life:lifeState(null, slot)};
  const marks = 'b ink f00 4 1 2,5 40,5;b dry 0f0 1 1 2,16 40,16;b stipple 00f 2 1 2,26 40,26;b wash fff 8 .25 2,40 40,40';
  const { drawing } = makePainting(state, {brief:validPaintingBrief({...brief, marks})});
  assert.equal(validPaintingBrief({...brief, marks:'b mystery fff 1 1 1,1 2,2'}), null);
  assert.equal(validPaintingBrief({...brief, marks:'b wash fff 1 2 1,1 2,2'}), null);
  await ensureDrawings(DB);
  await DB.batch(drawingStatements(DB, slot, drawing));
  const stored = (await listDrawings(DB)).find(item => item.slot === slot);
  assert.deepEqual(stored.strokes, drawing.strokes);
  const svg = strokesToSvg(stored.strokes);
  assert.match(svg, /stroke="#ff0000" stroke-width="4"/);
  assert.match(svg, /stroke="#ffffff" stroke-width="8"[^>]*opacity="0.25"/);
  assert.deepEqual(drawing.strokes.map(stroke => stroke.brush), ['ink','dry','stipple','wash']);
  const { pixels, width } = rasterise(drawing.strokes, 5);
  const pixel = (x, y) => [...pixels.slice((y * width + x) * 3, (y * width + x) * 3 + 3)];
  assert.deepEqual(pixel(70, 25), [255, 0, 0]);
  assert.deepEqual(pixel(70, 200), [80, 81, 96]);
  assert.notDeepEqual(pixel(24, 130), pixel(31, 130));
  const png = await strokesToPng(drawing.strokes);
  assert.ok(isPng(png));
  assert.equal(png[25], 2);
});


test('the wall leaves the live canvas empty until Rocky has a drawing for this visit', () => {
  const prior={slot:180000};
  const newest={slot:180001};
  assert.equal(wallDrawing([prior],180001,true),null);
  assert.equal(wallDrawing([newest,prior],180001,true),newest);
  assert.equal(wallDrawing([prior],180001,false),prior);
});

test('small added details do not make the same composition a new gallery image', () => {
  const main={strokes:[
    {f:true,w:0,p:[[10,40],[20,15],[35,40]]},
    {f:true,w:0,p:[[48,10],[64,20],[49,40]]},
    {w:3,p:[[28,34],[70,26]]}
  ]};
  const copy={strokes:[...main.strokes,...Array.from({length:8},(_,i)=>({w:1,p:[[70+i,42],[71+i,42]]}))]};
  assert.deepEqual(groupWallDrawings([main,copy]),{distinct:[main],similar:[copy]});
});

test('sketch marks with # hex colours, a missing brush name or decimal points still validate', () => {
  // Live failed sketch steps: slots 2996647 and 2996657.
  const live1=validPaintingBrief({...brief, marks:'b #000000 1 0.3 10,10 20,20; l #008000 2 15,15 30,30'});
  assert.ok(live1);
  assert.deepEqual(live1.marks.map(mark=>mark.hex), ['#000000', '#008000']);
  assert.equal(live1.marks[0].brush, 'wash');
  assert.equal(live1.marks[0].opacity, .3);
  const live2=validPaintingBrief({...brief, marks:'f #ff0000 10,10 20,20 30,30; l #00ff00 5 40,40 50,50'});
  assert.ok(live2);
  assert.deepEqual(live2.marks.map(mark=>mark.hex), ['#ff0000', '#00ff00']);
  assert.equal(validPaintingBrief({...brief, marks:'b 000000 1 1 10,10 20,20'}).marks[0].brush, 'ink');
  assert.equal(validPaintingBrief({...brief, marks:'f #f0a 10,10 20,20 30,30'}).marks[0].hex, '#ff00aa');
  assert.equal(validPaintingBrief({...brief, marks:'f f0a 10,10 20,20 30,30'}).marks[0].hex, '#ff00aa');
  const decimal=validPaintingBrief({...brief, marks:'l #1e293b 1.5 10.5,20.2 80,40; e fc8 (64,15) 4,8'});
  assert.ok(decimal);
  assert.deepEqual(decimal.marks[0].p, [[10.5, 20.2], [80, 40]]);
  assert.ok(validPaintingBrief({...brief, marks:'l 1e293b 1.5 10, 20 80, 40'}));
});

test('genuinely invalid sketch marks are still rejected, with a logged reason', t => {
  const reasons=[], original=console.warn;
  console.warn=(...args)=>reasons.push(args[0]);
  t.after(()=>{ console.warn=original; });
  for (const marks of ['b mystery fff 1 1 1,1 2,2', 'b #mystery fff 1 1,1 2,2', 'l abc 1 1,2 3,99',
    'l 1e293b 1 1,2 3,65', 'l 1e293b 1 -1,2 3,4', 'l 1e293b 1 101,2 3,4', 'f #ff00 1,1 2,2 3,3',
    'f #ggg 1,1 2,2 3,3', 'f red 0,0 2,2 4,4', 'b wash fff 1 2 1,1 2,2', '', '   '])
    assert.equal(validPaintingBrief({...brief, marks}), null, marks);
  assert.equal(validPaintingBrief({...brief, marks:'f #ff0000 10,10 20,20 30,30; l red 1 1,1 2,2'}), null);
  assert.equal(validPaintingBrief(null), null);
  assert.equal(validPaintingBrief({...brief, title:''}), null);
  assert.ok(reasons.every(reason=>reason.startsWith('Painting rejected: ')));
  assert.ok(reasons.includes('Painting rejected: bad-mark:l red 1 1,1 2,2'));
  assert.ok(reasons.includes('Painting rejected: empty-marks'));
  assert.ok(reasons.includes('Painting rejected: no-brief'));
  assert.ok(reasons.includes('Painting rejected: missing-field:title'));
});
