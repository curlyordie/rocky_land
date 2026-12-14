import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import worker from '../worker/index.js';
import { applyWishDecision, updateWish, wishOptions, wishDecision } from '../worker/wishlist.js';
import { finishWardCraft } from '../worker/ward-craft.js';

const craft={kind:'ship',target:'lake',style:'gable',color:'#e17763',title:'Sea shanties',
  reason:'I keep thinking about the work songs.',url:'https://en.wikipedia.org/wiki/Sea_shanty',origin:90,stage:1};
const roll=()=>.1;
const ready=()=>{
  const life={mood:{kind:'Settled'}};
  updateWish(life,{location:'home',action:'diary'},99,null,roll);
  updateWish(life,{free:{wish:{kind:'sketch',craft}}},100,null,roll);
  updateWish(life,{free:{wish:{kind:'read'}}},109,{url:craft.url,summary:'Sailing upwind uses a series of turns called tacking.'},roll);
  return life;
};

test('a wish needs an insight and approval, and the ship is only counted as added once rigged',()=>{
  const life={mood:{kind:'Uneasy'}};
  assert.deepEqual(wishOptions(life,100,roll,[[{craft},3]]),[]);
  updateWish(life,{location:'home',action:'diary'},100,null,roll);
  updateWish(life,{free:{wish:{kind:'sketch',craft}}},101,null,roll);
  const [research]=wishOptions(life,110,roll,[]).find(([option])=>option.wish.kind==='read');
  assert.match(research.wishPick.question,/turn under sail/);
  updateWish(life,{free:{wish:{kind:'read'}}},110,{summary:'Nothing came up.'},roll);
  assert.equal(life.wishlist.active.status,'exploring');
  updateWish(life,{location:'lake',free:{wish:{kind:'inspect'}}},111,null,roll);
  assert.equal(life.wishlist.active.status,'ready');
  assert.ok(wishOptions(life,121,roll,[]).every(([plan])=>plan.action!=='craftWard'));
  life.wishlist=applyWishDecision(life.wishlist,'approve');
  const [plan]=wishOptions(life,121,roll,[]).find(([option])=>option.action==='craftWard');
  finishWardCraft(life,plan.craft,121);
  updateWish(life,{free:plan},121,null,roll);
  assert.equal(life.wishlist.active.status,'building');
  finishWardCraft(life,{...life.ward.lake,stage:3},130);
  updateWish(life,{action:'craftWard'},130,null,roll);
  assert.equal(life.wishlist.active,null);
  assert.equal(life.wishlist.archive[0].status,'added');
});

test('only the owner can decide a ready proposal and retries cannot reverse it',async()=>{
  const runtime=new Miniflare({cf:false,enableDevRegistry:false,telemetry:{enabled:false},
    workers:[{config:{name:'wish-test',compatibilityDate:'2025-11-01',
      manifest:{mainModule:'index.js',modules:{'index.js':{type:'esm',contents:'export default {}'}}},
      env:{DB:{type:'d1',id:'WISH-TEST'}}}}]});
  try {
    const DB=await runtime.getD1Database('DB');
    await DB.prepare('CREATE TABLE resident_memory (slot INTEGER PRIMARY KEY,state TEXT NOT NULL)').run();
    await DB.prepare('INSERT INTO resident_memory VALUES (?,?)').bind(109,JSON.stringify({life:ready()})).run();
    const decide=(key,choice,id=100)=>worker.fetch(new Request('https://local.test/api/rocky/wishlist/decision',
      {method:'POST',headers:{authorization:'Bearer '+key},body:JSON.stringify({id,choice})}),{DB,WISH_APPROVAL_KEY:'fixture-key'});
    assert.equal((await decide('wrong','approve')).status,401);
    assert.equal((await decide('fixture-key','approve',99)).status,409);
    assert.equal((await decide('fixture-key','approve')).status,200);
    assert.equal((await decide('fixture-key','approve')).status,200);
    assert.equal((await decide('fixture-key','decline')).status,409);
    assert.equal(await wishDecision(DB,100),'approve');

    for (const file of ['0001_world.sql','0002_chat.sql']) {
      const sql = await readFile(new URL('../migrations/'+file,import.meta.url),'utf8');
      await DB.batch(sql.split(';').filter(statement=>statement.trim()).map(statement=>DB.prepare(statement)));
    }
    const { beginning } = await import('../worker/resident.js');
    const { runTick, SLOT_MS } = await import('../worker/simulation.js');
    const prior = Date.parse('2026-12-14T12:00:00Z') / SLOT_MS;
    const life = {...ready(),wishlist:{...ready().wishlist,lastNote:prior},
      direction:{at:prior,want:'Explore',why:'I want to look around.',results:[],
        steps:[{tool:'observe',doing:'Look around',place:'relay'}]}};
    await DB.batch([
      DB.prepare('INSERT INTO ticks VALUES (?,?,?)').bind(prior,'relay',new Date(prior*SLOT_MS).toISOString()),
      DB.prepare('INSERT INTO activity VALUES (?,?,?)').bind(prior,'observe','Looking around'),
      DB.prepare('INSERT INTO resident_memory VALUES (?,?)').bind(prior,JSON.stringify({
        ...beginning,slot:prior,energy:100,hydration:100,fullness:100,ricky:{fullness:100,water:100},life
      }))
    ]);
    const env = {DB,LIFE_MODE:'self-directed',AI_MODE:'off'};
    const snapshot = async () => (await worker.fetch(new Request('https://local.test/api/snapshot'),env)).json();
    assert.equal((await snapshot()).resident.life.wishlist.active.status,'accepted');
    await runTick(env,(prior+1)*SLOT_MS);
    let current = await snapshot();
    assert.equal(current.resident.life.wishlist.active.status,'building');
    assert.equal(current.resident.life.ward.lake.stage,1);
    for (let i=2; i<=30 && current.resident.life.wishlist.active; i++) {
      await runTick(env,(prior+i)*SLOT_MS);
      current=await snapshot();
    }
    assert.equal(current.resident.life.wishlist.archive[0].status,'added');
    assert.equal(current.resident.life.ward.lake.stage,3);
  } finally {await runtime.dispose();}
});

test('Rocky can notice the cover note in an already discovered notebook without creating a wish',()=>{
  const life={wishlist:{discovered:98,active:null,sketches:[],archive:[]}};
  assert.equal(updateWish(life,{location:'relay',action:'quiet'},100,null,roll),null);
  assert.match(updateWish(life,{location:'home',action:'diary'},101,null,roll),/Euan left a note/);
  assert.equal(life.wishlist.noteReadAt,101);
  assert.equal(life.wishlist.active,null);
  assert.equal(updateWish(life,{location:'home',action:'diary'},102,null,roll),null);
});

test('Rocky can sketch a wish after reading the note even without a matching research project',()=>{
  const life={mood:{kind:'Settled'}};
  updateWish(life,{location:'home',action:'diary'},100,null,roll);
  assert.deepEqual(wishOptions(life,100,roll,[]),[]);
  const [[suggestion]]=wishOptions(life,105,roll,[]);
  assert.equal(suggestion.wish.kind,'sketch');
  assert.match(suggestion.thought,/reward/);
  updateWish(life,{free:suggestion},105,null,roll);
  assert.equal(life.wishlist.active.status,'exploring');
});

test('street art stays out of new wishes, and a legacy mural can be painted without approval',()=>{
  const life={mood:{kind:'Settled'}};
  const mural={kind:'graffiti',target:'gallery',title:'Street lettering',reason:'I want to try a stencil.',origin:90};
  updateWish(life,{location:'home',action:'diary'},100,null,roll);
  life.venueVisits=[{title:'Street lettering',style:'stencil'}];
  const [[suggestion]]=wishOptions(life,105,roll,[[{craft:mural},3]]);
  assert.equal(suggestion.wish.craft.kind,'banner');

  const oldWish={id:105,craft:mural,title:mural.title,status:'ready',touched:105};
  life.wishlist={...life.wishlist,active:oldWish,lastNote:105};
  const [action]=wishOptions(life,106,roll,[]).find(([option])=>option.action==='craftWard');
  assert.equal(action.craft,mural);
  finishWardCraft(life,action.craft,106);
  updateWish(life,{free:action},106,null,roll);
  assert.equal(life.wishlist.active,null);
  assert.equal(life.wishlist.archive[0].status,'added');
  assert.ok(wishOptions(life,120,roll,[]).every(([option])=>option.action!=='craftWard'));
});

test('self-directed Rocky can act on an approved wish and feels the result',async()=>{
  const { beginning, planResident, remember }=await import('../worker/resident.js');
  const { liveVisit }=await import('../worker/life.js');
  const life=ready();
  life.wishlist.active={...life.wishlist.active,status:'accepted',craft:{
    kind:'banner',target:'pub',color:'#e17763',title:'Fabric in the wind',reason:'One large shape reads better.',url:craft.url,origin:90
  }};
  const plan=planResident({...beginning,slot:120,location:'home',life},121,{autonomous:true,selfDirected:true});
  assert.equal(plan.free.wish.kind,'build');
  remember(plan,null,null);
  liveVisit(plan,null);
  assert.equal(plan.state.life.wishlist.archive[0].status,'added');
  assert.equal(plan.state.life.ward.works[0].kind,'banner');
  assert.equal(plan.state.life.mood.kind,'Happy');
  assert.match(plan.state.life.mood.reason,/worthwhile/);
});

test('new self-directed wishes are reserved for larger projects', () => {
  const life = {selfDirected:true,mood:{kind:'Settled'}};
  updateWish(life,{location:'home',action:'diary'},100,null,roll);
  const banner = {...craft,kind:'banner',target:'pub'};
  assert.deepEqual(wishOptions(life,110,roll,[[{craft:banner},3]]),[]);
  assert.equal(wishOptions(life,110,roll,[[{craft},3]])[0][0].wish.craft.kind,'ship');
});
