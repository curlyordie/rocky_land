import assert from 'node:assert/strict';
import test from 'node:test';
import { cafeChatWeight, cafeConversation, discoverCafeChat, recordCafeChat } from '../worker/cafe-chat.js';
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
