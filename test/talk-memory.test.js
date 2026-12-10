import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import worker from '../worker/index.js';
import { talkTopics } from '../worker/talk-memory.js';
import { WORLD_SLOT_MS } from '../src/life-world.js';
import { chooseCuriosity } from '../worker/learning-core.js';

test('Talk recalls a previous conversation only in the browser that had it',async()=>{
  const mf=new Miniflare({cf:false,enableDevRegistry:false,telemetry:{enabled:false},workers:[{config:{
    name:'talk-memory-tests',compatibilityDate:'2025-11-01',
    manifest:{mainModule:'index.js',modules:{'index.js':{type:'esm',contents:'export default {fetch(){return new Response()}}'}}},
    env:{DB:{type:'d1',id:'TALK'}}
  }}]});
  try {
    const env={DB:await mf.getD1Database('DB'),AI_MODE:'mock'};
    const schema=(await readFile(new URL('../migrations/0001_world.sql',import.meta.url),'utf8')).split(';').filter(item=>item.trim());
    await env.DB.batch(schema.map(item=>env.DB.prepare(item)));
    const send=(message,cookie)=>worker.fetch(new Request('https://local.test/api/chat',{
      method:'POST',headers:{'Content-Type':'application/json',...(cookie ? {Cookie:cookie} : {})},body:JSON.stringify({message})
    }),env);
    const response=await send('Try looking into lighthouse design.');
    const body=await response.json();
    assert.equal(response.status,200,JSON.stringify(body));
    assert.equal(body.saved,true);
    const cookie=response.headers.get('Set-Cookie').split(';')[0];
    const recalled=await send('Do you remember what I said?',cookie).then(r=>r.json());
    assert.match(recalled.reply,/lighthouse design/i);
    const other=await send('Do you remember what I said?').then(r=>r.json());
    assert.doesNotMatch(other.reply,/lighthouse design/i);
    const history=await worker.fetch(new Request('https://local.test/api/chat?history=1',{headers:{Cookie:cookie}}),env).then(r=>r.json());
    assert.match(history.turns[0].message,/lighthouse design/i);
    const topics=await talkTopics(env.DB,Math.floor(Date.now()/WORLD_SLOT_MS));
    assert.ok(topics.some(topic=>topic.toLowerCase()==='lighthouse design'));
  } finally {
    await mf.dispose();
  }
});

test('a visitor’s idea competes with Rocky’s other research choices',()=>{
  const picks=Array.from({length:100},(_,slot)=>chooseCuriosity({slot,visitors:[{topic:'Lighthouse design',area:'places'}]}));
  assert.ok(picks.some(pick=>pick.kind==='visitor'));
  assert.ok(picks.some(pick=>pick.kind!=='visitor'));
});
