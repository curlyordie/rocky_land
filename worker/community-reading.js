import { readLimited } from './limits.js';
import { fetchJson, ua, slugOf } from './wiki.js';
import { safeToRead } from './topics.js';

const communities={
  art:'ArtistLounge', coffee:'Coffee', cooking:'Cooking', baking:'Breadit', nature:'gardening',
  history:'AskHistorians', places:'architecture', music:'WeAreTheMusicMakers', science:'askscience',
  networks:'selfhosted', tech:'selfhosted', oddities:'Worldbuilding', popculture:'boardgames',
  sport:'running', language:'linguistics', news:'worldnews'
};
const hnTopics={ art:'art design', coffee:'coffee', cooking:'food', nature:'garden', history:'history',
  places:'cities', music:'music', science:'science', networks:'self hosting', tech:'hardware',
  language:'language', sport:'running', popculture:'games', news:'independent news' };
const cooldown=new Map();
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—'};
const decode=text=>text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(entity,value)=>{
  if(!value.startsWith('#')) return entities[value.toLowerCase()] ?? entity;
  const number=value[1].toLowerCase()==='x' ? parseInt(value.slice(2),16) : Number(value.slice(1));
  return number>0 && number<=0x10ffff ? String.fromCodePoint(number) : ' ';
});
const plain=text=>decode(decode(String(text ?? '')).replace(/<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>/gi,' ')
  .replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
const extract=(entry,tag)=>new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+tag+'>','i').exec(entry)?.[1] ?? '';

export function readingKey(url) {
  const value=String(url);
  try {
    const parsed=new URL(value);
    if(parsed.hostname==='www.reddit.com') return 'reddit:'+(/\/comments\/([a-z0-9]+)\b/i.exec(parsed.pathname)?.[1] ?? value);
    if(parsed.hostname==='news.ycombinator.com') return 'hn:'+(parsed.searchParams.get('id') ?? value);
  } catch { return ''; }
  return slugOf(value);
}

function item(title,observation,url,provider,seen) {
  title=plain(title).slice(0,125);
  observation=plain(observation).slice(0,400);
  if(!title || observation.length<64 || seen.has(readingKey(url)) || !safeToRead(title,observation)) return null;
  return {title,observation,url,provider,source:title+' · '+provider,fixture:0,mode:'community',question:title};
}

async function reddit(interest, request, seen, query) {
  const community=communities[interest] ?? 'AskHistorians';
  const endpoint=query ? 'https://www.reddit.com/search.rss?'+new URLSearchParams({q:query,sort:'relevance',limit:'12'})
    : 'https://www.reddit.com/r/'+community+'/top/.rss?t=week&limit=12';
  const response=await request(endpoint,{headers:{Accept:'application/atom+xml, application/rss+xml','User-Agent':ua},redirect:'manual',signal:AbortSignal.timeout(2600)});
  if(!response.ok || response.redirected || !/(?:xml|rss)/i.test(response.headers.get('content-type') ?? '')) {
    await response.body?.cancel();
    if([401,403,429,503].includes(response.status)) cooldown.set('reddit',Date.now()+3600000);
    return [];
  }
  const body=await readLimited(response.body,120*1024);
  return [...body.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].slice(0,12).flatMap(([,entry])=>{
    const link=/<link\s[^>]*href=["']([^"']+)["']/i.exec(entry)?.[1];
    if(!link) return [];
    const path=new URL(decode(link),endpoint);
    const match=/^\/r\/([a-z0-9_]+)\/comments\/([a-z0-9]+)(?:\/|$)/i.exec(path.pathname);
    if (!query && match?.[1].toLowerCase()!==community.toLowerCase()) return [];
    if(path.protocol!=='https:' || path.hostname!=='www.reddit.com' || !match) return [];
    const content=plain(extract(entry,'content')).replace(/^submitted by\s+\S+\s*/i,'').replace(/\[link\]\s*\[comments\].*$/i,'').trim();
    if(/^https?:\/\/\S+$/i.test(content)) return [];
    const result=item(extract(entry,'title'),content,'https://www.reddit.com/r/'+match[1]+'/comments/'+match[2]+'/', 'Reddit',seen);
    return result ? [result] : [];
  });
}

async function hackerNews(interest, request, seen, query) {
  const endpoint=new URL('https://hn.algolia.com/api/v1/search');
  endpoint.search=new URLSearchParams({query:query || hnTopics[interest] || 'making things',tags:'ask_hn',hitsPerPage:'10',numericFilters:'points>5'});
  const data=await fetchJson(request,endpoint.toString(),80*1024,2700);
  return (data.hits ?? []).flatMap(hit=>{
    if(!/^\d+$/.test(String(hit.objectID))) return [];
    const result=item(hit.title,hit.story_text,'https://news.ycombinator.com/item?id='+hit.objectID,'Hacker News',seen);
    return result ? [result] : [];
  });
}

export async function communityReading({interest,slot,request,seen,reserve,query=null}) {
  const providers=slot%3===0 ? ['hn','reddit'] : ['reddit','hn'];
  for(const provider of providers) {
    if((cooldown.get(provider) ?? 0)>Date.now() || !await reserve(provider)) continue;
    try {
      const options=await (provider==='reddit' ? reddit : hackerNews)(interest,request,seen,query);
      if(options.length) return options[slot%Math.min(options.length,4)];
    } catch {
      // A missing feed doesn't cost him the visit.
    }
  }
  return null;
}
