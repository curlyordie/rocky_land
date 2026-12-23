import { readLimited } from './limits.js';
import { tokenEstimate } from './intelligence.js';
import { providerKey, providerState, reserveProvider, finishProvider, settleHttp, reportedCount } from './provider-ledger.js';

export function publicResearchUrl(value) {
  if (typeof value!=='string' || value.length>1000 || /[\s\\]/.test(value)) return null;
  try {
    const url=new URL(value), host=url.hostname.toLowerCase();
    if (url.protocol!=='https:' || url.port || url.username || url.password ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ||
        /\.(?:localhost|local|internal|test|invalid|onion|arpa|lan|home|example|corp)$/.test(host) ||
        ['r.jina.ai','s.jina.ai','rocky-land.euan-b18.workers.dev'].includes(host)) return null;
    url.hash='';
    for (const key of [...url.searchParams.keys()]) {
      if (!['id','v','page','lang'].includes(key) || !/^[\w.-]{1,80}$/.test(url.searchParams.get(key))) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return null;
  }
}

const plain=(value,max)=>typeof value==='string' ? value.replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,max) : '';

function jinaPage(data) {
  const url=publicResearchUrl(data?.url);
  const title=plain(data?.title,180);
  const extract=plain(data?.content ?? data?.description,13500);
  return url && title && extract.length>=40 ? {url,title,extract,source:title+' · Jina Reader',related:[]} : null;
}

async function retrieve(env,id,input,task,request) {
  if (env.RESEARCH_MODE!=='live' || !providerKey(env,id)) return {status:'unavailable'};
  let call, http;
  try {
    call=await reserveProvider(env,id,task,null,tokenEstimate(input));
    if (!call) return {status:'local-limit-or-disabled'};
    const reader=id==='jina-reader';
    const target=reader ? 'https://r.jina.ai/'+input : 'https://s.jina.ai/'+encodeURIComponent(input)+'?count=3';
    const response=await request(target,{redirect:'manual',signal:AbortSignal.timeout(6500),headers:{
      Authorization:'Bearer '+providerKey(env,id),Accept:'application/json','X-Timeout':'5',
      ...(reader ? {'X-Token-Budget':'7500','X-Max-Tokens':'6000','X-Respond-With':'markdown','X-Retain-Images':'none'} : {'X-Respond-With':'no-content'})}});
    http=await settleHttp(env,id,response);
    // redirect: 'manual' returns a 3xx as-is; treat any redirect as a failure instead of following it.
    if (!response.ok || response.status>=300 || response.redirected) {
      await response.body?.cancel();
      await finishProvider(env.DB,call,{status:'http-error',...http});
      return {status:'http-error',...http};
    }
    const json=JSON.parse(await readLimited(response.body,256*1024));
    const value=reader ? jinaPage(json.data) :
      (Array.isArray(json.data) ? json.data.slice(0,5).map(item=>publicResearchUrl(item?.url)).filter(Boolean) : []);
    const valid=reader ? !!value : value.length>0;
    await finishProvider(env.DB,call,{status:valid ? 'ok' : 'empty-result',...http,
      output:reportedCount(json.data?.usage?.tokens ?? json.usage?.tokens ??
        (response.headers.has('x-usage-tokens') ? Number(response.headers.get('x-usage-tokens')) : null)),
      estimatedOutput:tokenEstimate(reader ? value?.extract : JSON.stringify(value))});
    return valid ? {status:'ok',value} : {status:'empty-result'};
  } catch {
    await finishProvider(env.DB,call,{status:'unavailable',...http}).catch(()=>{});
    return {status:'unavailable'};
  }
}

export async function readWebSource(env,{url,query,seen=new Set(),request=fetch}) {
  let target=publicResearchUrl(url);
  if (!target && query) {
    const results=await retrieve(env,'jina-search',plain(query,150),'web-search',request);
    target=results.value?.find(result=>!seen.has(result));
  }
  if (!target || seen.has(target)) return null;
  const result=await retrieve(env,'jina-reader',target,'web-reading',request);
  return result.value && !seen.has(result.value.url) ? result.value : null;
}

export async function checkJinaProvider(env,id,request=fetch) {
  const state=await providerState(env,id);
  if (!state.configured) return {status:'missing-secret'};
  if (!state.confirmed) return {status:'free-tier-unconfirmed'};
  if (state.retryAt>Date.now()) return {status:'backoff'};
  const result=await retrieve(env,id,id==='jina-reader' ? 'https://example.com/' : 'example domain IANA','connection-check',request);
  return {status:result.status,http:result.http ?? null};
}
