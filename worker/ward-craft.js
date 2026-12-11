import { wardWear } from '../src/ward-life.js';
import { landmarks } from '../src/world-config.js';

const practice = [
  ['graffiti', /graffiti|mural|street art|stencil|lettering|typography/i],
  ['paint', /pigment|colour|color|contrast|palette|paint|art deco/i],
  ['banner', /flag|banner|herald|festival|textile|weav/i],
  ['architecture', /architect|facade|façade|roof|gothic|brutalis|architecture|art deco/i],
  ['ship', /sea shant|seafaring|sailing|shipbuild|sailing ship|pirat|maritime|tall ship|sailboat/i]
];
const titles = {
  awning:'Putting up a rain shelter at', graffiti:'Painting street art on', paint:'Repainting', banner:'Hanging a banner at', architecture:'Remodelling the roof at'
};
const palettes = ['#e17763','#68b4b0','#ad86db','#e1bc6a','#769bcf'];
const styles = ['gable','stepped','tower'];
const facades = Object.entries(landmarks).filter(([,place])=>!place.outdoor);

export function discoverWardEditing(life, action, slot, roll) {
  if (life.ward?.editing || !['craftWard','garden','quiet','walkDog','lookout','row'].includes(action)) return null;
  const hasExperience = life.ward?.works?.length || life.ward?.lake?.stage===3 || life.garden?.length || life.fieldBuilds?.length;
  if (!hasExperience || roll(slot,774)>=.26) return null;
  const text = 'I already changed a bit of this place. I could come back, try it a different way, or take it down if I’m done with it.';
  life.ward = {...life.ward, editing:{at:slot,text}};
  return text;
}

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
  const learned=Object.values(life.artefacts ?? {}).find(item=>item.skill==='composition' && item.understoodAt && !item.applied);
  if(learned) {
    const target=roll(slot,853)<.5 ? 'relay' : 'gallery';
    const reason='I want to try what the test print showed me: one light shape, a clear gap around it, and a dark backing.';
    options.push([{action:'craftWard',location:target,interest:'art',activity:'Trying a high-contrast stencil near '+landmarks[target].name,
      thought:reason,craft:{kind:'stencil',target,edit:'add',artefact:learned.id,color:'#f0cc90',title:learned.title,reason,origin:learned.understoodAt}},2.6]);
  }
  const print=(life.cafeChat?.exchanges ?? []).find(chat=>chat.print && slot-chat.slot<216)?.print;
  if (print && ward.lastPrint!==print.at && !works.some(item=>item.kind==='stencil' && slot-item.at<144)) {
    const reason=`Moth showed me “${print.title}”. I want to see whether that trick still works on a wall outside. ${print.detail}`;
    options.push([{action:'craftWard',location:'relay',interest:'art',activity:'Trying a small stencil beside Relay',thought:reason,
      craft:{kind:'stencil',target:'relay',edit:'add',color:'#90cbd0',title:print.title,reason,origin:print.at}},2.5]);
  }
  if (ward.editing && slot-ward.editing.at>=9) {
    const mature = works.filter(work=>slot-work.at>=144);
    const existing = mature[Math.floor(roll(slot,775)*mature.length)];
    if (existing) {
      const remove = roll(slot,776)<.34;
      const colors = palettes.filter(color=>color!==existing.color);
      const roofs = styles.filter(style=>style!==existing.style);
      const color = colors[Math.floor(roll(slot,777)*colors.length)];
      const style = roofs[Math.floor(roll(slot,778)*roofs.length)];
      const place = landmarks[existing.target].name;
      const feature = {paint:'paint',banner:'banner',graffiti:'mural',architecture:'roof',awning:'rain shelter',stencil:'stencil'}[existing.kind];
      const move = !remove && existing.kind==='banner';
      const faded=wardWear(existing,slot)>0;
      const activity = move ? `Moving the banner at ${place}` : remove ? `Removing the ${feature} at ${place}` : `Reworking the ${feature} at ${place}`;
      const reason = move ? 'The light washes the colour out where I hung it. I want to see it on the other side of the door.'
        : faded && !remove ? 'Weather has taken some of the colour out. I want to see what a new layer does.'
        : remove ? 'I’ve lived with it for a while. I want to see how the place feels with that gone.'
        : 'I’ve walked past this enough to know what I’d change if I did it again.';
      options.push([{action:'craftWard',location:existing.target,interest:'places',activity,thought:reason,
        craft:{...existing,color:move ? existing.color : color,style,side:move ? -(existing.side ?? -1) : existing.side,reason,edit:remove ? 'remove' : 'revise'}},1.4]);
    }
    const rain = life.weather?.notices?.filter(item=>item.kind==='rain' && slot-item.at<1008) ?? [];
    if (rain.length>=2 && !works.some(work=>work.kind==='awning') && rain[0].at!==ward.lastShelterRain) {
      const target = roll(slot,779)<.5 ? 'university' : 'kitchen';
      const activity = `${titles.awning} ${landmarks[target].name}`;
      const reason = 'Rain keeps catching me on the way through. I’d like somewhere dry to stand for a minute.';
      options.push([{action:'craftWard',location:target,interest:'places',activity,thought:reason,
        craft:{kind:'awning',target,color:'#769bcf',title:'Rain shelter',reason,origin:rain[0].at,edit:'add'}},2.0]);
    }
  }
  const used = new Set([...works.map(item=>item.origin),...(ward.retiredOrigins ?? [])]);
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
    result = craft.edit==='remove' ? 'I took it down. I’ll see whether I miss it.'
      : craft.edit==='revise' ? 'I tried a different version. I want to see how it looks after a few days.'
      : {awning:'There’s a dry spot by the door now.',stencil:'I left a small test print beside Relay. I’ll see how it reads from the street.',graffiti:'I left it where people actually walk past.',paint:'I wanted to see that colour out in the street, in different light.',
      banner:'I hung it high enough to catch the wind.',architecture:'I wanted the building to have its own silhouette.'}[craft.kind];
    // An old coat of paint can be replaced, while work on other parts of the building survives.
    const works = (ward.works ?? []).filter(item=>item.target!==craft.target || item.kind!==craft.kind);
    life.ward = {...ward,last:slot,works:craft.edit==='remove' ? works : [{...craft,at:slot,result},...works]};
    if(craft.edit==='remove') life.ward.retiredOrigins=[craft.origin,...(ward.retiredOrigins ?? [])].slice(0,24);
    if(craft.kind==='stencil' && craft.edit==='add' && !craft.artefact) life.ward.lastPrint=craft.origin;
    if(craft.kind==='awning' && craft.edit==='add') life.ward.lastShelterRain=craft.origin;
  }
  return result;
}
