import { readLimited } from './limits.js';

const legacyRepository='curlyordie/rocky-workshop';
const validOwner=value=>typeof value==='string' && /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i.test(value);
const validRepo=value=>typeof value==='string' && /^[a-z0-9_.-]{1,100}$/i.test(value) && value!=='.' && value!=='..' && !/\.git$/i.test(value);
const validSha=sha=>typeof sha==='string' && /^[a-f0-9]{40}$/.test(sha);
const validBranch=value=>typeof value==='string' && /^[a-z0-9][a-z0-9._/-]{0,127}$/i.test(value) && value!=='HEAD' &&
  !value.includes('..') && !value.endsWith('.') && value.split('/').every(part=>part && !part.startsWith('.') && !part.endsWith('.lock'));

export function githubTarget(env) {
  const {ROCKY_GITHUB_OWNER:owner,ROCKY_GITHUB_REPO:configuredRepo,ROCKY_GITHUB_BRANCH:branch}=env;
  if (!validOwner(owner) || !validBranch(branch) || typeof configuredRepo!=='string') return null;
  const parts=configuredRepo.split('/');
  const repo=parts.at(-1);
  if (!validRepo(repo) || parts.length>2 || (parts.length===2 && parts[0].toLowerCase()!==owner.toLowerCase())) return null;
  const repository=owner+'/'+repo;
  if (repository.toLowerCase()==='curlyordie/rocky_land') return null;
  return {repository,branch};
}

export const githubConfigured=env=>!!githubTarget(env) && !!env.ROCKY_GITHUB_TOKEN;

const tokenValue=env=>typeof env.ROCKY_GITHUB_TOKEN==='string' ? env.ROCKY_GITHUB_TOKEN.trim() : '';
const validToken=token=>/^[A-Za-z0-9._~+/-]+=*$/.test(token);
const transportMessages={
  timeout:'GitHub did not respond within the request timeout.',
  network:'GitHub could not be reached from the Worker.',
  redirect:'GitHub redirected the workspace request.',
  response:'GitHub returned a response the Worker could not read.'
};

class GithubRequestError extends Error {
  constructor(reason,http) {
    super(transportMessages[reason]);
    this.reason=reason;
    this.http=http;
  }
}

async function githubRequest(env,request,target,path,options={}) {
  const token=tokenValue(env);
  if (!validToken(token)) throw new Error('GitHub workspace secret is missing or has an invalid format.');
  const signal=AbortSignal.timeout(8000);
  let response;
  try {
    response=await request('https://api.github.com/repos/'+target.repository+path,{
      ...options,redirect:'manual',signal,
      headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json',
        'User-Agent':'Rocky-Land','X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'}
    });
  } catch (error) {
    throw new GithubRequestError(signal.aborted || error?.name==='TimeoutError' ? 'timeout' : 'network');
  }
  if (!response.ok) {
    // Cancellation can itself fail when an upstream connection closes. The HTTP status still matters.
    await response.body?.cancel().catch(()=>{});
    const http=response.status;
    if (http>=300 && http<400) throw new GithubRequestError('redirect',http);
    const rateLimited=http===429 || (http===403 && (response.headers.get('X-RateLimit-Remaining')==='0' ||
      response.headers.has('Retry-After')));
    return {status:http,rateLimited};
  }
  try {
    return {status:response.status,json:JSON.parse(await readLimited(response.body,110_000))};
  } catch {
    throw new GithubRequestError(signal.aborted ? 'timeout' : 'response',response.status);
  }
}

const branchPath=branch=>'/git/ref/heads/'+branch.split('/').map(encodeURIComponent).join('/');

async function ensureBranch(env,request,target) {
  const path=branchPath(target.branch);
  const branch=await githubRequest(env,request,target,path);
  if (branch.status===200) return;
  if (branch.status!==404) throw new Error('GitHub could not read the publishing branch (HTTP '+branch.status+').');
  const repository=await githubRequest(env,request,target,'');
  const fallback=repository.json?.default_branch;
  if (repository.status!==200) throw new Error('GitHub could not read the workspace repository (HTTP '+repository.status+').');
  if (!validBranch(fallback) || fallback===target.branch) throw new Error('GitHub workspace needs an initialized default branch.');
  const base=await githubRequest(env,request,target,branchPath(fallback));
  const sha=base.json?.object?.sha;
  if (!validSha(sha)) throw new Error('GitHub could not read the default branch (HTTP '+base.status+').');
  const created=await githubRequest(env,request,target,'/git/refs',{
    method:'POST',body:JSON.stringify({ref:'refs/heads/'+target.branch,sha})
  });
  if (created.status===201) return;
  if (created.status===422 && (await githubRequest(env,request,target,path)).status===200) return;
  throw new Error('GitHub could not create the publishing branch (HTTP '+created.status+').');
}

export async function checkGithubWorkspace(env,request=fetch) {
  const target=githubTarget(env);
  if (!target) return {status:'invalid-target'};
  const token=tokenValue(env);
  if (!token) return {status:'missing-secret',...target};
  if (!validToken(token)) return {status:'invalid-secret-format',...target};
  const failure=(result,stage)=>({
    status:'unavailable',...target,stage,http:result.status,
    reason:result.rateLimited ? 'rate-limit' : ({401:'authentication',403:'permission',404:'repository-not-found'}[result.status] ?? 'http')
  });
  let stage='branch';
  try {
    const ref=await githubRequest(env,request,target,branchPath(target.branch));
    if (ref.status===200) {
      if (ref.json?.ref!=='refs/heads/'+target.branch || !validSha(ref.json?.object?.sha)) {
        throw new GithubRequestError('response',200);
      }
      return {status:'readable',...target};
    }
    if (ref.status!==404) return failure(ref,stage);
    stage='repository';
    // GitHub can return 404 for both missing branches and inaccessible repositories.
    const repository=await githubRequest(env,request,target,'');
    if (repository.status!==200) return failure(repository,stage);
    if (repository.json?.full_name?.toLowerCase()!==target.repository.toLowerCase()) {
      throw new GithubRequestError('response',200);
    }
    return {status:'branch-missing',...target};
  } catch (error) {
    return {status:'unavailable',...target,stage,
      reason:error instanceof GithubRequestError ? error.reason : 'response',
      ...(error instanceof GithubRequestError && error.http ? {http:error.http} : {})};
  }
}

const encode=text=>btoa(Array.from(new TextEncoder().encode(text),byte=>String.fromCharCode(byte)).join(''));
const matches=(file,content)=>typeof file.json?.content==='string' && file.json.content.replace(/\s/g,'')===content;

export async function commitArtifact(env,request,{path,title,note,project,text}) {
  const target=githubTarget(env);
  if (!target || !env.ROCKY_GITHUB_TOKEN) throw new Error('GitHub is awaiting valid workspace settings.');
  if (!/^(?:projects\/\d{1,12}\.html|ward\/\d{1,12}\/\d{1,12}\.json)$/.test(path)) {
    throw new Error('GitHub path is outside the workspace.');
  }
  await ensureBranch(env,request,target);
  const file='/contents/'+path;
  const content=encode(text);
  const get=ref=>githubRequest(env,request,target,file+'?'+new URLSearchParams({ref}));
  const head=await get(target.branch);
  let sha;
  if (head.status===404) {
    const message='Release '+title.replace(/\s+/g,' ').slice(0,90)+'\n\n'+note.slice(0,350)+'\n\nRocky Land project '+project;
    const written=await githubRequest(env,request,target,file,{method:'PUT',body:JSON.stringify({branch:target.branch,message,content})});
    if (written.status!==201) throw new Error('GitHub rejected the write (HTTP '+written.status+').');
    sha=written.json.commit?.sha;
  } else if (head.status===200 && matches(head,content)) {
    // Recover a receipt if the previous attempt wrote the file and stopped before saving the result.
    const log=await githubRequest(env,request,target,'/commits?'+new URLSearchParams({sha:target.branch,path,per_page:'1'}));
    sha=log.json?.[0]?.sha;
  } else {
    throw new Error('GitHub file unavailable or different (HTTP '+head.status+').');
  }
  if (!validSha(sha)) throw new Error('GitHub did not provide a valid commit.');
  const checked=await get(sha);
  if (checked.status!==200 || !matches(checked,content)) throw new Error('The committed file could not be verified.');
  return {...target,sha,text:new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(checked.json.content),char=>char.charCodeAt(0)))};
}

export async function saveGithubReceipt(db,kind,slot,{repository,branch,sha}) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS rocky_github_receipts (
      kind TEXT NOT NULL, slot INTEGER NOT NULL, sha TEXT NOT NULL, repository TEXT NOT NULL, branch TEXT NOT NULL,
      PRIMARY KEY (kind,slot,sha)
    )`),
    db.prepare('INSERT OR REPLACE INTO rocky_github_receipts VALUES (?,?,?,?,?)').bind(kind,slot,sha,repository,branch)
  ]);
}

export async function githubCommitLinks(db,kind,rows) {
  const slots=rows.filter(row=>validSha(row.commit_sha)).map(row=>row.slot);
  if (!slots.length) return new Map();
  let receipts=[];
  try {
    const query=db.prepare('SELECT slot,sha,repository FROM rocky_github_receipts WHERE kind=? AND slot IN ('+slots.map(()=>'?').join(',')+')');
    receipts=(await query.bind(kind,...slots).all()).results;
  } catch (error) {
    if (!/no such table: (?:main\.)?rocky_github_receipts/.test(error?.message ?? '')) throw error;
  }
  const repositories=new Map(receipts.map(row=>[row.slot+':'+row.sha,row.repository]));
  return new Map(rows.filter(row=>validSha(row.commit_sha)).map(row=>{
    const repository=repositories.get(row.slot+':'+row.commit_sha) ?? legacyRepository;
    return [row.slot,'https://github.com/'+repository+'/commit/'+row.commit_sha];
  }));
}
