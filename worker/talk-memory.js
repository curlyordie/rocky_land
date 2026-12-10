import { WORLD_SLOT_MS } from '../src/life-world.js';

const name='rocky_talk';
const maxAge=30*24*60*60;
const keep=24;
const missing=error=>/no such table: (?:main\.)?rocky_talk_memory/i.test(error?.message ?? '');
const schema=`CREATE TABLE IF NOT EXISTS rocky_talk_memory (
  id INTEGER PRIMARY KEY AUTOINCREMENT, visitor TEXT NOT NULL, slot INTEGER NOT NULL,
  message TEXT NOT NULL, reply TEXT NOT NULL, suggestion TEXT, used_slot INTEGER
)`;
const index='CREATE INDEX IF NOT EXISTS rocky_talk_visitor ON rocky_talk_memory(visitor,id DESC)';

export function talkSession(request) {
  const token=request.headers.get('cookie')?.match(/(?:^|;\s*)rocky_talk=([a-f0-9]{32})(?=;|$)/)?.[1];
  if(token) return {token};
  const fresh=crypto.randomUUID().replaceAll('-','');
  return {token:fresh,cookie:`${name}=${fresh}; Path=/api/chat; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`+
    (new URL(request.url).protocol==='https:' ? '; Secure' : '')};
}

export async function readTalk(db,visitor) {
  try {
    const cutoff=Math.floor((Date.now()-maxAge*1000)/WORLD_SLOT_MS);
    const rows=await db.prepare('SELECT message,reply FROM rocky_talk_memory WHERE visitor=? AND slot>=? ORDER BY id DESC LIMIT ?')
      .bind(visitor,cutoff,keep).all();
    return rows.results ?? [];
  } catch(error) {
    if(!missing(error)) console.warn('Talk memory read skipped',error?.name);
    return [];
  }
}

export async function rememberTalk(db,{visitor,message,reply,suggestion}) {
  const slot=Math.floor(Date.now()/WORLD_SLOT_MS);
  const write=()=>db.batch([
    db.prepare('INSERT INTO rocky_talk_memory(visitor,slot,message,reply,suggestion) VALUES(?,?,?,?,?)')
      .bind(visitor,slot,message,reply,suggestion ?? null),
    db.prepare(`DELETE FROM rocky_talk_memory WHERE visitor=? AND id NOT IN
      (SELECT id FROM rocky_talk_memory WHERE visitor=? ORDER BY id DESC LIMIT ?)`).bind(visitor,visitor,keep),
    db.prepare('DELETE FROM rocky_talk_memory WHERE id IN (SELECT id FROM rocky_talk_memory WHERE slot<? LIMIT 40)')
      .bind(slot-Math.floor(maxAge*1000/WORLD_SLOT_MS))
  ]);
  try {
    try { await write(); }
    catch(error) {
      if(!missing(error)) throw error;
      await db.batch([db.prepare(schema),db.prepare(index)]);
      await write();
    }
    return true;
  } catch(error) {
    console.warn('Talk memory write skipped',error?.name);
    return false;
  }
}

const common=new Set(['what','remember','talked','about','last','time','thing','know','from','told','tell','still']);
const words=text=>new Set((text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter(word=>!common.has(word)));
export function relevantTalk(question, rows) {
  const query=words(question);
  let best=null, score=0;
  for(const row of rows) {
    const overlap=[...words(row.message)].filter(word=>query.has(word)).length;
    if(overlap>score) {
      best=row;
      score=overlap;
    }
  }
  return best;
}

export async function talkTopics(db,slot) {
  try {
    const rows=await db.prepare(`SELECT suggestion AS topic FROM rocky_talk_memory
      WHERE suggestion IS NOT NULL AND used_slot IS NULL AND slot BETWEEN ? AND ?
      AND NOT EXISTS (SELECT 1 FROM rocky_talk_memory AS used WHERE used.suggestion=rocky_talk_memory.suggestion COLLATE NOCASE AND used.used_slot>=?)
      ORDER BY id DESC LIMIT 16`).bind(slot-432,slot,slot-432).all();
    return [...new Map((rows.results ?? []).map(item=>[item.topic.toLowerCase(),item.topic])).values()];
  } catch(error) {
    if(!missing(error)) console.warn('Talk suggestions unavailable',error?.name);
    return [];
  }
}
