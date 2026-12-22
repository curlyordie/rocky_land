import { designGame, gameShape, validGame } from './workshop-games.js';
import { gameRules, practiceSource, practiceText } from './practice.js';

const close = text => ({text,moves:[]});

function workshopRule(source,topic) {
  const hint=(source?.title ?? '')+' '+topic;
  if (/rhythm|music|signal|timing|sequence|wave/i.test(hint)) return 'sequence';
  if (/feedback|ecosystem|chain|circu|network|pollinat/i.test(hint)) return 'feedback';
  return 'tradeoff';
}

function localGame(rule,resource,source) {
  const evidence=practiceText(source?.summary,120);
  const question=evidence || 'What happens when you change one thing and keep the rest the same?';
  if (rule==='sequence') return {resource,start:2,scenes:[
    {text:question,moves:[['Set the first cue',1,0],['Skip ahead',3,-1]]},
    {text:'The first cue gives you a reference. Do you use it?',moves:[['Repeat it in time',2,-1],['Listen once more',1,1]]},
    close('The second cue lands where you meant it to.'),
    close('The pattern slipped, and you could hear exactly where.')
  ]};
  if (rule==='feedback') return {resource,start:1,scenes:[
    {text:question,moves:[['Reinforce the signal',1,1],['Break the loop',3,0]]},
    {text:'What you put in came back stronger. Each pass makes the choice sharper.',moves:[
      ['Feed it back',1,1],['Use the amplified result',2,-3],['Break the loop',3,0]]},
    close('The loop did enough work to leave something you can use.'),
    close('You cut the loop. The effect diminishes instead of growing.')
  ]};
  return {resource,start:3,scenes:[
    {text:question,moves:[['Spend on a bigger trial',1,-2],['Keep a reserve',3,0]]},
    {text:'The trial can go further if you put what’s left into it.',moves:[['Use the last of it',2,-1],['Stop with a reserve',3,0]]},
    close('The trial went further. There’s nothing left for another pass.'),
    close('You kept enough back to try again another way.')
  ]};
}

const explanations={
  sequence:'I made the order of the player’s choices change what they can hear at the end.',
  feedback:'I made a choice feed back into itself until it changes what the player can afford.',
  tradeoff:'I let the player spend more for a stronger result or keep enough back for another try.'
};

function reviseGame(prior) {
  const copy={resource:prior.resource,start:prior.start,scenes:prior.scenes.map(scene=>({...scene,moves:scene.moves.map(move=>[...move])}))};
  const start=copy.scenes[0];
  if (start.moves.length<3 && copy.scenes.length<7) {
    start.moves.push(['Run a control trial',copy.scenes.length,0]);
    copy.scenes.push(close('You tried the setup unchanged. Now you have something to compare the other outcomes against.'));
    return {game:copy,change:'I added a control trial with its own ending so the player can see what happens when they leave the setup alone.'};
  }
  const ending=copy.scenes.findIndex(scene=>!scene.moves.length);
  for (const scene of copy.scenes.slice(1)) {
    if (scene.moves.length && scene.moves.length<3 && !scene.moves.some(([,to,delta])=>to===ending && delta===0)) {
      scene.moves.push(['Stop and compare',ending,0]);
      if (validGame(copy)) return {game:copy,change:'I added a way to stop partway through and compare the result without spending the rest.'};
      scene.moves.pop();
    }
  }
  // Changing a cost counts only if it yields a different graph and preserves the playable endings.
  for (const move of start.moves) {
    const cost=move[2];
    move[2]=cost<0 ? cost+1 : cost-1;
    if (validGame(copy) && gameShape(copy)!==gameShape(prior)) return {game:copy,change:'I changed what the opening choice costs and checked that both endings are still reachable.'};
    move[2]=cost;
  }
  return null;
}

export async function developPrototype(env,state,free,topic,recent,date) {
  const step=free.directed ?? {};
  const reference=step.previous ?? free.intention?.previous;
  const previous=recent.find(item=>reference!=null ? item.slot===reference : item.topic.toLowerCase()===topic.toLowerCase());
  const source=practiceSource(state.life,step,topic,'game') ?? (free.intention?.url ?
    {title:free.intention.subject,url:free.intention.url,summary:free.intention.reason} : previous?.game?.lineage?.source ?? null);
  const rule=gameRules.includes(step.rule) ? step.rule : previous?.game?.lineage?.rule ?? workshopRule(source,topic);
  const resource=step.resource || previous?.game?.resource || ({sequence:'Cues',feedback:'Signal',tradeoff:'Reserve'})[rule];
  const distinct=game=>validGame(game) && !recent.some(item=>item.game && gameShape(item.game)===gameShape(game));
  const authored=distinct(step.game) ? step.game : null;
  const revision=previous?.game && !authored && rule===previous.game.lineage?.rule ? reviseGame(previous.game) : null;
  const draft=authored ?? (revision && distinct(revision.game) ? revision.game : null);
  const designed=!draft && (!step.rule || previous) ? await designGame(env,{
    slot:state.slot,date,idea:{design:[free.thought,step.doing,source?.summary].filter(Boolean).join(' ')},
    topic,recent
  }) : null;
  const game=draft ?? designed ?? localGame(rule,resource,source);
  if (!validGame(game)) return null;
  if (!distinct(game)) return null;
  const change=authored || designed ? (previous ? 'I changed the playable rules and checked that two endings are reachable.' :
    'I tried rules of my own and checked that two endings are reachable.') :
    (game===revision?.game ? revision.change : explanations[rule]);
  const lineage={rule,change,revision:previous ? (previous.game?.lineage?.revision ?? 1)+1 : 1,...(previous ? {parent:previous.slot,parentTitle:previous.title} : {}),
    ...(source ? {source:{title:source.title,url:source.url}} : {})};
  return {game:{...game,lineage},source,change,parent:previous?.slot,rule};
}
