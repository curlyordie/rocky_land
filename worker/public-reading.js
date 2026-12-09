import { readLimited } from './limits.js';
import { fetchJson, ua } from './wiki.js';
import { safeToRead } from './topics.js';

const channels = {
  art: 'UCmLqjMFxPdKcuV1oQ9lBPGg', // Proko
  tech: 'UC9-y-6csu5WGm29I7JiwpnA', // Computerphile
  networks: 'UC9-y-6csu5WGm29I7JiwpnA',
  science: 'UCHnyfMqiRRG1u-2MsSQLbXA', // Veritasium
  nature: 'UCaDoey8g61j0yFvIBAWfqvA' // BBC Earth
};
const stackSites = { art:'blender', tech:'stackoverflow', networks:'superuser', science:'physics',
  nature:'gardening', history:'history', cooking:'cooking', baking:'cooking', music:'music', popculture:'gamedev' };
const ignored = new Set(['what','which','when','where','about','with','from','does','have','would','could','should','their','this','that','first']);
const terms = text => new Set((text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter(word=>!ignored.has(word)));
const rating = (text, query) => {
  const words = terms(text);
  return [...terms(query)].filter(word=>words.has(word)).length;
};
const entities = { amp:'&', quot:'"', apos:"'", lt:'<', gt:'>', nbsp:' ' };
function plain(value) {
  return String(value ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]*>/g,' ').replace(/&(amp|quot|apos|lt|gt|nbsp|#39);/g,
    (_, key)=>entities[key] ?? "'").replace(/\s+/g,' ').trim();
}

async function youtube(request, { interest, query }) {
  if (!channels[interest]) return [];
  const url = 'https://www.youtube.com/feeds/videos.xml?channel_id='+channels[interest];
  const response = await request(url,{headers:{Accept:'application/atom+xml','User-Agent':ua},redirect:'manual',signal:AbortSignal.timeout(3000)});
  if (!response.ok || response.redirected || !/xml/i.test(response.headers.get('content-type') ?? '')) {
    await response.body?.cancel();
    return [];
  }
  const xml = await readLimited(response.body,130*1024);
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].slice(0,15).flatMap(([, entry])=>{
    const id=/<yt:videoId>([\w-]{11})<\/yt:videoId>/.exec(entry)?.[1];
    const title=plain(/<title>([\s\S]*?)<\/title>/.exec(entry)?.[1]);
    const description=plain(/<media:description>([\s\S]*?)<\/media:description>/.exec(entry)?.[1]);
    if (!id || rating(title,query)<1) return [];
    return [{title, text:description, url:'https://www.youtube.com/watch?v='+id, provider:'YouTube description'}];
  });
}

async function stack(request, { interest, query }) {
  if (!stackSites[interest]) return [];
  const params = new URLSearchParams({site:stackSites[interest],q:query,pagesize:'4',sort:'relevance',accepted:'True',filter:'withbody'});
  const data = await fetchJson(request,'https://api.stackexchange.com/2.3/search/advanced?'+params,100*1024,3000);
  const question = (data.items ?? []).find(item=>Number.isSafeInteger(item.accepted_answer_id) && rating(plain(item.title),query)>0);
  if (!question) return [];
  const answer = await fetchJson(request,'https://api.stackexchange.com/2.3/answers/'+question.accepted_answer_id+'?'+
    new URLSearchParams({site:stackSites[interest],filter:'withbody'}),65*1024,3000);
  return (answer.items ?? []).slice(0,1).map(item=>({title:question.title,text:item.body,url:question.link,provider:'Stack Exchange accepted answer'}));
}

async function nasa(request, { topic }) {
  const params=new URLSearchParams({q:topic,media_type:'image',page_size:'5'});
  const data=await fetchJson(request,'https://images-api.nasa.gov/search?'+params,100*1024,3000);
  return (data.collection?.items ?? []).flatMap(item=>{
    const info=item.data?.[0];
    if (!/^[a-z0-9_-]+$/i.test(info?.nasa_id ?? '')) return [];
    return [{title:info.title,text:info.description,url:'https://images.nasa.gov/details/'+info.nasa_id,provider:'NASA Image and Video Library'}];
  });
}

async function met(request, { topic }) {
  const base='https://collectionapi.metmuseum.org/public/collection/v1/';
  const data=await fetchJson(request,base+'search?'+new URLSearchParams({q:topic,hasImages:'true'}),60*1024,3000);
  const id=data.objectIDs?.[0];
  if (!Number.isSafeInteger(id)) return [];
  const work=await fetchJson(request,base+'objects/'+id,65*1024,3000);
  const text=[work.artistDisplayName && 'Artist or maker: '+work.artistDisplayName,work.objectDate && 'Date: '+work.objectDate,
    work.medium && 'Medium: '+work.medium,work.culture && 'Culture: '+work.culture].filter(Boolean).join('. ')+'.';
  return [{title:work.title,text,url:work.objectURL,provider:'The Metropolitan Museum of Art'}];
}

const providers = { youtube, stack, nasa, met };
export async function publicReading({interest, slot, query, topic=query, request, seen, reserve}) {
  const options = [channels[interest] && 'youtube',stackSites[interest] && 'stack',
    ['science','nature','tech','history'].includes(interest) && 'nasa',interest==='art' && 'met'].filter(Boolean);
  if (!options.length || !query) return null;
  const budgeted = async (url, init) => {
    if (!await reserve()) throw new Error('Public source allowance reached');
    return request(url, init);
  };
  try {
    const results = await providers[options[slot%options.length]](budgeted,{interest,query,topic});
    const matches = results.flatMap(({title,text,url,provider})=>{
      title=plain(title).slice(0,125);
      const observation=plain(text).slice(0,850);
      const score=rating(title,query)*3+rating(observation,query);
      if (!title || observation.length<64 || !score || !url?.startsWith('https://') || seen.has(url) || !safeToRead(title,observation)) return [];
      return [{title,observation,url,provider,source:title+' · '+provider,fixture:0,mode:'community',question:query,score}];
    });
    return matches.sort((a,b)=>b.score-a.score)[0] ?? null;
  } catch {
    return null;
  }
}
