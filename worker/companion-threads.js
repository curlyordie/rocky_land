import { placeOf } from '../src/world-config.js';

export const companionThreadLifetime=288;
const line=(who,text)=>({who,text});

export function companionThreadChat(life, slot, roll) {
  if (roll(slot,816)>=.64) return null;
  const threads=life.companionThreads ?? [];
  const done=threads.find(item=>item.result && !item.discussedAt && slot-item.result.at>=3 && slot-item.at<companionThreadLifetime);
  if(done) {
    const rickyStarts=roll(slot,817)<.5;
    const rocky=line('rocky',done.result.text);
    const ricky=line('ricky', "So that’s what you were looking for. I’d have gone straight past it.");
    return {kind:'follow-up',topic:done.topic,thread:{id:done.id,followUp:true},
      lines:rickyStarts
        ? [line('ricky',`Did you get to ${done.place} after we talked?`),rocky,ricky]
        : [rocky,line('ricky','What made you give it another look?'),line('rocky','You got me wondering about it. It stayed with me.') ]};
  }
  const learned=life.dog?.learned?.at(-1);
  const weather=(life.weather?.notices ?? []).find(item=>slot-item.at<72 && ['fog','rain','haze'].includes(item.kind));
  const art=(life.venueVisits ?? []).find(item=>item.style && slot-item.at<96);
  const awarded=(id)=>!threads.some(item=>item.id===id);
  const openings=[];
  if (learned?.text && placeOf(learned.location) && slot-learned.slot<72 && awarded('ricky:'+learned.slot)) {
    const place=placeOf(learned.location).name;
    openings.push({id:'ricky:'+learned.slot,owner:'ricky',topic:place,place,action:'quiet',location:learned.location,
      interest:'places',activity:`Looking around ${place} after talking with Ricky`,
      reason:`Ricky told me what he noticed at ${place}. I’d like to see what I missed.`,
      lines:[line('ricky',learned.text),line('rocky',`What made you stop at ${place}?`),
        line('ricky','I had the time to stand still. You might see something else if you go.')]});
  }
  if (weather && awarded('weather:'+weather.at)) {
    const place='Mercury Lake';
    openings.push({id:'weather:'+weather.at,owner:'rocky',topic:'Weather at the lake',place,action:'lookout',location:'lookout',
      interest:'nature',activity:'Looking out over Mercury Lake after talking with Ricky',
      reason:`Ricky got me wondering what ${weather.kind} does to the view across the lake.`,
      lines:[line('rocky',`Did you notice the ${weather.kind} earlier? I wonder what it did to the view from the hill.`),
        line('ricky','I’d look at the far bank. That’s where I notice what’s missing.'),line('rocky','Might be worth going up there when it changes again.')]});
  }
  if (art && awarded('art:'+art.at)) {
    openings.push({id:'art:'+art.at,owner:'rocky',topic:art.title,place:'the Chalk Wall',action:'draw',location:'wall',
      interest:'art',activity:'Trying an idea from the gallery at the Chalk Wall',
      reason:`Talking it over with Ricky made me want to try a detail from “${art.title}”. ${art.detail}`,url:art.url,referenceId:art.id,
      lines:[line('rocky',`I’m still thinking about “${art.title}”. ${art.detail}`),
        line('ricky','Which part would still work if you put it somewhere we know?'),line('rocky','I could try that. I’d have to leave half the original out.')]});
  }
  const opening=openings[Math.floor(roll(slot,818)*openings.length)];
  if (!opening) return null;
  const {lines,...thread}=opening;
  return {kind:'thread',topic:thread.topic,lines,thread};
}

export function rememberCompanionChat(life, chat, slot) {
  const thread=chat?.thread;
  if (!thread) return;
  const threads=life.companionThreads ?? [];
  life.companionThreads=thread.followUp
    ? threads.map(item=>item.id===thread.id ? {...item,discussedAt:slot} : item)
    : [{...thread,at:slot},...threads.filter(item=>item.id!==thread.id)].slice(0,8);
}

export function companionOuting(life,slot,roll) {
  const options=(life.companionThreads ?? []).filter(item=>!item.result && slot-item.at>=6 && slot-item.at<companionThreadLifetime);
  const thread=options[Math.floor(roll(slot,820)*options.length)];
  if (!thread || roll(slot,821)>=(1-(slot-thread.at)/companionThreadLifetime)*.72) return null;
  return {action:thread.action,location:thread.location,interest:thread.interest,activity:thread.activity,
    thought:thread.reason,companionId:thread.id,pursuit:{title:thread.activity,subject:thread.topic,reason:thread.reason,url:thread.url,referenceId:thread.referenceId}};
}

export function finishCompanionOuting(life, plan, slot) {
  const current=life.companionThreads?.find(item=>item.id===plan.free?.companionId);
  if (!current || current.action!==plan.action) return null;
  const drawing=plan.state.experience?.drawing;
  const sky=life.weather?.samples?.[0];
  const text=drawing ? `I tried it at the Chalk Wall. I called the picture “${drawing.topic}”.`
    : current.action==='lookout' && sky?.at===slot ? `I went up to the lookout. The sky was ${sky.kind==='sandstorm' ? 'full of dust' : sky.kind==='rain' ? 'grey with rain' : sky.kind==='fog' ? 'foggy' : sky.kind==='haze' ? 'hazy' : sky.kind}. I got to compare it with the last time.`
    : current.action==='draw' ? null : `I went back to ${current.place} and took my time looking around.`;
  if (!text) return null;
  life.companionThreads=life.companionThreads.map(item=>item===current ? {...item,result:{at:slot,text}} : item);
  return text;
}
