import { operator } from './operator.js';
export const providerPolicies = {
  cloudflare: { label:'Cloudflare Workers AI' },
  groq: { label:'Groq', key:'GROQ_API_KEY', day:12, month:240, minute:2 },
  gemini: { label:'Google Gemini', key:'GEMINI_API_KEY', day:12, month:240, minute:2, confirm:true },
  openrouter: { label:'OpenRouter', key:'OPENROUTER_API_KEY', day:18, month:450, minute:3 },
  'jina-reader': { label:'Jina Reader', key:'JINA_API_KEY', day:14, month:300, minute:3, confirm:true },
  'jina-search': { label:'Jina Search', key:'JINA_API_KEY', day:4, month:80, minute:1, confirm:true }
};

const schema = [
  `CREATE TABLE IF NOT EXISTS rocky_provider_settings (
    provider TEXT PRIMARY KEY, enabled INTEGER, confirmed INTEGER NOT NULL DEFAULT 0,
    day_limit INTEGER, month_limit INTEGER, suspended TEXT, retry_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS rocky_provider_calls (
    id TEXT PRIMARY KEY, provider TEXT NOT NULL, task TEXT NOT NULL, model TEXT, at INTEGER NOT NULL,
    status TEXT NOT NULL, http INTEGER, input INTEGER, output INTEGER, estimated_input INTEGER,
    estimated_output INTEGER, cost REAL, remaining INTEGER
  )`,
  'CREATE INDEX IF NOT EXISTS rocky_provider_call_time ON rocky_provider_calls(provider,at)',
  `CREATE TABLE IF NOT EXISTS rocky_provider_cache (
    provider TEXT PRIMARY KEY, seen INTEGER NOT NULL, data TEXT NOT NULL
  )`
];

const opened = new WeakMap();
export async function prepareProviders(db) {
  let ready = opened.get(db);
  if (!ready) {
    ready = db.batch(schema.map(sql=>db.prepare(sql))).catch(error=>{
      opened.delete(db);
      throw error;
    });
    opened.set(db,ready);
  }
  await ready;
}

/** @param {{GROQ_API_KEY?: string, GEMINI_API_KEY?: string, OPENROUTER_API_KEY?: string, JINA_API_KEY?: string}} env */
export const providerKey = (env,id) => {
  const value=env[providerPolicies[id]?.key];
  return typeof value === 'string' ? value.trim() : '';
};

export async function providerState(env,id) {
  const policy=providerPolicies[id];
  await prepareProviders(env.DB);
  const saved=await env.DB.prepare('SELECT * FROM rocky_provider_settings WHERE provider=?').bind(id).first();
  return { configured:id==='cloudflare' ? !!env.AI : !!providerKey(env,id),
    enabled:saved?.enabled==null ? !policy.confirm : !!saved.enabled,
    confirmed:!policy.confirm || !!saved?.confirmed, suspended:saved?.suspended ?? null,
    retryAt:saved?.retry_at ?? null, day:saved?.day_limit ?? policy.day, month:saved?.month_limit ?? policy.month };
}

export async function setProvider(env,input) {
  if (!input || !Object.hasOwn(providerPolicies,input.id) || typeof input.enabled!=='boolean') return false;
  const policy=providerPolicies[input.id];
  if (policy.confirm && input.enabled && input.confirmed!==true) return false;
  if (policy.day && (!Number.isInteger(input.day) || input.day<0 || input.day>policy.day ||
      !Number.isInteger(input.month) || input.month<0 || input.month>policy.month)) return false;
  await prepareProviders(env.DB);
  await env.DB.prepare(`INSERT INTO rocky_provider_settings(provider,enabled,confirmed,day_limit,month_limit)
    VALUES (?,?,?,?,?) ON CONFLICT(provider) DO UPDATE SET enabled=excluded.enabled,confirmed=excluded.confirmed,
    day_limit=excluded.day_limit,month_limit=excluded.month_limit`)
    .bind(input.id,+input.enabled,+!!input.confirmed,policy.day ? input.day : null,policy.month ? input.month : null).run();
  return true;
}

export async function cloudflareProviderEnv(env) {
  if (!env.AI) return env;
  const state=await providerState(env,'cloudflare').catch(()=>null);
  return state?.enabled===false ? {...env,AI:undefined} : env;
}

export function quotaWindows(now=Date.now()) {
  const date=new Date(now), year=date.getUTCFullYear(), month=date.getUTCMonth(), day=date.getUTCDate();
  return {dayStart:Date.UTC(year,month,day),dayReset:Date.UTC(year,month,day+1),
    monthStart:Date.UTC(year,month),monthReset:Date.UTC(year,month+1)};
}

export async function reserveProvider(env,provider,task,model,estimate=null) {
  const db=env.DB, now=Date.now(), id=crypto.randomUUID();
  const state=await providerState(env,provider);
  const metadataCheck=provider==='gemini' && task==='catalog-check';
  const diagnostic=task==='catalog-check' || task==='connection-check';
  if (!state.configured || state.suspended || (!state.confirmed && !metadataCheck) ||
      (!state.enabled && !diagnostic) || state.retryAt>now) return null;
  const {dayStart,monthStart}=quotaWindows(now);
  const row=await db.prepare(`INSERT INTO rocky_provider_calls(id,provider,task,model,at,status,estimated_input)
    SELECT ?,?,?,?,?,'pending',? WHERE
      (SELECT COUNT(*) FROM rocky_provider_calls WHERE provider=? AND at>=? AND status!='fallback') < ?
      AND (SELECT COUNT(*) FROM rocky_provider_calls WHERE provider=? AND at>=? AND status!='fallback') < ?
      AND (SELECT COUNT(*) FROM rocky_provider_calls WHERE provider=? AND at>=? AND status!='fallback') < ?
      AND NOT EXISTS (SELECT 1 FROM rocky_provider_settings WHERE provider=? AND
        (suspended IS NOT NULL OR retry_at>? OR (enabled=0 AND ?=0)))
    RETURNING id`).bind(id,provider,task,model,now,estimate,provider,dayStart,state.day,provider,monthStart,state.month,
    provider,now-60000,providerPolicies[provider].minute,provider,now,+diagnostic).first();
  return row?.id ?? null;
}

export async function finishProvider(db,id,{ status,http=null,input=null,output=null,estimatedOutput=null,cost=null,remaining=null }) {
  if (!id) return;
  await db.prepare(`UPDATE rocky_provider_calls SET status=?,http=?,input=?,output=?,estimated_output=?,cost=?,remaining=? WHERE id=?`)
    .bind(status,http,input,output,estimatedOutput,cost,remaining,id).run();
}

export async function providerBackoff(db,id,retryAt,suspended=null) {
  await db.prepare(`INSERT INTO rocky_provider_settings(provider,retry_at,suspended) VALUES (?,?,?)
    ON CONFLICT(provider) DO UPDATE SET retry_at=excluded.retry_at,
    suspended=COALESCE(excluded.suspended,rocky_provider_settings.suspended)`).bind(id,retryAt,suspended).run();
}

export const reportedCount=value=>Number.isSafeInteger(value) && value>=0 ? value : null;

export async function settleHttp(env,id,response) {
  if (response.status===429) {
    const header=response.headers.get('retry-after');
    const delay=!header ? 60000 : /^\d+$/.test(header) ? Number(header)*1000 : Date.parse(header)-Date.now();
    await providerBackoff(env.DB,id,Date.now()+Math.max(1000,Math.min(86400000,Number.isFinite(delay) ? delay : 60000)));
  }
  if ([401,403].includes(response.status)) await providerBackoff(env.DB,id,Date.now()+900000);
  const value=response.headers.get('x-ratelimit-remaining-requests');
  return {http:response.status,remaining:value===null ? null : reportedCount(Number(value))};
}

export async function providerCache(db,id) {
  await prepareProviders(db);
  const row=await db.prepare('SELECT seen,data FROM rocky_provider_cache WHERE provider=?').bind(id).first();
  return row ? {at:row.seen,...JSON.parse(row.data)} : null;
}

export async function saveProviderCache(db,id,data) {
  await db.prepare(`INSERT INTO rocky_provider_cache(provider,seen,data) VALUES (?,?,?)
    ON CONFLICT(provider) DO UPDATE SET seen=excluded.seen,data=excluded.data`).bind(id,Date.now(),JSON.stringify(data)).run();
}

export async function providerReport(env) {
  const db=env.DB;
  await prepareProviders(db);
  const windows=quotaWindows();
  const native=db.prepare(`SELECT COUNT(*) AS monthly, SUM(utc_day=date('now')) AS daily,
    SUM(status='uncertain') AS failures, SUM(neurons) AS neurons,
    SUM(CASE WHEN json_valid(usage) THEN json_extract(usage,'$.prompt_tokens') END) AS input,
    SUM(CASE WHEN json_valid(usage) THEN json_extract(usage,'$.completion_tokens') END) AS output
    FROM (SELECT utc_day,status,reserved AS neurons,usage FROM ai_usage UNION ALL
      SELECT utc_day,status,reserved AS neurons,NULL AS usage FROM chat_usage)
    WHERE utc_day>=date('now','start of month')`).first().catch(()=>null);
  const [usage,tasks,recent]=await db.batch([
    db.prepare(`SELECT provider,
      SUM(at>=?) AS daily, COUNT(*) AS monthly, SUM(status NOT IN ('ok','pending')) AS failures,
      SUM(input) AS input, SUM(output) AS output, SUM(CASE WHEN input IS NULL THEN estimated_input END) AS estimatedInput,
      SUM(CASE WHEN output IS NULL THEN estimated_output END) AS estimatedOutput, SUM(cost) AS cost,
      SUM(CASE WHEN at>=? THEN input END) AS dailyInput, SUM(CASE WHEN at>=? THEN output END) AS dailyOutput
      FROM rocky_provider_calls WHERE at>=? AND status!='fallback' GROUP BY provider`)
      .bind(windows.dayStart,windows.dayStart,windows.dayStart,windows.monthStart),
    db.prepare(`SELECT provider,task,status,COUNT(*) AS calls FROM rocky_provider_calls
      WHERE at>=? AND status IN ('ok','fallback') GROUP BY provider,task,status`).bind(windows.monthStart),
    db.prepare(`SELECT provider,task,model,at,status,http,remaining FROM rocky_provider_calls
      WHERE status!='pending' ORDER BY at DESC LIMIT 36`)
  ]);
  const providers=await Promise.all(Object.entries(providerPolicies).map(async ([id,policy])=>{
    const [state,catalog,last]=await Promise.all([providerState(env,id),providerCache(db,id),
      db.prepare(`SELECT status,task,at,http,model,remaining FROM rocky_provider_calls
        WHERE provider=? AND status NOT IN ('pending','fallback') ORDER BY at DESC LIMIT 1`).bind(id).first()]);
    const used=id==='cloudflare' ? await native : usage.results.find(row=>row.provider===id);
    return {id,label:policy.label,...state,confirmationRequired:!!policy.confirm,maxDay:policy.day,maxMonth:policy.month,
      models:catalog?.models ?? [],catalogAt:catalog?.at ?? null,last,usage:used,tasks:tasks.results.filter(row=>row.provider===id),
      dayRemaining:policy.day ? Math.max(0,state.day-(used?.daily ?? 0)) : null,
      monthRemaining:policy.month ? Math.max(0,state.month-(used?.monthly ?? 0)) : null};
  }));
  const cloudflare=providers.find(provider=>provider.id==='cloudflare');
  cloudflare.models=[{id:operator.model,context:null},{id:operator.fastModel,context:null}];
  const groq=providers.find(provider=>provider.id==='groq');
  if (groq.configured) groq.models=[{id:'llama-3.1-8b-instant',context:131072}];
  return {providers,events:recent.results,dayReset:windows.dayReset,monthReset:windows.monthReset};
}

export async function logFallback(db,provider,task) {
  await db.prepare("INSERT INTO rocky_provider_calls(id,provider,task,at,status) VALUES(?,?,?,?,'fallback')")
    .bind(crypto.randomUUID(),provider,task,Date.now()).run();
}
