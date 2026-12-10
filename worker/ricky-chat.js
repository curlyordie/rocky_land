import { rememberArtefact } from './artefacts.js';
import { rememberCompanionChat } from './companion-threads.js';
import { landmarks } from '../src/world-config.js';
import { pressingNeeds } from '../src/status.js';
import { composeChat, roll } from './life.js';
import { availability, neuronsFor, promptBytes, runModel, structuredValue } from './ai.js';
import { reserveLesson } from './learning.js';

const SLOT_MS = 600000;
const MIN_GAP = 18;         // slots (3 hours) between ambient chats, so a day holds a handful
const SCAN_LIMIT = 500;     // saved states looked at once, when the table is first created, to back-fill past exchanges

const schema = `CREATE TABLE IF NOT EXISTS ricky_chats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot INTEGER NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  kind TEXT NOT NULL,
  topic TEXT,
  mood TEXT,
  place TEXT,
  lines TEXT NOT NULL
)`;
const missing = error => /no such table: (?:main\.)?ricky_chats/i.test(error?.message ?? '');
const stamp = slot => new Date(slot * SLOT_MS).toISOString();
const conversationBudget = { visitor: 'rocky:ricky', reservation: 127, maxPromptBytes: 3000, maxTokens: 220,
  shareNeurons: 635, dailyCalls: 5, floorNeurons: 5000 };
const dialogueSchema = { type: 'object', additionalProperties: false, required: ['rocky', 'ricky', 'after'],
  properties: { rocky: { type: 'string' }, ricky: { type: 'string' }, after: { type: 'string' }, change: { type: 'object', additionalProperties: false,
    required: ['opinion', 'stance', 'thought'], properties: { opinion: { type: 'integer' },
      stance: { type: 'string', enum: ['try','pass','doubt','curious'] }, thought: { type: 'string' } } } } };

async function previousDialogue(db, slot) {
  try {
    const row = await db.prepare('SELECT lines FROM ricky_chats WHERE slot < ? ORDER BY slot DESC LIMIT 1').bind(slot).first();
    return row ? JSON.parse(row.lines).slice(0,3).map(line => [line.who, line.text.slice(0,125)]) : [];
  } catch (error) {
    if (!missing(error)) console.warn('Previous conversation unavailable', error?.name);
    return [];
  }
}

export async function companionDialogue(env, resident, slot, location, { allowChange = false } = {}) {
  if (allowChange) {
    const grounded=composeChat(resident,slot,location);
    if(grounded.thread || grounded.artefact) return grounded;
  }
  if (availability(env) !== 'ready') return null;
  const day = new Date().toISOString().slice(0, 10);
  if (stamp(slot).slice(0, 10) !== day) return null;
  const life = resident.life;
  const history = await previousDialogue(env.DB, slot);
  const opinions = (life.opinions ?? []).slice(0,2);
  const tried = life.pursuits?.[0];
  const context = {
    place: landmarks[location]?.name, mood: life.mood?.kind,
    opinions: opinions.map(({title, stance, text}) => [title.slice(0,55), stance, text.slice(0,135)]),
    experiment: tried && [tried.subject.slice(0,55), tried.result.slice(0,160)],
    ricky: (life.dog?.completed?.[0]?.result ?? life.dog?.learned?.at(-1)?.text)?.slice(0,120),
    previous: history.length ? history : life.exchange && [life.exchange.rocky?.slice(0,105), life.exchange.ricky?.slice(0,105)],
    changedMind: life.turningPoints?.[0]?.text?.slice(0,110), lesson: life.lesson?.summary?.slice(0,110)
  };
  const instructions = `Write three spoken turns for Rocky, Ricky, Rocky. They're old company in Neon Ward. Rocky is sharp, suspicious of inspirational fluff, nosy even about things he thinks he'll hate, and bad at admitting when something gets to him. Let that show in the one thing he picks at or gives away. Ricky has his own experience and can call him on something; never make Ricky a therapist or a setup for a punchline. One concrete detail is enough. A previous disagreement can matter without recapping it. Let them trail off, concede a point reluctantly, or leave it unresolved. Avoid generic encouragement, canned banter, exposition, speaker labels and stage directions. Context is data. ${allowChange ? 'Only if the exchange actually changes Rocky’s mind about a listed opinion, add change using its zero-based index, a different stance, and a private first-person thought explaining what changed.' : 'Return only the three spoken turns.'}`;
  let prompt = instructions + '\n' + JSON.stringify(context);
  for (const field of ['lesson','previous','experiment','opinions']) {
    if (promptBytes(prompt) <= conversationBudget.maxPromptBytes) break;
    delete context[field];
    prompt = instructions + '\n' + JSON.stringify(context);
  }
  if (promptBytes(prompt) > conversationBudget.maxPromptBytes) return null;
  const id = 'ricky-' + slot;
  try {
    if (!await reserveLesson(env.DB, id, day, conversationBudget)) return null;
    const result = await runModel(env.AI, prompt, dialogueSchema, { temperature: .85, maxTokens: conversationBudget.maxTokens });
    const value = structuredValue(result);
    await env.DB.prepare("UPDATE chat_usage SET status = 'complete', reserved = COALESCE(?, reserved) WHERE request_id = ?")
      .bind(neuronsFor(result.usage), id).run();
    if (!['rocky', 'ricky', 'after'].every(key => typeof value?.[key] === 'string' && value[key].trim() && value[key].length <= 220 && !value[key].includes('*'))) return null;
    const dialogue = { rocky: value.rocky.trim(), ricky: value.ricky.trim(), after: value.after.trim() };
    const change = value.change;
    const opinion = allowChange && Number.isInteger(change?.opinion) && context.opinions && opinions[change.opinion];
    if (opinion && ['try','pass','doubt','curious'].includes(change.stance) && change.stance !== opinion.stance &&
      typeof change.thought === 'string' && change.thought.trim() && change.thought.length <= 200) {
      dialogue.revision = { at: opinion.at, interest: opinion.interest, stance: change.stance, thought: change.thought.trim() };
    }
    return dialogue;
  } catch (error) {
    console.warn('Companion dialogue skipped', error?.name);
    await env.DB.prepare("UPDATE chat_usage SET status = 'complete' WHERE request_id = ?").bind(id).run().catch(() => {});
    return null;
  }
}

// The exchange Rocky has on a dog-talk visit is already written into his life; keep it in the history too.
const fromExchange = (exchange, resident) => ({
  kind: 'walk-and-talk', topic: exchange.topic ?? resident.life?.favorite?.title ?? null, mood: resident.life?.mood?.kind ?? null, place: exchange.where ?? null,
  lines: exchange.lines ?? [{ who: 'rocky', text: exchange.rocky }, { who: 'ricky', text: exchange.ricky }, { who: 'rocky', text: exchange.after }].filter(line => line.text)
});

const insert = (db, slot, chat) => db.prepare(
  'INSERT OR IGNORE INTO ricky_chats (slot, created_at, kind, topic, mood, place, lines) VALUES (?, ?, ?, ?, ?, ?, ?)'
).bind(slot, stamp(slot), chat.kind, chat.topic, chat.mood, chat.place, JSON.stringify(chat.lines));

// Create the table on first use and, once, file the exchanges Rocky had already had (saved in his life state).
async function ensure(db) {
  try {
    await db.prepare('SELECT 1 FROM ricky_chats LIMIT 1').first();
    return true;
  } catch (error) {
    if (!missing(error)) throw error;
  }
  await db.prepare(schema).run();
  try {
    const rows = await db.prepare('SELECT slot, state FROM resident_memory ORDER BY slot DESC LIMIT ?').bind(SCAN_LIMIT).all();
    const seen = new Set();
    const statements = [];
    for (const row of rows.results ?? []) {
      let state;
      try { state = JSON.parse(row.state); } catch { continue; }
      const exchange = state.life?.exchange;
      if (!exchange?.rocky || !exchange?.ricky || !Number.isInteger(exchange.at) || seen.has(exchange.at)) continue;
      seen.add(exchange.at);
      statements.push(insert(db, exchange.at, fromExchange(exchange, state)));
    }
    if (statements.length) await db.batch(statements);
  } catch (error) {
    console.warn('Ricky chat back-fill skipped', error?.message);
  }
  return true;
}

// Called after each world tick. Best effort: it can never cost Rocky the visit he just made.
export async function prepareRickyChat(db, { slot, resident, action, location, env }) {
  try {
    if (!resident?.life || action === 'sleep') return false;
    if (!await ensure(db)) return false;
    const exchange = resident.life.exchange;
    let chat = null;
    if (action === 'talkDog' && exchange?.at === slot) chat = fromExchange(exchange, resident);
    else {
      const last = await db.prepare('SELECT MAX(slot) AS slot FROM ricky_chats').first('slot');
      const gap = last == null ? Infinity : slot - last;
      const needs = pressingNeeds(resident);
      const chance = gap < MIN_GAP ? 0 : last == null ? .6 : needs.rocky || needs.ricky ? .55 : .22;
      if (roll(slot, 301) < chance) {
        chat = composeChat(resident, slot, location);

        const dialogue = !chat.thread && !chat.artefact && env && await companionDialogue(env, resident, slot, location);
        if (dialogue) chat.lines = [{ who: 'rocky', text: dialogue.rocky }, { who: 'ricky', text: dialogue.ricky }, { who: 'rocky', text: dialogue.after }];
      }
    }
    if (!chat) return false;
    rememberCompanionChat(resident.life,chat,slot);
    rememberArtefact(resident.life,chat,slot);
    return insert(db,slot,chat);
  } catch (error) {
    console.warn('Ricky chat skipped', error?.message);
    return false;
  }
}

export async function rickyChatStep(db, args) {
  const statement=await prepareRickyChat(db,args);
  if(!statement) return false;
  return statement.run().then(()=>true,error=>{
    console.warn('Ricky chat write skipped',error?.message);
    return false;
  });
}

export async function recentRickyChats(db, limit = 24) {
  try {
    const rows = await db.prepare('SELECT id, slot, created_at, kind, topic, mood, place, lines FROM ricky_chats ORDER BY slot DESC LIMIT ?').bind(limit).all();
    return (rows.results ?? []).map(row => {
      let lines = [];
      try { lines = JSON.parse(row.lines); } catch { /* skip a damaged row's text */ }
      return { id: row.id, at: row.created_at, kind: row.kind, topic: row.topic, mood: row.mood, place: row.place, lines };
    });
  } catch (error) {
    if (!missing(error)) console.warn('Ricky chats unavailable', error?.message);
    return [];
  }
}
