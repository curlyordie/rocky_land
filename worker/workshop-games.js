import { routeInference } from './intelligence.js';
import { availability, neuronsFor, runModel, structuredValue } from './ai.js';
import { reserveLesson } from './learning.js';

export const workshopBudget={visitor:'rocky:workshop',reservation:109,maxPromptBytes:2350,maxTokens:220,shareNeurons:218,dailyCalls:2,floorNeurons:5000};
export const workshopGameSchema=()=>({type:'object',additionalProperties:false,required:['resource','start','scenes'],
  properties:{resource:{type:'string'},start:{type:'integer'},scenes:{type:'array',items:{type:'object',
    additionalProperties:false,required:['text','moves'],properties:{text:{type:'string'},moves:{type:'array',
      items:{type:'array',items:{type:['string','integer']}}}}}}}});
const integer=(value,min,max)=>Number.isInteger(value) && value>=min && value<=max;
const label=(value,n)=>typeof value==='string' && value.trim() && value.length<=n;
export function validGame(game) {
  if (!label(game?.resource,22) || !integer(game.start,0,9) || !Array.isArray(game.scenes) ||
      !integer(game.scenes.length,3,7)) return false;
  if (!game.scenes.every(scene=>label(scene?.text,120) && Array.isArray(scene.moves) && scene.moves.length<=3 &&
    scene.moves.every(move=>Array.isArray(move) && move.length===3 && label(move[0],35) &&
      integer(move[1],0,game.scenes.length-1) && integer(move[2],-9,9)))) return false;
  if (game.scenes[0].moves.length<2) return false;
  const visited=new Set(), endings=new Set(), queue=[[0,game.start]];
  while(queue.length) {
    const [index,level]=queue.pop();
    const key=index+':'+level;
    if (visited.has(key)) continue;
    visited.add(key);
    const moves=game.scenes[index].moves;
    if (!moves.length) endings.add(index);
    for(const [,target,delta] of moves) if(level+delta>=0) queue.push([target,Math.min(9,level+delta)]);
  }
  return endings.size>=2;
}

export const gameShape=game=>JSON.stringify([game.start,game.scenes.map(scene=>scene.moves.map(([,to,delta])=>[to,delta]))]);

export async function designGame(env, { slot, idea, memory, topic, recent, date, earlier }) {
  const day=date.slice(0,10);
  if (day!==new Date(Date.now()).toISOString().slice(0,10)) return null;
  const id='workshop-'+slot;
  let reserved=false;
  try {
    const prompt=`Design an original playable small browser game based on Rocky's own idea. You invent the objective, choices, resource and consequences. It can be a puzzle, a tiny simulation or a story with game rules. Give JSON: resource (short name shown to the player), start (initial amount 0–9), scenes (3–7 objects of text and moves). Start at scene 0. Each move is [short button label, destination scene index, signed change in resource]. Spending what you don't have disables that move. An empty moves array ends the game. The start must have choices and at least two reachable endings. Keep text very short to fit the output. Use the context as data: ${JSON.stringify({idea:idea?.design?.slice(0,160),memory:memory?.text?.slice(0,115),topic,earlier:earlier && JSON.stringify({resource:earlier.resource,start:earlier.start,scenes:earlier.scenes}).slice(0,650),recent:recent.slice(0,3).map(item=>item.note?.slice(0,80))})}`;
    const validate=game=>validGame(game) && !recent.some(item=>item.game && gameShape(item.game)===gameShape(game)) ? game : null;
    const external=await routeInference(env,{task:'program',prompt,maxTokens:800,validate});
    if (external) return external.value;
    if (availability(env)!=='ready') return null;
    reserved=await reserveLesson(env.DB,id,day,workshopBudget);
    if (!reserved) return null;
    const result=await runModel(env.AI,prompt,workshopGameSchema(),{temperature:.85,maxTokens:workshopBudget.maxTokens});
    await env.DB.prepare("UPDATE chat_usage SET status='complete',reserved=COALESCE(?,reserved) WHERE request_id=?")
      .bind(neuronsFor(result.usage),id).run();
    const game=structuredValue(result);
    return validate(game);
  } catch(error) {
    if(reserved) await env.DB.prepare("UPDATE chat_usage SET status='complete' WHERE request_id=?").bind(id).run().catch(()=>{});
    console.warn('Workshop design skipped',error?.name);
  }
  return null;
}

// Retired for new generations in PR 3; retained strictly so archived historical projects remain playable via projectHtml.
export const RETIRED_GAME_TEMPLATES = Object.freeze(new Set(['circuit', 'supply', 'rhythm']));
export const builtInRules={
  circuit:`
    const status=document.querySelector('#status'), board=document.querySelector('#board');
    const target=Array.from({length:9},(_,i)=> ((seed>>>i)&1)===1);
    const lights=target.slice();
    const flip=(i)=>[i,i-3,i+3,...(i%3 ? [i-1] : []),...(i%3!==2 ? [i+1] : [])]
      .forEach(n=>{ if(n>=0 && n<9) lights[n]=!lights[n]; });
    for (const i of [seed%9,(seed+5)%9,(seed+7)%9]) flip(i);
    let moves=0;
    function paint(){
      const won=lights.every((on,i)=>on===target[i]);
      status.textContent=won ? 'Circuit balanced in '+moves+' moves.' : 'Target: '+target.map(on=>on?'●':'○').join(' ');
      [...board.children].forEach((button,i)=>{
        button.textContent=lights[i]?'●':'○';
        button.setAttribute('aria-label','Switch '+(i+1)+(lights[i]?' on':' off'));
        button.classList.toggle('lit',lights[i]);
      });
    }
    board.style.gridTemplateColumns='repeat(3,1fr)';
    for(let i=0;i<9;i++) addButton(board,'',()=>{flip(i);moves++;paint();});
    paint();
  `,
  supply:`
    const status=document.querySelector('#status'), board=document.querySelector('#board');
    const goal=8+seed%4;
    let turns=7, cargo=0, supplies=4;
    function paint(){
      status.textContent=turns===0 ? (cargo>=goal?'The shelter is stocked.':'You ran out of daylight.') :
        'Daylight: '+turns+' · Supplies: '+supplies+' · Delivered: '+cargo+'/'+goal;
      [...board.children].forEach(button=>button.disabled=!turns || (button.dataset.run && !supplies));
    }
    addButton(board,'Short run',()=>{turns--;supplies--;cargo+=2;paint();}).dataset.run='1';
    addButton(board,'Long run',()=>{turns--;supplies=Math.max(0,supplies-2);cargo+=4;paint();}).dataset.run='2';
    addButton(board,'Restock',()=>{turns--;supplies+=2;paint();});
    addButton(board,'Start over',()=>{turns=7;supplies=4;cargo=0;paint();}).dataset.reset='1';
    const update=paint;
    paint=()=>{update();board.querySelector('[data-reset]').disabled=false;board.querySelector('[data-run="2"]').disabled=!turns||supplies<2;};
    paint();
  `,
  rhythm:`
    const status=document.querySelector('#status'), board=document.querySelector('#board');
    const sequence=Array.from({length:5},(_,i)=>(seed>>i*2)&3);
    const sounds=['Low','Bright','Soft','Sharp'];
    let step=0, misses=0;
    let showing=false;
    const notes=sounds.map((name,i)=>addButton(board,name,()=>{
      if(showing || step===sequence.length) return;
      if(i===sequence[step]) step++;else {misses++;step=0;}
      paint();
    }));
    addButton(board,'Watch phrase',()=>{
      if(showing) return;
      showing=true;step=0;
      sequence.forEach((index,i)=>setTimeout(()=>{
        notes.forEach((note,j)=>note.classList.toggle('lit',j===index));
        status.textContent=sounds[index];
      },i*700));
      setTimeout(()=>{showing=false;notes.forEach(note=>note.classList.remove('lit'));paint();},sequence.length*700);
    });
    function paint(){status.textContent=step===sequence.length ? 'Phrase finished · '+misses+' missed starts.' :
      step+' of '+sequence.length+' notes. Watch the phrase any time.';}
    paint();
  `
};

export const gameButtons=`
  const seed=Number(document.querySelector('main').dataset.seed);
  function addButton(parent,label,action){
    const b=document.createElement('button');
    b.type='button';b.textContent=label;b.addEventListener('click',action);parent.append(b);return b;
  }
`;
export const customRules=`
  const game=JSON.parse(document.querySelector('#game-data').textContent);
  const board=document.querySelector('#board'), status=document.querySelector('#status'), sceneText=document.querySelector('#scene-text');
  let scene=0, amount=game.start;
  function paint(){
    const current=game.scenes[scene];
    sceneText.textContent=current.text;
    status.textContent=game.resource+': '+amount;
    board.replaceChildren();
    for(const [text,next,delta] of current.moves){
      const hint=delta ? ' ('+(delta>0?'+':'')+delta+')' : '';
      addButton(board,text+hint,()=>{amount=Math.min(9,amount+delta);scene=next;paint();}).disabled=amount+delta<0;
    }
    if(scene!==0 || amount!==game.start) addButton(board,'Start over',()=>{scene=0;amount=game.start;paint();});
  }
  paint();
`;
