import assert from 'node:assert/strict';
import test from 'node:test';
import { cafeChatWeight, cafeConversation, cafeDiscoveryVisit, discoverCafeChat, noticeCafeFlyer, recordCafeChat } from '../worker/cafe-chat.js';
import { lifeState, publicLife } from '../worker/life.js';

test('the room is hidden until an ordinary café visit, and discovery does not schedule a chat', () => {
  const life=lifeState(null,100);
  assert.equal(cafeChatWeight(life,100),0);
  assert.equal(discoverCafeChat(life,{action:'study',location:'university',slot:100},()=>0),false);
  assert.equal(discoverCafeChat(life,{action:'study',location:'relay',slot:100},()=>.6),false);
  assert.equal(discoverCafeChat(life,{action:'study',location:'relay',slot:100},()=>.1),true);
  assert.equal(cafeChatWeight(life,100),0);
  assert.equal(publicLife(life).cafeChat.exchanges.length,0);
  assert.ok(cafeChatWeight(life,112)>0);
});

test('simulated regulars have distinct voices and a completed exchange persists', async () => {
  const life=lifeState(null,100);
  discoverCafeChat(life,{action:'quiet',location:'relay',slot:100},()=>0);
  const env={AI_MODE:'mock'};
  const first=await cafeConversation(env,{life},112);
  const second=await cafeConversation(env,{life},124);
  assert.notEqual(first.handle,second.handle);
  assert.notEqual(first.lines[0].text,second.lines[0].text);
  assert.deepEqual(first.lines.map(item=>item.who),[first.handle,'Rocky',first.handle,'Rocky']);
  recordCafeChat(life,first);
  recordCafeChat(life,first);
  const saved=lifeState({slot:112,life},113);
  assert.equal(cafeChatWeight(saved,113),0);
  assert.deepEqual(saved.cafeChat.exchanges,[first]);
});

test('noticing the flyer outside only helps on a later ordinary café visit', () => {
  const life=lifeState(null,100);
  const roll=()=>.26;
  const outside={action:'cafeFlyer',location:'relay',slot:100};
  assert.equal(noticeCafeFlyer(life,outside,roll),true);
  assert.equal(discoverCafeChat(life,outside,()=>0),false);
  assert.equal(discoverCafeChat(life,{...outside,action:'study'},roll),false);
  const saved=lifeState({slot:100,life},101);
  assert.equal(discoverCafeChat(saved,{action:'study',location:'relay',slot:244},roll),false);
  assert.equal(discoverCafeChat(saved,{action:'study',location:'relay',slot:110},roll),true);
  assert.equal(cafeChatWeight(saved,110),0);
});

test('the flyer gives him a later optional visit and company increases interest without bypassing the cooldown',()=>{
  const life=lifeState(null,100);
  life.rockBookSeenAt=100;
  assert.equal(cafeDiscoveryVisit(life,100),null);
  const visit=cafeDiscoveryVisit(life,106);
  assert.equal(visit.location,'relay');
  assert.equal(visit.action,'quiet');
  assert.ok(discoverCafeChat(life,{...visit,slot:106},()=>.4));
  assert.equal(cafeDiscoveryVisit(life,107),null);
  assert.equal(cafeChatWeight(life,107,{company:true}),0);
  assert.ok(cafeChatWeight(life,112,{company:true,repetitive:true})>cafeChatWeight(life,112));
  recordCafeChat(life,{slot:112,lines:[]});
  assert.equal(cafeChatWeight(life,120,{company:true}),0);
  assert.ok(cafeChatWeight(life,121)>0);
});

test('a regular can pick up a recent exchange even with live AI off',async()=>{
  const life=lifeState(null,100);
  discoverCafeChat(life,{action:'quiet',location:'relay',slot:100},()=>0);
  const env={AI_MODE:'mock'};
  const first=await cafeConversation(env,{life},112);
  recordCafeChat(life,first);
  recordCafeChat(life,await cafeConversation(env,{life},124));
  const again=await cafeConversation(env,{life},148);
  assert.equal(again.handle,first.handle);
  assert.notEqual(again.lines[0].text,first.lines[0].text);
});

test('old visits migrate into contact threads and a friendship survives the shared feed rotating',async()=>{
  const life=lifeState(null,100);
  const env={AI_MODE:'mock'};
  const existing=await cafeConversation(env,{life},124);
  life.cafeChat={discoveredAt:100,lastAt:124,exchanges:[existing]};
  const followUp=await cafeConversation(env,{life},160);
  assert.equal(followUp.handle,existing.handle);
  assert.match(followUp.lines[0].text,/yellow spoke/);
  recordCafeChat(life,followUp);
  const saved=lifeState({slot:160,life},161);
  assert.equal(saved.cafeChat.threads.Silt.visits,2);
  for(let i=0;i<16;i++) recordCafeChat(saved,{handle:'Iona',slot:170+i,lines:[]});
  assert.ok(!saved.cafeChat.exchanges.some(chat=>chat.handle==='Silt'));
  assert.deepEqual(saved.cafeChat.threads.Silt.exchanges,[followUp,existing]);
  assert.equal(saved.cafeChat.threads.Iona.visits,16);
});
