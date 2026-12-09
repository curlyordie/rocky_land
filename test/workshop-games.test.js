import test from 'node:test';
import assert from 'node:assert/strict';
import { validGame, gameShape } from '../worker/workshop-games.js';
import { projectHtml } from '../worker/workshop.js';

const game={resource:'Oil',start:2,scenes:[
  {text:'The lamp is going out.',moves:[['Refill',1,-2],['Leave',2,0]]},
  {text:'The path is lit.',moves:[]},
  {text:'The night stays dark.',moves:[]}
]};

test('authored games must have meaningful choices and reachable endings',()=>{
  assert.equal(validGame(game),true);
  const broken=structuredClone(game);
  broken.scenes[0].moves[0][2]=-4;
  assert.equal(validGame(broken),false);
  const reskin=structuredClone(game);
  reskin.scenes[0].moves[0][0]='Add fuel';
  assert.equal(gameShape(game),gameShape(reskin));
  reskin.scenes[0].moves[0][2]=-1;
  assert.notEqual(gameShape(game),gameShape(reskin));
});

test('workshop embeds authored rules as inert data and keeps old project formats playable',()=>{
  const project={slot:42,title:'Foghorn',topic:'The pier',note:'A short test'};
  const content=structuredClone(game);
  content.scenes[1].text='</script><script>quite a night</script>';
  const html=projectHtml({...project,type:'custom',game:content});
  assert.match(html,/type="application\/json"/);
  assert.match(html,/\\u003c\/script>/);
  assert.doesNotMatch(html,/<script>quite a night/);
  for (const type of ['trail','memory','circuit','supply','rhythm']) assert.match(projectHtml({...project,type}),/<div id="board">/);
});
