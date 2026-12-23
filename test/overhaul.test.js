import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { Miniflare } from 'miniflare';
import worker from '../worker/index.js';
import { admitMindPlan, advanceMind, cognitiveContext, cognitiveTrigger, mindDecision, publicMind, publicMemories } from '../worker/cognition.js';
import { compileProgram, programFrame } from '../worker/creative-program.js';
import { checkGithubWorkspace, commitArtifact, githubTarget } from '../worker/github-workspace.js';
import { adoptDirection, projectId, repeatingFailure, stepSignature } from '../worker/lifework.js';
import { deployNextInstallation } from '../worker/installations.js';
import { lifeState } from '../worker/life.js';
import { MEDIA_CRON } from '../worker/media.js';
import { publishNextRelease, releasePlayable } from '../worker/releases.js';
import { beginning, planResident, residentMemory } from '../worker/resident.js';
import { directedVisit, readDirection } from '../worker/self-direction.js';
import { runTick, SLOT_MS } from '../worker/simulation.js';
import { validGame } from '../worker/workshop-games.js';

const game={resource:'Ink',start:3,scenes:[
  {text:'The printer is running dry.',moves:[['Test one letter',1,-1],['Make a whole print',2,-3]]},
  {text:'The letter works.',moves:[]}, {text:'The print is ready.',moves:[]}
]};
const gameTwo={...game,start:2,scenes:[
  {text:'The plate jams.',moves:[['Clean the plate',3,1],['Finish early',1,0]]},
  ...game.scenes.slice(1),{text:'The plate is clear.',moves:[['Make a print',2,-3],['Finish early',1,0]]}
]};
const workspace={ROCKY_GITHUB_OWNER:'rocky-publisher',ROCKY_GITHUB_REPO:'world-workshop',
  ROCKY_GITHUB_BRANCH:'rocky/creations',ROCKY_GITHUB_TOKEN:'fake-token'};
const repository='rocky-publisher/world-workshop';
const api='https://api.github.com/repos/'+repository;
const branch=workspace.ROCKY_GITHUB_BRANCH;
const branchPath='/git/ref/heads/'+branch;

test('attention, beliefs and sleep change from evidence and survive a restart',()=>{
  let state={slot:5000,energy:85,location:'garden',life:lifeState(null,5000)};
  const plan={location:'garden',interest:'art',activity:'Looking for cover',action:'observe'};
  const url='https://en.wikipedia.org/wiki/Pointillism';
  function visit(slot,details={},action='observe',survey=null) {
    const previous=structuredClone(state);
    state={...previous,slot,experience:{action},life:lifeState(previous,slot)};
    if (survey) state.life.fieldwork={criterion:'cover',results:[{at:slot,found:survey.found,text:survey.text}]};
    if (details.creation) state.life.practice=[{at:slot,style:'pointillism',source:{url},change:'Placed warm and cool marks side by side.'}];
    advanceMind(state,previous,{...plan,action},details);
  }
  visit(5001,{study:{title:'Pointillism',summary:'Individual dots can blend at a distance.',url,next:'What changes under rain?'}});
  assert.equal(publicMind(state).threads[0].status,'waiting');
  assert.equal(publicMind(state).attention.used,0);
  let trigger=cognitiveTrigger(state);
  assert.equal(trigger.kind,'learning');
  const first=publicMind(state).threads[0];
  mindDecision(state,{want:'Examine the dots after rain',steps:[],thread:first.id,threadStatus:'active'},trigger,cognitiveContext(state,trigger),true);
  assert.equal(publicMind(state).attention.used,1);
  assert.equal(publicMemories(state)[0].recalls,1);
  visit(5003,{},'observe',{found:true,text:'I found shelter near the garden.'});
  assert.equal(publicMind(state).beliefs.length,0,'a single observation does not establish a belief');
  visit(5004,{},'observe',{found:true,text:'I reached the same shelter in the rain.'});
  assert.equal(publicMind(state).beliefs[0].confidence,74);
  visit(5005,{},'observe',{found:false,text:'The shelter is gone.'});
  assert.equal(publicMind(state).beliefs[0].confidence,62);
  for (const slot of [5007,5151,5295]) {
    visit(slot,{creation:{title:'Study '+slot,medium:'drawing'}},'draw');
  }
  visit(5296,{},'sleep');
  assert.equal(publicMind(state).traits[0].label,'Tests what he learns');
  assert.equal(publicMind(state).consolidation[0].reinforced.length,3);
  assert.equal(publicMind(state).history[0].change,'emerged');
  assert.equal(publicMind(state).skills[0].applied,3);
  state=JSON.parse(JSON.stringify(state));
  assert.equal(publicMind(state).threads.find(item=>item.id===first.id).status,'active');
  state.energy=28;
  assert.equal(admitMindPlan(state,{want:'Try a longer project',horizon:'long term',steps:[{tool:'write'}]}),false);
  assert.ok(publicMind(state).threads.some(item=>item.title==='Try a longer project' && item.status==='waiting'));
  assert.equal(publicMemories(state).find(item=>item.kind==='research').source,url);
  for (const slot of [5297,5298,5299]) visit(slot);
  assert.equal(publicMind(state).stagnation.count,3);
});

test('Workshop code compiles to interactive drawing instructions without eval or network access',()=>{
  const code='wash #161927; line 20 80 x y 3 #55aaff; dot wave*24+110 n*2+60 9 #ffffaa; tone x+240 .5';
  const valid=code.replace(' .5',' 0.5');
  const draft=compileProgram(valid);
  assert.ok(draft);
  const frames=[{x:90,y:40,n:0,wave:-1},{x:130,y:60,n:4,wave:1}].map(inputs=>programFrame(draft.commands,inputs));
  assert.notDeepEqual(frames[0],frames[1]);
  assert.equal(frames[1][2][1][0],134);
  assert.equal(compileProgram(valid.replace('#55aaff','#ffaaff')).shape,draft.shape);
  assert.equal(compileProgram('fetch https://example.com'),null);
  assert.equal(compileProgram('rect 0 0 10 10 red'),null);
  assert.equal(compileProgram('wash #151917'),null);
});

test('GitHub workspace settings restrict the publisher and allow read-only access checks',async()=>{
  assert.deepEqual(githubTarget(workspace),{repository,branch});
  assert.deepEqual(githubTarget({...workspace,ROCKY_GITHUB_REPO:repository}),{repository,branch});
  for (const override of [
    {ROCKY_GITHUB_REPO:'other/world-workshop'}, {ROCKY_GITHUB_REPO:'../another'},
    {ROCKY_GITHUB_OWNER:'CurlyOrDie',ROCKY_GITHUB_REPO:'ROCKY_LAND'},
    {ROCKY_GITHUB_BRANCH:'rocky/../creations'}, {ROCKY_GITHUB_BRANCH:'rocky#main'},
    {ROCKY_GITHUB_BRANCH:undefined}
  ]) {
    const refuse=()=>assert.fail('The invalid target must never make a request');
    const env={...workspace,...override};
    assert.equal(githubTarget(env),null);
    assert.deepEqual(await checkGithubWorkspace(env,refuse),{status:'invalid-target'});
    await assert.rejects(commitArtifact(env,refuse,{path:'projects/100.html'}),/workspace settings/);
  }
  await assert.rejects(commitArtifact(workspace,()=>assert.fail('Internal paths are forbidden'),{path:'.github/workflows/publish.yml'}),
    /outside the workspace/);
  const calls=[];
  const status=await checkGithubWorkspace(workspace,async(url,options)=>{
    calls.push(url);
    assert.equal(options.method,undefined);
    assert.equal(options.redirect,'manual');
    return url===api ? Response.json({full_name:repository,default_branch:'trunk'}) : new Response(null,{status:404});
  });
  assert.deepEqual(calls,[api+branchPath,api]);
  assert.deepEqual(status,{repository,branch,status:'branch-missing'});
});

test('the GitHub access check distinguishes credential, transport, and provider failures',async()=>{
  const spaced={...workspace,ROCKY_GITHUB_TOKEN:'  fake-token\n'};
  assert.deepEqual(await checkGithubWorkspace(spaced,async(url,options)=>{
    assert.equal(url,api+branchPath,'a readable branch needs only one API call');
    assert.equal(options.headers.Authorization,'Bearer fake-token');
    return Response.json({ref:'refs/heads/'+branch,object:{sha:'a'.repeat(40)}});
  }),{repository,branch,status:'readable'});

  const invalid={...workspace,ROCKY_GITHUB_TOKEN:'Bearer something'};
  assert.equal((await checkGithubWorkspace(invalid,()=>assert.fail('Never send a malformed secret'))).status,'invalid-secret-format');

  for (const [response,reason,http] of [
    [new Response(null,{status:401}),'authentication',401],
    [new Response(null,{status:403}),'permission',403],
    [new Response(null,{status:403,headers:{'X-RateLimit-Remaining':'0'}}),'rate-limit',403],
    [Response.redirect('https://example.com/unrelated'), 'redirect',302],
    [new Response('<html>invalid</html>'),'response',200],
    [Response.json({ref:'refs/heads/wrong',object:{sha:'a'.repeat(40)}}),'response',200]
  ]) {
    let count=0;
    assert.deepEqual(await checkGithubWorkspace(workspace,async()=>{
      assert.equal(++count,1,'never follow a redirect or retry authorization failures');
      return response;
    }),{repository,branch,status:'unavailable',stage:'branch',reason,http});
  }

  const badBody=new Response(new ReadableStream({cancel(){ throw new Error('Upstream closed'); }}),{status:401});
  assert.equal((await checkGithubWorkspace(workspace,async()=>badBody)).reason,'authentication');

  const unavailable=await checkGithubWorkspace(workspace,async()=>{throw new TypeError('transport error includes '+workspace.ROCKY_GITHUB_TOKEN);});
  assert.deepEqual(unavailable,{repository,branch,status:'unavailable',stage:'branch',reason:'network'});
  const timeout=await checkGithubWorkspace(workspace,async()=>{throw new DOMException('deadline','TimeoutError');});
  assert.equal(timeout.reason,'timeout');
});

test('game releases reject reachable dead ends even if other choices can finish',()=>{
  const trapped=structuredClone(gameTwo);
  trapped.scenes[0].moves[0][2]=-2;
  trapped.scenes[3].moves=[['Make a print',2,-2]];
  trapped.scenes[0].moves.push(['Print from here',2,0]);
  assert.equal(validGame(trapped),true);
  assert.equal(releasePlayable(trapped),false);
  assert.equal(releasePlayable(gameTwo),true);
});

test('Rocky can park and resume an earlier ambition and must change a repeatedly failed method',()=>{
  const life=lifeState(null,6300);
  const want='Build a book about typesetting';
  const step={tool:'read',doing:'Looking up printing',subject:'Movable type'};
  const plan=(value,slot)=>readDirection({want,why:'I want to be able to print my own book.',steps:[step],...value},slot);
  assert.ok(adoptDirection(life,plan({horizon:'several days'},6300),6300));
  const signature=stepSignature(life.direction.steps[0]);
  life.direction.results=[6301,6302].map(at=>({status:'failed',text:'No readable source returned.',at,signature}));
  assert.ok(repeatingFailure(life,life.direction.steps[0],6303));
  assert.equal(repeatingFailure(life,readDirection({want,why:'Different sources.',steps:[{...step,subject:'Letterpress studio'}]},6303).steps[0],6303),false);
  assert.equal(adoptDirection(life,plan({disposition:'completed',steps:[],resume:true},6303),6303),false);
  assert.equal(adoptDirection(life,plan({},6303),6303),false);
  assert.ok(adoptDirection(life,plan({want:'Look out over the lake',steps:[]},6304),6304));
  assert.equal(life.personalProjects[0].disposition,'parked');
  const restored=lifeState({life:JSON.parse(JSON.stringify(life))},6500);
  assert.ok(adoptDirection(restored,plan({project:6300},6500),6500));
  assert.equal(projectId(restored.direction),6300);
  assert.equal(restored.direction.horizon,'several days');
  assert.equal(restored.direction.results.length,2);
  restored.direction.steps=[];
  const alternate=plan({steps:[{...step,subject:'Type specimens in city archives'}]},6501);
  assert.ok(adoptDirection(restored,alternate,6501));
  assert.equal(projectId(restored.direction),6300,'a different method continues the same open project');
});

test('a Workshop cooldown leaves the prototype queued while Rocky does other work',()=>{
  const slot=Date.parse('2026-12-14T12:00:00Z')/SLOT_MS;
  const life=lifeState(null,slot-1);
  life.direction=readDirection({want:'Make a print game',why:'I want to try a different set of rules.',
    steps:[{tool:'prototype',doing:'Making a second version',subject:'Print trial'}]},slot-1);
  life.lastWorkshop=slot-2;
  life.fieldwork={want:'Check a seat',why:'The path needs somewhere to stop.',criterion:'seating',
    location:'garden',anchor:[5,-19.9],phase:'verify',started:slot-3,readyAt:slot,results:[]};
  const previous={...beginning,slot:slot-1,location:'home',energy:100,hydration:100,fullness:100,
    ricky:{fullness:100,water:100},life};
  const plan=planResident(previous,slot,{autonomous:true,selfDirected:true});
  assert.equal(plan.free?.fieldwork,'verify');
  assert.equal(plan.free?.directed,undefined);
  assert.equal(plan.state.life.direction.steps[0].tool,'prototype');
  assert.equal(planResident(previous,slot+6,{autonomous:true,selfDirected:true}).free?.directed?.tool,'prototype');
});

test('a linked release never falls back to an older game if the latest prototype failed',()=>{
  const slot=6500;
  const life=lifeState(null,slot);
  life.direction=readDirection({want:'Share the new game',why:'I want to see other people try it.',
    steps:[{tool:'release',doing:'Sharing the latest game',previous:'last'}]},slot);
  life.direction.results=[
    {tool:'prototype',status:'completed',at:slot-4},
    {tool:'prototype',status:'failed',at:slot-1}
  ];
  const state={slot,life};
  assert.match(directedVisit(state,{location:'home'},[]).skipped,/hasn’t been saved/);
  life.direction.results.pop();
  assert.equal(directedVisit(state,{location:'home'},[]).directed.previous,slot-4);
});

test('scheduled visits across three days use old evidence, produce revised work, and publish verified releases',async t=>{
  const runtime=new Miniflare({cf:false,enableDevRegistry:false,telemetry:{enabled:false},workers:[{config:{
    name:'release-tests',compatibilityDate:'2025-11-01',
    manifest:{mainModule:'index.js',modules:{'index.js':{type:'esm',contents:'export default {fetch(){return new Response()}}'}}},
    env:{DB:{type:'d1',id:'overhaul-test'}}
  }}]});
  t.after(()=>runtime.dispose());
  const database=await runtime.getD1Database('DB');
  const files=(await readdir(new URL('../migrations/',import.meta.url))).filter(file=>file.endsWith('.sql')).sort();
  const migrations=await Promise.all(files.map(file=>readFile(new URL('../migrations/'+file,import.meta.url),'utf8')));
  await database.batch(migrations.join('\n').split(';').filter(sql=>sql.trim()).map(sql=>database.prepare(sql)));
  const start=Date.parse('2026-12-14T12:00:00Z')/SLOT_MS;
  let now=start*SLOT_MS;
  const DB={prepare:sql=>database.prepare(sql.replaceAll("'now'", "'"+new Date(now).toISOString()+"'")),batch:database.batch.bind(database)};
  t.mock.method(Date,'now',()=>now);
  const oldSlot=start-4400;
  const source='https://en.wikipedia.org/wiki/Letterpress_printing';
  const life=lifeState(null,start-1);
  life.favorite={title:'Letterpress',url:source};
  life.insightsRestored=true;
  life.direction=readDirection({want:'Look around',why:'Check whether the street is dry.',
    steps:[{tool:'observe',doing:'Checking the street',place:'relay'}]},start-1);
  await DB.batch([
    DB.prepare('INSERT INTO rocky_topics(slug,name,area,first_slot,last_slot) VALUES (?,?,?,?,?)').bind('letterpress','Letterpress','art',oldSlot,oldSlot),
    DB.prepare('INSERT INTO rocky_learnings(slot,topic,kind,question,summary,url,confidence,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .bind(oldSlot,'letterpress','followup','Why proof a single letter?','A single proof saves ink before a whole print.',source,1,new Date(oldSlot*SLOT_MS).toISOString()),
    DB.prepare('INSERT INTO ticks VALUES (?,?,?)').bind(start-1,'home',new Date((start-1)*SLOT_MS).toISOString()),
    DB.prepare('CREATE TABLE IF NOT EXISTS resident_memory(slot INTEGER PRIMARY KEY REFERENCES ticks(slot), state TEXT NOT NULL)'),
    DB.prepare('INSERT INTO resident_memory VALUES (?,?)').bind(start-1,JSON.stringify({
      ...beginning,slot:start-1,energy:100,hydration:100,fullness:100,ricky:{fullness:100,water:100},life
    }))
  ]);
  let drafted=0, designed=0;
  const memorySeen=[];
  const env={DB,LIFE_MODE:'self-directed',AI_MODE:'cloudflare',AI_ACCOUNT_POLICY:'dedicated-free-ledger-only',
    WISH_APPROVAL_KEY:'test-owner',...workspace,
    AI:{async run(model,request){
      const content=request.messages[0].content;
      if (!content.startsWith('{')) {
        if (content.includes('Model the one-letter proof')) designed++;
        return {response:game};
      }
      const context=JSON.parse(content);
      if (!context.continuity) return {response:{
        title:'Proof marks',intent:'See whether broad strokes still look like type.',critique:'The two bars needed more space.',
        style:'Block print study',marks:'l 952 4 12,45 42,12;l 528 6 50,42 80,42'
      }};
      memorySeen.push(context.practice.studied.find(([slot])=>slot===oldSlot));
      const want='Make a small letterpress game',why='A proof saves ink. I want players to decide when they have enough evidence.';
      const subject='Proof before printing';
      if (drafted++===0) return {response:{want,why,horizon:'several days',steps:[
        {tool:'prototype',doing:'Model the one-letter proof',study:oldSlot,subject},
        {tool:'release',doing:'Try to release a work I cannot find',previous:1}
      ]}};
      const work=(await DB.prepare('SELECT MIN(slot) AS slot FROM rocky_workshop').first())?.slot;
      if (drafted===2) return {response:{want,why,resume:true,steps:[
        {tool:'release',doing:'Release the saved proof game',previous:'last'},
        {tool:'prototype',doing:'Add a jam and a way to clean the plate',study:oldSlot,subject,previous:work,game:gameTwo}
      ]}};
      const latest=await DB.prepare('SELECT MAX(slot) AS slot FROM rocky_workshop').first('slot');
      if (drafted===3) return {response:{want,why,resume:true,steps:[{tool:'release',doing:'Release the game with a repair choice',previous:latest}]}};
      return {response:{want,why,resume:true,steps:[],disposition:'completed'}};
    }}
  };
  const request=(path,init)=>worker.fetch(new Request('https://local.test'+path,init),env);
  const owner=action=>request('/api/rocky/owner',{headers:{Authorization:'Bearer test-owner'},...(action && {method:'POST',body:JSON.stringify(action)})});
  await runTick(env,now);
  assert.ok(memorySeen[0]);
  assert.equal(projectId((await residentMemory(DB)).life.direction),start);
  assert.equal((await residentMemory(DB)).life.direction.steps.length,2);
  assert.equal(await runTick(env,now),false);
  for (const [day,visits] of [[0,2],[144,20],[288,27]]) {
    for (let offset=1;offset<=visits;offset++) {
      now=(start+day+offset)*SLOT_MS;
      await runTick({...env},now);
      if (day===144 && await DB.prepare('SELECT slot FROM rocky_releases LIMIT 1').first().catch(()=>null)) break;
    }
  }
  const snapshot=await (await request('/api/snapshot')).json();
  const journey=snapshot.resident.life.personalProjects.find(item=>item.id===start);
  assert.equal(journey.horizon,'several days');
  assert.equal(designed,1,'the Workshop builds the game from the planner’s short brief');
  assert.ok(journey.milestones.some(item=>item.tool==='release' && item.status==='failed'));
  assert.equal(journey.milestones.filter(item=>item.tool==='release' && item.status==='completed').length,2);
  assert.equal(new Set(journey.milestones.map(item=>Math.floor(item.at/144))).size,3);
  assert.ok((await DB.prepare('SELECT COUNT(DISTINCT location) AS n FROM ticks').first('n'))>=4);
  assert.ok((await DB.prepare('SELECT MAX(n) AS max FROM (SELECT COUNT(*) AS n FROM ai_usage GROUP BY utc_day)').first('max'))<=12);
  const [latest,earlier]=snapshot.releases.releases;
  assert.equal(snapshot.releases.active,latest.slot);
  assert.equal(snapshot.workshop.find(item=>item.slot===earlier.project).lineage.source.url,source);
  const preview=await request(earlier.play);
  assert.match(preview.headers.get('content-security-policy'),/default-src 'none'/);
  assert.match(await preview.text(),/printer is running dry/);
  assert.equal((await request('/api/rocky/owner')).status,401);
  assert.equal((await owner({action:'planning-cap',value:10000})).status,400);
  assert.equal((await (await owner({action:'planning-cap',value:500})).json()).planningCap,500);
  assert.equal((await owner({action:'pause'})).status,200);
  assert.equal(await runTick(env,now+SLOT_MS),false);
  assert.equal((await owner({action:'resume'})).status,200);
  assert.equal((await (await owner({action:'rollback',slot:earlier.slot})).json()).liveRelease,earlier.slot);

  const commit='a'.repeat(40);
  let content;
  const calls=[];
  const fakeGitHub=async(url,options)=>{
    calls.push([url,options.method]);
    assert.equal(options.headers.Authorization,'Bearer fake-token');
    assert.ok(url.startsWith(api+'/'));
    if (url===api+branchPath) return Response.json({object:{sha:commit}});
    const file=new URL(url);
    assert.match(file.pathname.slice(('/repos/'+repository).length),/^\/contents\/projects\/\d+\.html$/);
    if (file.searchParams.get('ref')===branch) return new Response(null,{status:404});
    if (options.method==='PUT') {
      const body=JSON.parse(options.body);
      assert.equal(body.branch,branch);
      assert.match(body.message,/Rocky Land project/);
      content=body.content;
      return Response.json({commit:{sha:commit}},{status:201});
    }
    assert.ok(url.endsWith('?ref='+commit));
    return Response.json({content});
  };
  assert.equal(await publishNextRelease({...env,ROCKY_GITHUB_REPO:'curlyordie/rocky_land'},now,fakeGitHub),false);
  assert.equal((await owner({action:'disable-github'})).status,200);
  assert.equal(await publishNextRelease(env,now,fakeGitHub),false);
  assert.equal(calls.length,0);
  assert.equal((await owner({action:'enable-github'})).status,200);
  assert.equal(await publishNextRelease(env,now,fakeGitHub),true);
  assert.equal(calls.length,4);
  const blocked=async()=>new Response(null,{status:403});
  for (let attempt=0;attempt<4;attempt++) assert.equal(await publishNextRelease(env,now+attempt*16*60_000,blocked),false);
  const report=await (await request('/api/rocky/releases')).json();
  assert.equal(report.active,earlier.slot);
  assert.equal(report.releases[0].commit,'https://github.com/'+repository+'/commit/'+commit);
  assert.equal(report.releases[1].status,'failed');
  assert.equal(report.releases[1].attempts,3);
  assert.equal((await owner({action:'retry-publish',slot:latest.slot})).status,200);
  assert.equal((await (await request('/api/rocky/releases')).json()).releases[1].status,'queued');
  const ownerReport=await (await owner()).json();
  assert.ok(ownerReport.projects.some(project=>project.id===start));
  assert.deepEqual(ownerReport.githubTarget,{repository,branch});
  assert.equal(JSON.stringify(ownerReport).includes(workspace.ROCKY_GITHUB_TOKEN),false);

  async function buildInstallation({previous,id,x,z,remote=true,color='#847cba'}={}) {
    const resident=await residentMemory(DB);
    const parts=[['box',0,0,0,1.4,.8,.8,color],['cylinder',0,.8,0,.35,.4,.35,'#ffc768']];
    resident.life.direction=readDirection({want:'Put the letterpress in the ward',why:'I want visitors to see how a proof changes the next print.',
      steps:[{tool:'install',doing:'Building the proof stand',subject:'The Outdoor Press',place:'garden',previous,id,parts,x,z}]},resident.slot);
    assert.ok(resident.life.direction);
    await DB.prepare('UPDATE resident_memory SET state=? WHERE slot=?').bind(JSON.stringify({
      ...resident,energy:100,hydration:100,fullness:100,ricky:{fullness:100,water:100},experience:{...resident.experience,action:'observe'}
    }),resident.slot).run();
    now+=SLOT_MS;
    await runTick({...env,AI_MODE:'off',ROCKY_GITHUB_TOKEN:remote ? env.ROCKY_GITHUB_TOKEN : null},now);
    assert.equal((await residentMemory(DB)).life.direction.results.at(-1).status,'completed');
    return now/SLOT_MS;
  }
  const version=await buildInstallation({previous:earlier.project});
  const installations=async()=> (await (await request('/api/rocky/ward')).json()).installations;
  assert.equal((await installations())[0].active,false);
  const previewPage=await request('/media/ward/'+version+'.html');
  assert.match(previewPage.headers.get('content-security-policy'),/sandbox allow-scripts/);
  assert.match(await previewPage.text(),/The Outdoor Press/);
  assert.ok((await (await request('/api/rocky/ward/'+version)).json()).parts.length);
  let branchCreated=false, wrongBytes=true;
  const filesWritten=new Map();
  const mockWardGit=async(url,options)=>{
    const {pathname,searchParams}=new URL(url);
    assert.ok(url.startsWith(api));
    const path=pathname.slice(('/repos/'+repository).length);
    if (path===branchPath) return branchCreated ? Response.json({object:{sha:commit}}) : new Response(null,{status:404});
    if (path==='') return Response.json({default_branch:'trunk'});
    if (path==='/git/ref/heads/trunk') return Response.json({object:{sha:commit}});
    if (path==='/git/refs') {
      assert.deepEqual(JSON.parse(options.body),{ref:'refs/heads/'+branch,sha:commit});
      branchCreated=true;
      return Response.json({},{status:201});
    }
    if (path==='/commits') return Response.json([{sha:commit}]);
    assert.match(path,new RegExp('^/contents/ward/'+version+'/\\d+\\.json$'));
    if (options.method==='PUT') {
      const body=JSON.parse(options.body);
      assert.equal(body.branch,branch);
      filesWritten.set(path,body.content);
      return Response.json({commit:{sha:commit}},{status:201});
    }
    if (searchParams.get('ref')===commit && wrongBytes) return Response.json({content:'e30='});
    return filesWritten.has(path) ? Response.json({content:filesWritten.get(path)}) : new Response(null,{status:404});
  };
  assert.equal(await deployNextInstallation(env,now,mockWardGit),false);
  assert.equal((await installations())[0].active,false);
  wrongBytes=false;
  now+=16*60_000;
  assert.equal(await deployNextInstallation(env,now,mockWardGit),true);
  const first=(await installations())[0];
  assert.equal(first.slot,version);
  assert.equal(first.active,true);
  assert.equal(first.commit,'https://github.com/'+repository+'/commit/'+commit);
  now=Math.ceil(now/SLOT_MS)*SLOT_MS;
  const revised=await buildInstallation({previous:latest.project,id:version,x:first.visit.point[0],z:first.visit.point[1],
    remote:false,color:'#834951'});
  assert.equal(await deployNextInstallation(env,now,()=>assert.fail('Local drafts need no GitHub call')),true);
  const liveWard=(await (await request('/api/snapshot')).json()).installations.find(item=>item.active);
  assert.equal(liveWard.slot,revised);
  assert.equal(liveWard.build.kind,'assembly');
  assert.equal((await request('/api/rocky/owner',{method:'POST',body:JSON.stringify({action:'ward-rollback',slot:version})})).status,401);
  assert.equal((await owner({action:'ward-rollback',slot:version})).status,200);
  assert.equal((await installations()).find(item=>item.active)?.slot,version);
  assert.equal((await owner({action:'ward-hide',slot:version})).status,200);
  assert.equal((await installations()).some(item=>item.active),false);

  now+=SLOT_MS;
  const failedSlot=now/SLOT_MS;
  const tracked=new WeakSet();
  const failedDb={
    prepare(sql) {
      const statement=DB.prepare(sql);
      if (!sql.startsWith('INSERT INTO resident_memory VALUES (?, CASE')) return statement;
      return {bind(...params) {
        const bound=statement.bind(...params);
        tracked.add(bound);
        return bound;
      }};
    },
    batch(statements) {
      if (statements.some(statement=>tracked.has(statement))) throw new Error('Interrupted save');
      return DB.batch(statements);
    }
  };
  const offlineEnv={...env,AI_MODE:'off',ROCKY_GITHUB_TOKEN:null};
  await assert.rejects(runTick({...offlineEnv,DB:failedDb},now),/Interrupted save/);
  assert.equal(await DB.prepare('SELECT slot FROM activity WHERE slot=?').bind(failedSlot).first(),null);
  const callbacks=[];
  const event={cron:MEDIA_CRON,scheduledTime:now+4*60_000,noRetry(){}};
  worker.scheduled(event,offlineEnv,{waitUntil:promise=>callbacks.push(promise)});
  await Promise.all(callbacks);
  assert.equal(await DB.prepare('SELECT attempts FROM rocky_tick_failures WHERE slot=?').bind(failedSlot).first('attempts'),2);
  assert.equal((await residentMemory(DB)).slot,failedSlot);
  assert.equal(await DB.prepare('SELECT COUNT(*) AS count FROM activity WHERE slot=?').bind(failedSlot).first('count'),1);

  const code='wash #332544; dot x y 8 #fffacc; line 2 4 wave*24+100 n+80 2 #f4aaff';
  const saved=await residentMemory(DB);
  saved.life.direction=readDirection({want:'Put the rhythm of the press on a canvas',why:'The return stroke is easier to see if I let it move.',
    steps:[
      {tool:'program',doing:'Coding a moving print plate',subject:'Press Rhythm',code,study:oldSlot},
      {tool:'test',doing:'Comparing the canvas at different inputs',previous:'last'},
      {tool:'release',doing:'Releasing Press Rhythm',previous:'last'}
    ]},saved.slot);
  await DB.prepare('UPDATE resident_memory SET state=? WHERE slot=?').bind(JSON.stringify({
    ...saved,energy:100,hydration:100,fullness:100,ricky:{fullness:100,water:100},experience:{...saved.experience,action:'observe'}
  }),saved.slot).run();
  now+=9*SLOT_MS;
  const codeSlot=now/SLOT_MS;
  assert.ok(await runTick(offlineEnv,now));
  const codePage=await request('/api/rocky/workshop/'+codeSlot+'/code');
  assert.equal(await codePage.text(),code);
  const previewProgram=await request('/media/workshop/'+codeSlot+'.html');
  assert.match(previewProgram.headers.get('Content-Security-Policy'),/sandbox allow-scripts/);
  assert.match(await previewProgram.text(),/requestAnimationFrame\(paint\)/);
  now+=SLOT_MS;
  assert.ok(await runTick(offlineEnv,now));
  assert.match((await residentMemory(DB)).life.direction.results.at(-1).text,/horizontal pointer.*Step button.*time/);
  now+=SLOT_MS;
  assert.ok(await runTick(offlineEnv,now));
  assert.equal((await residentMemory(DB)).life.direction.results.at(-1).status,'completed');
  assert.ok(await publishNextRelease(env,now,fakeGitHub));
  assert.ok(await publishNextRelease(env,now,fakeGitHub));
  const brain=await (await request('/api/v1/mind')).json();
  assert.equal(brain.version,1);
  assert.ok(brain.mind.skills.some(item=>item.medium==='software' && item.applied>=1));
  for (const section of ['now','feed','mind','memories','who','interests','projects','creations']) {
    const response=await request('/api/v1/'+section);
    assert.equal(response.status,200,section);
    assert.match(response.headers.get('Cache-Control'),/^public, max-age=/);
    assert.doesNotMatch(await response.text(),/test-owner|fake-token|lastVisitor|\"signature\"/);
  }
  const publicWorks=await (await request('/api/v1/creations')).json();
  assert.ok(publicWorks.contributions.some(item=>item.title==='Press Rhythm' && item.commit.endsWith(commit)));
  assert.equal((await request('/api/v1/mind',{method:'POST'})).status,405);
  assert.equal(await (await request('/api/v1/mind',{method:'HEAD'})).text(),'');
});
