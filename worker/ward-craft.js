import { landmarks } from '../src/world-config.js';

const practice = [
  ['graffiti', /graffiti|mural|street art|stencil|lettering|typography/i],
  ['paint', /pigment|colour|color|contrast|palette|paint|art deco/i],
  ['banner', /flag|banner|herald|festival|textile|weav/i],
  ['architecture', /architect|facade|façade|roof|gothic|brutalis|architecture|art deco/i],
  ['ship', /sea shant|seafaring|sailing|shipbuild|sailing ship|pirat|maritime|tall ship|sailboat/i]
];
const titles = {
  graffiti:'Painting street art on', paint:'Repainting', banner:'Hanging a banner at', architecture:'Remodelling the roof at'
};
const palettes = ['#e17763','#68b4b0','#ad86db','#e1bc6a','#769bcf'];
const styles = ['gable','stepped','tower'];
const facades = Object.entries(landmarks).filter(([,place])=>!place.outdoor);

export function wardCraftOptions(life, slot, roll) {
  const ward = life.ward ?? {};
  const works = ward.works ?? [];
  const lake = ward.lake;
  const learning = life.lesson;
  const threads = [...(life.opinions ?? []).slice(0,5)];
  if (learning?.url) threads.push({at:learning.at, title:learning.topic, text:learning.summary, url:learning.url});
  const options = [];
  if (lake && lake.stage < 3 && slot-lake.at>=6) {
    const activity = ['','Excavating the new inlet','Rigging the sailing ship'][lake.stage];
    options.push([{action:'craftWard',location:'lake',interest:'places',activity,thought:lake.reason,
      craft:{...lake,stage:lake.stage+1}}, 4.2]);
  }
  if (slot-(ward.last ?? -Infinity)<9) return options;
  const used = new Set(works.map(item=>item.origin));
  for (const [index, view] of threads.entries()) {
    if (!view.url || !view.title || view.stance==='pass' || slot-view.at>=288 || used.has(view.at)) continue;
    const words = view.title+' '+view.text;
    const ideas = practice.filter(([kind,pattern])=>pattern.test(words) && (kind!=='ship' || !lake));
    if (!ideas.length) continue;
    const [kind] = ideas[Math.floor(roll(slot,581+index)*ideas.length)];
    const [target, place] = facades[Math.floor(roll(slot,601+index)*facades.length)];
    const color = palettes[Math.floor(roll(slot,620+index)*palettes.length)];
    const style = styles[Math.floor(roll(view.at,661)*styles.length)];
    const craft = {kind,target:kind==='ship' ? 'lake' : target,style,color,title:view.title,reason:view.text,url:view.url,origin:view.at};
    const activity = kind==='ship' ? 'Surveying Mercury Lake for a sailing project' : `${titles[kind]} ${place.name}`;
    options.push([{action:'craftWard', location:craft.target, interest:'places', activity, thought:view.text,
      craft:kind==='ship' ? {...craft,stage:1} : craft}, view.stance==='try' ? 3.4 : 2.4]);
  }
  return options;
}

export function finishWardCraft(life, craft, slot) {
  const ward = life.ward ?? {works:[]};
  let result;
  if (craft.kind==='ship') {
    const stage = craft.stage;
    result = ['','I’ve marked where the inlet could go. I want room to turn under sail.',
      'The inlet is open. There’s enough room now to bring a boat about.',
      'The rig is up. I want to see how she handles once I get away from the pier.'][stage];
    life.ward = {...ward,last:slot,lake:{...craft,at:slot,result}};
  } else {
    result = {graffiti:'I left it where people actually walk past.',paint:'I wanted to see that colour out in the street, in different light.',
      banner:'I hung it high enough to catch the wind.',architecture:'I wanted the building to have its own silhouette.'}[craft.kind];
    // An old coat of paint can be replaced, while work on other parts of the building survives.
    const works = (ward.works ?? []).filter(item=>item.target!==craft.target || item.kind!==craft.kind);
    life.ward = {...ward,last:slot,works:[{...craft,at:slot,result},...works]};
  }
  return result;
}
