import assert from 'node:assert/strict';
import test from 'node:test';
import { companionOuting, companionThreadChat, finishCompanionOuting, rememberCompanionChat } from '../worker/companion-threads.js';

test('Ricky can start a thread from his own discovery and ask how the outing went',()=>{
  const roll=()=>.1;
  const life={dog:{learned:[{slot:95,location:'garden',text:'I saw the reeds move before I felt anything.'}]}};
  const opening=companionThreadChat(life,100,roll);
  assert.equal(opening.lines[0].who,'ricky');
  assert.equal(opening.lines[0].text,life.dog.learned[0].text);
  rememberCompanionChat(life,opening,100);
  assert.equal(companionThreadChat(life,101,roll),null);
  assert.equal(companionOuting(life,101,roll),null);
  const free=companionOuting(life,113,roll);
  assert.equal(free.location,'garden');
  assert.match(free.pursuit.reason,/Ricky/);
  finishCompanionOuting(life,{state:{},action:free.action,free},113);
  const followUp=companionThreadChat(life,120,roll);
  assert.equal(followUp.lines[0].who,'ricky');
  assert.equal(followUp.lines[1].text,life.companionThreads[0].result.text);
  rememberCompanionChat(life,followUp,120);
  assert.equal(companionThreadChat(life,126,roll),null);
});

test('an unpursued thread loses weight and can expire without inventing an outcome',()=>{
  const life={weather:{notices:[{at:99,kind:'fog'}]}};
  const opening=companionThreadChat(life,100,()=>.1);
  rememberCompanionChat(life,opening,100);
  assert.equal(companionOuting(life,140,()=>.99),null);
  assert.equal(companionOuting(life,388,()=>0),null);
  assert.equal(companionThreadChat(life,388,()=>0),null);
});
