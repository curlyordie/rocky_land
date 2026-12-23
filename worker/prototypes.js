import { designGame, gameShape, validGame } from './workshop-games.js';
import { gameRules, practiceSource } from './practice.js';

export async function developPrototype(env,state,free,topic,recent,date) {
  const step=free.directed ?? {};
  const reference=step.previous ?? free.intention?.previous;
  const previous=recent.find(item=>item.game && (reference!=null ? item.slot===reference : item.topic.toLowerCase()===topic.toLowerCase()));
  const source=practiceSource(state.life,step,topic,'game') ?? (free.intention?.url ?
    {title:free.intention.subject,url:free.intention.url,summary:free.intention.reason} : previous?.game?.lineage?.source ?? null);
  const rule=gameRules.includes(step.rule) ? step.rule : previous?.game?.lineage?.rule;
  const distinct=game=>validGame(game) && !recent.some(item=>item.game && gameShape(item.game)===gameShape(game));
  const game=distinct(step.game) ? step.game : await designGame(env,{
    slot:state.slot,date,idea:{design:[step.doing,free.thought,source?.summary,rule,step.resource].filter(Boolean).join(' ')},
    topic,recent,earlier:previous?.game
  });
  if (!distinct(game)) return null;
  const change=previous ? 'I changed the playable rules and checked that two endings are reachable.' :
    'I wrote playable rules for the idea and checked that two endings are reachable.';
  const lineage={rule,change,revision:previous ? (previous.game.lineage?.revision ?? 1)+1 : 1,
    ...(previous ? {parent:previous.slot,parentTitle:previous.title} : {}),
    ...(source ? {source:{title:source.title,url:source.url}} : {})};
  return {game:{...game,lineage},source,change,parent:previous?.slot,rule};
}
