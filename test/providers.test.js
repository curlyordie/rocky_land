import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Miniflare } from 'miniflare';
import { checkInferenceProvider, geminiModels, openRouterModels, routeInference } from '../worker/intelligence.js';
import { publicResearchUrl, readWebSource } from '../worker/jina.js';
import { providerReport, providerState, reserveProvider, setProvider } from '../worker/provider-ledger.js';
import worker from '../worker/index.js';

const names=['ROUTER','CAP','RESEARCH','OWNER','FALLBACK'];
const mf=new Miniflare({cf:false,enableDevRegistry:false,telemetry:{enabled:false},workers:[{config:{
  name:'provider-tests',compatibilityDate:'2025-11-01',
  manifest:{mainModule:'index.js',modules:{'index.js':{type:'esm',contents:'export default {}'}}},
  env:Object.fromEntries(names.map(name=>[name,{type:'d1',id:name}]))
}}]});
after(()=>mf.dispose());
const database=name=>mf.getD1Database(name);
const freeModel={id:'maker/example:free',context_length:32768,pricing:{prompt:'0',completion:'0',request:'0'},
  architecture:{input_modalities:['text','image'],output_modalities:['text']},
  supported_parameters:['response_format']};
const job={task:'program',prompt:'Return {"ok":true} based on the saved design.',maxTokens:100,validate:value=>value?.ok};
const generate=(id,cost=0)=>Response.json({model:id,choices:[{message:{content:'{"ok":true}'}}],
  usage:{prompt_tokens:20,completion_tokens:6,cost}});

test('catalogs admit only eligible free models and retain dynamic model capabilities',()=>{
  assert.deepEqual(openRouterModels({data:[
    {...freeModel,id:'maker/example'},
    {...freeModel,id:'maker/charged:free',pricing:{...freeModel.pricing,internal_reasoning:'0.01'}},
    {...freeModel,id:'maker/incomplete:free',pricing:{prompt:'0'}},
    {...freeModel,id:'maker/no-json:free',supported_parameters:[]},freeModel
  ]}).map(model=>[model.id,model.visual]),[['maker/example:free',true]]);
  assert.deepEqual(geminiModels({models:[
    {name:'models/gemini-2.5-flash-lite',supportedGenerationMethods:['generateContent'],inputTokenLimit:1000000},
    {name:'models/gemini-unknown',supportedGenerationMethods:['generateContent'],inputTokenLimit:1000000}
  ]}).map(model=>model.id),['gemini-2.5-flash-lite']);
});

test('OpenRouter makes one safe completion, reports actual usage and suspends if a charge is reported',async()=>{
  const DB=await database('ROUTER');
  const env={DB,AI_MODE:'cloudflare',OPENROUTER_API_KEY:'synthetic-openrouter-key'};
  let calls=0;
  const request=async (url,options)=>{
    calls++;
    assert.match(url,/^https:\/\/openrouter\.ai\/api\/v1\//);
    assert.equal(options.redirect,'manual'); // Workers rejects redirect: 'error'
    assert.equal(options.headers.Authorization,'Bearer synthetic-openrouter-key');
    if (url.endsWith('/models')) return Response.json({data:[freeModel]});
    const body=JSON.parse(options.body);
    assert.equal(body.model,freeModel.id);
    assert.equal(body.provider.allow_fallbacks,false);
    assert.equal(body.provider.require_parameters,true);
    assert.equal(body.provider.max_price.completion,'0');
    assert.doesNotMatch(options.body,/synthetic-openrouter-key/);
    return generate(body.model,calls===3 ? 0.001 : 0);
  };
  assert.equal((await routeInference(env,job,{request})).provider,'openrouter');
  assert.equal(calls,2);
  assert.equal(await routeInference(env,job,{request}),null);
  assert.match((await providerState(env,'openrouter')).suspended,/positive cost/i);
  assert.equal(await routeInference(env,job,{request}),null);
  assert.equal(calls,3);
  const report=await providerReport(env);
  const provider=report.providers.find(item=>item.id==='openrouter');
  assert.equal(provider.usage.input,40);
  assert.equal(provider.usage.output,12);
  assert.equal(provider.usage.cost,.001);
  assert.doesNotMatch(JSON.stringify(report),/synthetic-openrouter-key/);
});

test('Gemini uses the project confirmation, approved models and an inline visual reference',async()=>{
  const DB=await database('CAP');
  const env={DB,AI_MODE:'cloudflare',GEMINI_API_KEY:'synthetic-gemini-key'};
  let count=0;
  const image='data:image/png;base64,AAAA';
  const request=async (url,options)=>{
    count++;
    assert.equal(options.headers['x-goog-api-key'],'synthetic-gemini-key');
    assert.match(url,/^https:\/\/generativelanguage\.googleapis\.com\//);
    if (url.includes('/models?')) return Response.json({models:[
      {name:'models/gemini-2.5-flash-lite',supportedGenerationMethods:['generateContent'],inputTokenLimit:1000000}
    ]});
    const body=JSON.parse(options.body);
    assert.deepEqual(body.contents[0].parts[1],{inlineData:{mimeType:'image/png',data:'AAAA'}});
    return Response.json({candidates:[{content:{parts:[{text:'{"ok":true}'}]}}],
      usageMetadata:{promptTokenCount:15,candidatesTokenCount:6}});
  };
  assert.equal(await routeInference(env,{...job,task:'vision',image},{request}),null);
  assert.equal(count,0);
  assert.equal((await checkInferenceProvider(env,'gemini',request)).status,'catalog-verified');
  assert.equal(count,1);
  assert.equal(await setProvider(env,{id:'gemini',enabled:true,day:4,month:4}),false);
  assert.equal(await setProvider(env,{id:'gemini',enabled:true,confirmed:true,day:5,month:2}),true);
  assert.equal((await routeInference(env,{...job,task:'vision',image},{request})).provider,'gemini');
  assert.equal(await routeInference(env,{...job,task:'vision',image},{request}),null);
  assert.equal(count,2);
  await setProvider(env,{id:'gemini',enabled:true,confirmed:true,day:4,month:4});
  // The per-minute ceiling is already consumed, regardless of the raised day and month caps.
  assert.deepEqual(await Promise.all(Array.from({length:4},()=>reserveProvider(env,'gemini','research',null))),[null,null,null,null]);
});

test('fallback routes around a rate-limited provider and respects a successful native call',async()=>{
  const DB=await database('FALLBACK');
  const env={DB,AI_MODE:'cloudflare',OPENROUTER_API_KEY:'fake'};
  const request=async url=>url.endsWith('/models') ? Response.json({data:[freeModel]}) :
    new Response(null,{status:429,headers:{'Retry-After':'180'}});
  const native=async()=>({value:true,provider:'cloudflare'});
  assert.equal((await routeInference(env,job,{request,native})).provider,'cloudflare');
  const state=await providerState(env,'openrouter');
  assert.ok(state.retryAt>Date.now()+150000);
  assert.equal((await routeInference(env,job,{request:assert.fail,native,preferNative:true})).provider,'cloudflare');
  assert.ok((await providerReport(env)).events.some(item=>item.provider==='cloudflare' && item.status==='fallback'));
});

test('Jina only reads public URLs, uses search results as untrusted evidence, and records tokens',async()=>{
  for (const url of ['http://site.net','https://127.0.0.1/','https://[::1]/','https://host.internal/',
    'https://user:pass@site.net/','https://site.net:8080/','https://r.jina.ai/https://site.net']) {
    assert.equal(publicResearchUrl(url),null);
  }
  assert.equal(publicResearchUrl('https://site.net/help?token=discard&lang=en#top'),'https://site.net/help?lang=en');
  const DB=await database('RESEARCH');
  const env={DB,RESEARCH_MODE:'live',JINA_API_KEY:'fake'};
  await setProvider(env,{id:'jina-reader',enabled:true,confirmed:true,day:3,month:3});
  assert.equal(await readWebSource(env,{query:'art glazing',request:assert.fail}),null);
  await setProvider(env,{id:'jina-search',enabled:true,confirmed:true,day:3,month:3});
  const sources=[];
  const read=await readWebSource(env,{query:'art glazing',request:async (url,options)=>{
    sources.push(url);
    assert.equal(options.headers.Authorization,'Bearer fake');
    if (url.startsWith('https://s.jina.ai/')) return Response.json({data:[
      {url:'https://localhost/a'},{url:'https://example.com/guide'}
    ]}, {headers:{'X-Usage-Tokens':'10000'}});
    return Response.json({data:{url:'https://example.com/guide',title:'Glazing guide',
      content:'Let the earlier layer dry before applying a translucent wash.',usage:{tokens:26}}});
  }});
  assert.deepEqual(sources,['https://s.jina.ai/art%20glazing?count=3','https://r.jina.ai/https://example.com/guide']);
  assert.match(read.extract,/translucent wash/);
  const providers=(await providerReport(env)).providers;
  assert.equal(providers.find(item=>item.id==='jina-reader').usage.output,26);
  assert.equal(providers.find(item=>item.id==='jina-search').usage.output,10000);
});

test('the Worker requires the owner key for settings and checks',async()=>{
  const DB=await database('OWNER');
  const env={DB,WISH_APPROVAL_KEY:'owner-only'};
  const action=(value,key)=>worker.fetch(new Request('https://example.com/api/rocky/owner',{method:'POST',
    headers:key ? {Authorization:'Bearer '+key} : {},body:JSON.stringify(value)}),env,{});
  assert.equal((await action({action:'provider-check',value:'gemini'})).status,401);
  const check=await action({action:'provider-check',value:'gemini'},'owner-only');
  assert.deepEqual(await check.json(),{status:'missing-secret'});
  const limit=await action({action:'provider-settings',value:{id:'openrouter',enabled:true,day:999,month:100}},'owner-only');
  assert.equal(limit.status,400);
});

test('provider and Jina requests use Workers-safe manual redirects and reject a 302 without following it',async()=>{
  const DB=await database('RESEARCH');
  const env={DB,AI_MODE:'cloudflare',OPENROUTER_API_KEY:'synthetic-openrouter-key',RESEARCH_MODE:'live',JINA_API_KEY:'fake'};
  const redirects=[];
  const redirecting=async (url,options)=>{
    redirects.push(url);
    assert.equal(options.redirect,'manual','Workers rejects redirect: error');
    return new Response(null,{status:302,headers:{Location:'https://elsewhere.example/'}});
  };
  // A 302 during model discovery is an HTTP failure, not a thrown 'unavailable'.
  assert.equal(await routeInference(env,job,{request:redirecting}),null);
  const calls=(await DB.prepare("SELECT provider,task,status,http FROM rocky_provider_calls WHERE provider='openrouter' ORDER BY rowid DESC LIMIT 1").all()).results;
  assert.equal(calls[0].task,'model-discovery');
  assert.equal(calls[0].status,'http-error');
  assert.equal(calls[0].http,302);
  assert.equal(redirects.length,1,'the redirect target is never requested');

  // Clear the cached empty catalog so discovery runs again, then answer discovery normally and redirect the completion.
  await DB.prepare("DELETE FROM rocky_provider_cache WHERE provider='openrouter'").run().catch(()=>{});
  let completions=0;
  const completionRedirect=async (url,options)=>{
    assert.equal(options.redirect,'manual');
    if (url.endsWith('/models')) return Response.json({data:[freeModel]});
    completions++;
    return new Response('{"ok":true}',{status:302,headers:{'Content-Type':'application/json',Location:'https://elsewhere.example/'}});
  };
  assert.equal(await routeInference(env,{...job,before:async()=>true},{request:completionRedirect}),null);
  assert.equal(completions,1);

  await setProvider(env,{id:'jina-reader',enabled:true,confirmed:true,day:9,month:9});
  let jinaCalls=0;
  const jinaRedirect=async (url,options)=>{ jinaCalls++; assert.equal(options.redirect,'manual');
    return new Response(null,{status:302,headers:{Location:'https://elsewhere.example/'}}); };
  assert.equal(await readWebSource(env,{url:'https://example.com/redirected-guide',request:jinaRedirect}),null);
  assert.equal(jinaCalls,1);
  const jina=(await DB.prepare("SELECT status,http FROM rocky_provider_calls WHERE provider='jina-reader' ORDER BY rowid DESC LIMIT 1").all()).results[0];
  assert.equal(jina.status,'http-error');
  assert.equal(jina.http,302);
});
