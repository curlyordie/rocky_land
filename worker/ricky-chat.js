import { landmarks } from '../src/world-config.js';
import { pressingNeeds } from '../src/status.js';
import { roll } from './life.js';

// Rocky and Ricky talk to each other now and then, all by themselves. Nobody prompts these: they are built from Rocky's
// own state (needs, mood, what he is fascinated by) with templates, so they cost no neurons. Ricky never speaks: he
// answers in noises and actions. Stored so the phone's Ricky Chats page has a history.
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
const pick = (items, slot, salt) => items[Math.floor(roll(slot, salt) * items.length)];

const dogAction = {
  tail: ['*Tail thumps twice against the floor.*', '*Tail sweeps a slow half-circle.*', '*Tail goes, then stops, then goes again.*'],
  head: ['*Tilts his head. One ear flops over.*', '*Head tilt, long and serious.*', '*Ears up, head to one side.*'],
  noise: ['*Boof.*', '*A short, polite woof.*', '*Huff.*', '*A tiny whine, then a sigh.*', '*Yip.*'],
  close: ['*Leans his whole body against Rocky’s leg.*', '*Sits down on Rocky’s foot.*', '*Presses his nose into Rocky’s hand.*', '*Curls up against Rocky’s ankle.*'],
  look: ['*Stares. Does not blink.*', '*Looks at Rocky, then at the horizon, then at Rocky.*', '*Gives him a long, meaningful look.*']
};

const moodTalk = {
  Happy: [['Good day, this. I might even say it out loud.', 'Don’t tell anyone I said that, mind.']],
  Proud: [['I finished something properly today.', 'Small win. I’ll take it.']],
  Motivated: [['I’ve got that itch to make something.', 'Right. Shoes on. Both of us.']],
  Curious: [['I can’t stop turning one thing over.', 'You’d have a good go at it, wouldn’t you?']],
  Sad: [['It’s been a heavy sort of day, pal.', 'Thanks for sitting there. It helps.']],
  Uneasy: [['Something’s nagging at me and I can’t say what.', 'A walk might shake it loose.']],
  Settled: [['Quiet one. No complaints.', 'Right place, right dog.'], ['Nothing needed. That’s rare enough to enjoy.', 'Stay put a bit.']]
};
const needTalk = {
  water: [['Ricky, I’m parched. I could drink the lake.', 'Right. Water next. I mean it this time.']],
  food: [['My stomach’s been narrating for an hour. Food soon.', 'You’d know. You’re the expert on that.']],
  sleep: [['I’m running on fumes. Everything’s a bit fuzzy at the edges.', 'Bed sooner than later. Both of us.']],
  company: [['I’m better with you next to me. Stay close a minute.', 'That helps. Properly.']]
};
const dogNeedTalk = {
  dogfood: [['Your bowl’s about empty, isn’t it. I can see it in your face.', 'Dinner’s coming. Stop looking at me like that.']],
  water: [['You’ve been at the bowl a lot. Let me top that up.', 'Fresh water. Done.']]
};
const dogNeedAct = {
  dogfood: ['*Sits next to the empty bowl and stares at Rocky.*', '*Slow, pitiful whine.*'],
  water: ['*Drinks loudly, ears dripping.*', '*Looks pointedly at the empty water bowl.*']
};
const needAct = {
  water: ['*Glances at his own water bowl, then back at Rocky.*', '*Nudges the water bowl across the floor.*'],
  food: ['*Sniffs towards the kitchen. Looks hopeful.*', '*Ears perk up at the word “food”.*'],
  sleep: ['*Yawns enormously. Curls up.*', '*Rests his chin on Rocky’s shoe, eyes half closed.*'],
  company: ['*Pads over and leans against his leg.*', '*Climbs up and lays his head across Rocky’s knee.*']
};

export function composeChat(resident, slot, location = null) {
  const life = resident.life ?? {};
  const mood = life.mood?.kind ?? 'Settled';
  const needs = pressingNeeds(resident);
  const topic = life.favorite?.title ?? null;
  const place = landmarks[location]?.name ?? null;
  let kind, rockyOne, rockyTwo, rickyOne;
  if (needs.ricky) {
    kind = 'ricky-need';
    [rockyOne, rockyTwo] = pick(dogNeedTalk[needs.ricky.kind], slot, 311);
    rickyOne = pick(dogNeedAct[needs.ricky.kind], slot, 312);
  } else if (needs.rocky) {
    kind = 'need';
    [rockyOne, rockyTwo] = pick(needTalk[needs.rocky.kind], slot, 313);
    rickyOne = pick(needAct[needs.rocky.kind], slot, 314);
  } else if (life.lesson?.summary && slot - (life.lesson.at ?? -Infinity) < 18 && roll(slot, 324) < .55) {
    // Something he just learned: he tells Ricky, whether Ricky likes it or not.
    kind = 'lesson';
    const fact = life.lesson.summary.length > 150 ? life.lesson.summary.slice(0, 149).replace(/\s+\S*$/, '') + '…' : life.lesson.summary;
    rockyOne = pick([`Ricky. ${life.lesson.topic}. ${fact}`, `Learned something about ${life.lesson.topic} today. ${fact}`, `Did you know this? ${fact}`], slot, 325);
    rockyTwo = life.lesson.next ? pick([`Next I want to know: ${life.lesson.next}`, `Still doesn’t tell me ${life.lesson.next.replace(/^\w/, c => c.toLowerCase())}`], slot, 326)
      : pick(['You’re a good listener, you know that?', 'I’ll take the tail as a yes.'], slot, 327);
    rickyOne = pick([...dogAction.head, ...dogAction.look], slot, 328);
  } else if (topic && roll(slot, 315) < .6) {
    kind = 'fascination';
    rockyOne = pick([
      `I keep going back to “${topic}”. Want to hear one more thing about it?`,
      `Ricky, “${topic}”. Weird how a single subject can take over a week.`,
      `I read more about “${topic}” today. I’m not sure I’m done yet.`
    ], slot, 316);
    rockyTwo = pick(['You’re a good listener, you know that?', 'I’ll take the tail as a yes.', 'Fine. I’ll keep the nerdy bits short.'], slot, 317);
    rickyOne = pick([...dogAction.head, ...dogAction.tail], slot, 320);
  } else {
    kind = 'mood';
    [rockyOne, rockyTwo] = pick(moodTalk[mood] ?? moodTalk.Settled, slot, 321);
    rickyOne = pick([...dogAction.close, ...dogAction.tail], slot, 322);
  }
  const rickyTwo = pick([...dogAction.noise, ...dogAction.look, ...dogAction.tail], slot, 323);
  return { kind, topic: kind === 'fascination' ? topic : kind === 'lesson' ? life.lesson.topic : null, mood, place, lines: [
    { who: 'rocky', text: rockyOne }, { who: 'ricky', text: rickyOne },
    { who: 'rocky', text: rockyTwo }, { who: 'ricky', text: rickyTwo }
  ] };
}

// The exchange Rocky has on a dog-talk visit is already written into his life; keep it in the history too.
const fromExchange = (exchange, resident, slot) => ({
  kind: 'walk-and-talk', topic: resident.life?.favorite?.title ?? null, mood: resident.life?.mood?.kind ?? null, place: exchange.where ?? null,
  lines: [{ who: 'rocky', text: exchange.rocky }, { who: 'ricky', text: exchange.ricky }, { who: 'rocky', text: exchange.after }].filter(line => line.text)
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
      statements.push(insert(db, exchange.at, fromExchange(exchange, state, exchange.at)));
    }
    if (statements.length) await db.batch(statements);
  } catch (error) {
    console.warn('Ricky chat back-fill skipped', error?.message);
  }
  return true;
}

// Called after each world tick. Best effort: it can never cost Rocky the visit he just made.
export async function rickyChatStep(db, { slot, resident, action, location }) {
  try {
    if (!resident?.life || action === 'sleep') return false;
    if (!await ensure(db)) return false;
    const exchange = resident.life.exchange;
    let chat = null;
    if (action === 'talkDog' && exchange?.at === slot) chat = fromExchange(exchange, resident, slot);
    else {
      const last = await db.prepare('SELECT MAX(slot) AS slot FROM ricky_chats').first('slot');
      const gap = last == null ? Infinity : slot - last;
      const needs = pressingNeeds(resident);
      const chance = gap < MIN_GAP ? 0 : last == null ? .6 : needs.rocky || needs.ricky ? .55 : .22;
      if (roll(slot, 301) < chance) chat = composeChat(resident, slot, location);
    }
    if (!chat) return false;
    await insert(db, slot, chat).run();
    return true;
  } catch (error) {
    console.warn('Ricky chat skipped', error?.message);
    return false;
  }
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
