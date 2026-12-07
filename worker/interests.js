// Rocky's interests and hobbies, grown from what he reads and what visitors ask him about.
//
// Every saved source can leave "tags" (rocky_tags): one interest tag (a subject area) and up to two hobby tags (found by
// keywords in the title and text). A tag's weight is 1 when he read it himself and 2 when a visitor's question led him
// there. Scores are the sum of weights with exponential decay, so old curiosity fades and new curiosity can overtake it.
// Hobbies form when a pastime has enough weight from enough different sources, and are then stored for good (rocky_hobbies).
import { pools } from './topics.js';
import { residentMemory } from './resident.js';
import { areasFor, publicGuidance } from './guidance.js';
import { publicDives } from './deepdive-store.js';

const DAY_MS = 86400000;
export const interestHalfLifeDays = 10;
export const hobbyHalfLifeDays = 21;
export const maxLookbackDays = 120;
export const hobbyFormScore = 4;      // decayed weight needed to form a hobby
export const hobbyFormSources = 3;    // different sources needed
export const hobbyLapseScore = 1.2;   // below this a hobby is "lapsed" (kept, but not talked about as current)
export const maxActiveHobbies = 5;

export const interestLabels = {
  science: 'science', cooking: 'food and cooking', coffee: 'coffee, tea and drinks', music: 'music', networks: 'networks and comms',
  history: 'history', nature: 'the natural world', places: 'far-off places', sport: 'sport', tech: 'how gadgets work', oddities: 'strange facts',
  art: 'art and making things', people: 'remarkable people', language: 'words and languages', popculture: 'films, games and pop culture', news: 'what is happening in the world'
};

// Pastimes. A source counts for a hobby when its title or text hits at least two of the keywords (title hits count double).
export const hobbies = {
  stargazing: { label: 'stargazing', activity: 'lying on the roof looking for planets and stars', interest: 'science',
    words: /\b(stars?|galax\w+|planets?|telescopes?|astronom\w+|nebula\w*|comets?|supernova\w*|pulsars?|black holes?|cosmic|solar system|moon|orbit\w*|constellations?|asteroids?|universe)\b/gi,
    draws: ['a ringed planet over the skyline', 'a comet above the rooftops', 'a constellation joined up with neon'] },
  birdwatching: { label: 'birdwatching', activity: 'watching birds from the café window with a notebook', interest: 'nature',
    words: /\b(birds?|owls?|penguins?|eagles?|parrots?|falcons?|sparrows?|crows?|ravens?|migrat\w+|ornitholog\w+|feathers?|nests?|wings?|flock\w*)\b/gi,
    draws: ['a pigeon with attitude', 'an owl on a lamppost', 'a flock crossing the neon sign'] },
  cooking: { label: 'cooking', activity: 'trying out recipes and tasting everything twice', interest: 'cooking',
    words: /\b(cook\w*|recipes?|dish\w*|cuisine|ferment\w*|bak\w+|sauces?|spices?|noodles?|soups?|chefs?|kitchen|dough|cheese|umami|flavou?r\w*|ingredients?|pickl\w+)\b/gi,
    draws: ['a steaming bowl of noodles', 'a jar of pickles with a face', 'the perfect loaf'] },
  brewing: { label: 'brewing and tasting', activity: 'comparing coffees and teas like a very small expert', interest: 'coffee',
    words: /\b(coffee|espresso|brew\w*|roast\w*|tea|whisk\w+|wine|beer|cocktails?|distill\w*|caffeine|drinks?)\b/gi,
    draws: ['a cup of coffee with a tiny storm in it', 'a row of mismatched mugs', 'steam curling into a question mark'] },
  music: { label: 'making and listening to music', activity: 'working out what makes a groove land, and writing short tunes about whatever he has been reading', interest: 'music',
    words: /\b(music\w*|songs?|melod\w+|rhythms?|jazz|blues|instruments?|guitars?|drums?|orchestra\w*|synthesi\w+|bands?|chords?|concerts?|vinyl|singers?)\b/gi,
    draws: ['a sound wave shaped like a skyline', 'a drum kit in the rain', 'a band under one streetlight'] },
  history: { label: 'poking around history', activity: 'collecting odd details from the past', interest: 'history',
    words: /\b(ancient|empires?|centur\w+|medieval|dynast\w+|archaeolog\w+|ruins?|kingdoms?|historic\w*|civili[sz]ations?|monarch\w*|battles?|manuscripts?)\b/gi,
    draws: ['a ruined gateway at dusk', 'a map nobody finished', 'an old coin with a robot on it'] },
  hiking: { label: 'hiking and exploring', activity: 'planning imaginary hikes up the nearest hills', interest: 'places',
    words: /\b(mountains?|hik\w+|trails?|glaciers?|volcano\w*|islands?|deserts?|forests?|national park|summit|caves?|valleys?|canyon\w*|coast\w*)\b/gi,
    draws: ['a path winding up a mountain', 'a tiny tent under huge stars', 'a lighthouse on a cliff'] },
  tinkering: { label: 'tinkering with electronics', activity: 'taking things apart to see what is inside', interest: 'tech',
    words: /\b(circuits?|transistors?|batter\w+|robot\w*|electronic\w*|lasers?|chips?|semiconductor\w*|arduino|sensors?|computers?|processors?|voltage|wires?)\b/gi,
    draws: ['a circuit board city', 'a robot arm holding a flower', 'a battery with a smile'] },
  oceanwatching: { label: 'watching the ocean', activity: 'reading up on whatever lives underwater', interest: 'nature',
    words: /\b(oceans?|seas?|reefs?|fish\w*|whales?|octopus\w*|squid|corals?|marine|sharks?|tides?|jellyfish|kelp|dolphins?)\b/gi,
    draws: ['an octopus holding six umbrellas', 'a whale over the rooftops', 'a reef lit like a city'] },
  gardening: { label: 'gardening', activity: 'fussing over plants and reading about soil', interest: 'nature',
    words: /\b(plants?|flowers?|trees?|garden\w*|botan\w+|seeds?|fung\w+|moss|mushrooms?|roots?|leaves|pollinat\w+|soil)\b/gi,
    draws: ['a window box in full bloom', 'a mushroom ring at night', 'a tree growing through a pavement'] },
  watchingsport: { label: 'watching sport', activity: 'following games and arguing about the rules', interest: 'sport',
    words: /\b(match\w*|tournaments?|leagues?|championships?|olympic\w*|athlet\w+|players?|stadiums?|sports?|referees?|teams?|trophy|medals?)\b/gi,
    draws: ['a stadium at night', 'a trophy that is too big', 'a ball frozen mid-air'] },
  puzzles: { label: 'puzzles and paradoxes', activity: 'chewing on logic puzzles and paradoxes', interest: 'oddities',
    words: /\b(chess|puzzles?|paradox\w*|probabilit\w+|logic\w*|mathemat\w+|theorems?|riddles?|games?|illusions?|cipher\w*|algorithms?)\b/gi,
    draws: ['an impossible staircase', 'a chessboard with a doubt', 'a maze with one door'] },
  armchairtravel: { label: 'armchair travel', activity: 'wandering cities on a map and imagining the food', interest: 'places',
    words: /\b(cit(?:y|ies)|capital|travel\w*|harbou?rs?|markets?|streets?|countr(?:y|ies)|bridges?|towns?|passports?|districts?)\b/gi,
    draws: ['a rooftop view of an old city', 'a market at closing time', 'a passport stamped with nonsense'] },
  sketching: { label: 'sketching', activity: 'filling a notebook with doodles of whatever he read about that day', interest: 'art',
    words: /\b(art\w*|paint\w*|sculpt\w+|drawing|sketch\w*|illustrat\w+|museum|galler\w+|pottery|calligraphy|mural\w*|origami|cartoon\w*|comic\w*|ink)\b/gi,
    draws: ['a doodle of the café cat', 'a skyline in six lines', 'a portrait of the person he just read about'] },
  wordplay: { label: 'wordplay and languages', activity: 'collecting odd words, accents and alphabets', interest: 'language',
    words: /\b(language\w*|words?|alphabet\w*|dialect\w*|linguist\w*|etymolog\w+|pun|palindrome\w*|translat\w+|accent\w*|slang|vocabular\w+|grammar)\b/gi,
    draws: ['a word turning into a picture', 'an alphabet from nowhere', 'a speech bubble in three languages'] },
  gaming: { label: 'games and films', activity: 'arguing about games, films and who really did it first', interest: 'popculture',
    words: /\b(films?|movies?|video games?|gam(?:e|es|ing)|franchise|television|series|fans?|characters?|animat\w+|directors?|consoles?|cartoons?|anime)\b/gi,
    draws: ['a pixel hero on the rooftop', 'a film poster for a film that doesn\'t exist', 'a console glowing in the dark'] },
  lightspotting: { label: 'light-spotting', activity: 'photographing the way neon sits on wet pavement', interest: 'science',
    words: /\b(light|photograph\w*|cameras?|aurora|lens\w*|optic\w*|colou?rs?|rainbows?|lasers?|shadows?|reflect\w+|prisms?)\b/gi,
    draws: ['neon on wet pavement', 'a rainbow over the café', 'a shadow with its own plans'] }
};

const interestWords = {
  science: /\b(physics|chemistry|biolog\w+|scientists?|atoms?|molecul\w+|energy|species|experiment\w*|quantum|theory)\b/gi,
  cooking: /\b(food|dish|cuisine|cook\w*|recipe|meal|ingredient\w*)\b/gi,
  coffee: /\b(coffee|tea|beer|wine|drink\w*|beverage|whisk\w+|liquor|cocktail)\b/gi,
  music: /\b(music\w*|song|album|band|singer|composer|instrument|melody|genre)\b/gi,
  networks: /\b(network\w*|internet|protocol|radio|telecommunication\w*|signal|wireless|data)\b/gi,
  history: /\b(history|historic\w*|ancient|empire|century|war|dynasty|medieval)\b/gi,
  nature: /\b(animal\w*|plant\w*|species|forest|ocean|wildlife|ecosystem|mammal|bird|insect)\b/gi,
  places: /\b(city|capital|island|country|region|mountain|river|village|tourist\w*|located)\b/gi,
  sport: /\b(sport\w*|match|league|championship|olympic\w*|athlete|team|tournament)\b/gi,
  tech: /\b(technolog\w+|device|software|engineer\w*|computer|machine|invent\w+|electronic\w*)\b/gi,
  oddities: /\b(phenomenon|paradox|mystery|strange|curious|unexplained|effect|hypothesis)\b/gi,
  art: /\b(art\w*|paint\w*|sculpt\w+|drawing|illustrat\w+|design\w*|museum|gallery|craft|movement|exhibition)\b/gi,
  people: /\b(born|died|biograph\w+|inventor|writer|author|explorer|pioneer|actress|actor|singer|politician|scientist)\b/gi,
  language: /\b(language\w*|words?|alphabet|dialect|linguist\w*|grammar|writing system|translat\w+|spoken)\b/gi,
  popculture: /\b(film|movie|series|television|video game|franchise|character|fans?|released|novel|streaming|superhero)\b/gi,
  news: /\b(election|announced|government|minister|protests?|summit|crisis|policy|war in|president|parliament|court)\b/gi
};

const count = (text, pattern) => new Set((text.match(pattern) ?? []).map(word => word.toLowerCase())).size;

// Which interest and hobby tags a piece of knowledge earns. interest is known for research, guessed for visitor lookups.
export function tagsFor({ title = '', observation = '', interest = null }) {
  const found = [];
  let area = interest && interestLabels[interest] ? interest : null;
  if (!area) {
    const best = Object.entries(interestWords).map(([name, pattern]) => [name, count(title + ' ' + observation, pattern)])
      .sort((a, b) => b[1] - a[1])[0];
    if (best?.[1] >= 2) area = best[0];
  }
  if (area) found.push({ tag: area, kind: 'interest' });
  const matches = Object.entries(hobbies).map(([id, def]) => [id, count(observation, def.words) + 2 * count(title, def.words)])
    .filter(([, hits]) => hits >= 2).sort((a, b) => b[1] - a[1]).slice(0, 2);
  for (const [id] of matches) found.push({ tag: id, kind: 'hobby' });
  return found;
}

// The subject area best matching a piece of text, or null. Used for anything he reads outside his curated areas.
export function classifyArea({ title = '', observation = '' }) {
  const best = Object.entries(interestWords).map(([name, pattern]) => [name, count(title + ' ' + observation, pattern)])
    .sort((a, b) => b[1] - a[1])[0];
  return best?.[1] >= 2 ? best[0] : null;
}

// Plain words from a hobby's keyword list, for searching Wikipedia on that theme.
export function seekWords(id) {
  const def = hobbies[id];
  if (!def) return [];
  return def.words.source.replace(/^\\b\(|\)\\b$/g, '').split('|').filter(token => !token.includes('\\'))
    .map(token => token.replace(/[^a-z ]/gi, '').trim()).filter(token => token.length >= 4);
}

const schema = [
  `CREATE TABLE IF NOT EXISTS rocky_tags (
    url TEXT NOT NULL, tag TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('interest','hobby')),
    origin TEXT NOT NULL CHECK (origin IN ('research','chat')), weight REAL NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (url, tag, origin))`,
  'CREATE INDEX IF NOT EXISTS rocky_tags_time ON rocky_tags(created_at)',
  `CREATE TABLE IF NOT EXISTS rocky_hobbies (
    id TEXT PRIMARY KEY, label TEXT NOT NULL, activity TEXT NOT NULL,
    formed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, last_active_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, peak REAL NOT NULL DEFAULT 0)`,
  // What he decided to read, and why, one row per article.
  `CREATE TABLE IF NOT EXISTS rocky_research_log (
    slot INTEGER NOT NULL, step INTEGER NOT NULL, mode TEXT NOT NULL, reason TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL,
    interest TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (slot, step))`
];

export const logStatements = (db, slot, findings, fallbackInterest) => findings.map((item, step) => item.fixture ? null :
  db.prepare('INSERT OR IGNORE INTO rocky_research_log (slot, step, mode, reason, title, url, interest) VALUES (?,?,?,?,?,?,?)')
    .bind(slot, step, item.mode ?? 'curated', String(item.why ?? 'Curiosity pick').slice(0, 200), String(item.title ?? item.source).slice(0, 120), item.url,
      (step === 0 ? fallbackInterest : null) ?? classifyArea(item))).filter(Boolean);

export async function ensureInterests(db) {
  try {
    await db.batch(schema.map(sql => db.prepare(sql)));
    return true;
  } catch (error) {
    console.warn('Interest tables unavailable', error?.message);
    return false;
  }
}

const utc = value => Date.parse(String(value).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? '' : 'Z'));
const decay = (weight, ageDays, halfLife) => weight * Math.pow(0.5, Math.max(0, ageDays) / halfLife);

// Weighted, decayed scores for every tag, from the last maxLookbackDays.
export async function scores(db, now = Date.now()) {
  try {
    const rows = await db.prepare(
      "SELECT url, tag, kind, origin, weight, created_at FROM rocky_tags WHERE created_at >= datetime(?, 'unixepoch') ORDER BY created_at"
    ).bind(Math.floor((now - maxLookbackDays * DAY_MS) / 1000)).all();
    const interests = new Map(), pastimes = new Map();
    for (const row of rows.results ?? []) {
      const age = (now - utc(row.created_at)) / DAY_MS;
      const table = row.kind === 'interest' ? interests : pastimes;
      const half = row.kind === 'interest' ? interestHalfLifeDays : hobbyHalfLifeDays;
      const entry = table.get(row.tag) ?? { score: 0, recent: 0, sources: new Set(), last: 0, visitors: 0, studies24h: 0, studies7d: 0 };
      const value = decay(row.weight, age, half);
      entry.score += value;
      // A visitor told him to steer clear of this: it lowers the score but is not a source, a read or a visit.
      if (row.weight < 0) { table.set(row.tag, entry); continue; }
      if (age <= 1) entry.recent += value;
      if (row.origin === 'research') { if (age <= 1) entry.studies24h++; if (age <= 7) entry.studies7d++; }
      entry.sources.add(row.url);
      if (row.origin === 'chat') entry.visitors++;
      entry.last = Math.max(entry.last, utc(row.created_at));
      table.set(row.tag, entry);
    }
    for (const table of [interests, pastimes]) for (const [tag, entry] of table) {
      if (!entry.sources.size) table.delete(tag); else entry.score = Math.max(0, entry.score);
    }
    return { interests, pastimes };
  } catch {
    return { interests: new Map(), pastimes: new Map() };
  }
}

// Called with the items that were newly written to knowledge. Adds tags and forms hobbies. Never throws.
export async function noteLearning(db, items, origin, now = Date.now()) {
  try {
    if (!items.length || !await ensureInterests(db)) return { tags: 0, formed: [] };
    const weight = origin === 'chat' ? 2 : 1;
    const statements = items.filter(item => item?.url).flatMap(item =>
      tagsFor(item).map(({ tag, kind }) => db.prepare(
        'INSERT OR IGNORE INTO rocky_tags (url, tag, kind, origin, weight) VALUES (?,?,?,?,?)').bind(item.url, tag, kind, origin, weight)));
    if (!statements.length) return { tags: 0, formed: [] };
    const written = await db.batch(statements);
    const tags = written.reduce((n, result) => n + (result.meta?.changes ?? 0), 0);
    return { tags, formed: tags ? await formHobbies(db, now) : [] };
  } catch (error) {
    console.warn('Could not record interests', error?.message);
    return { tags: 0, formed: [] };
  }
}

export async function formHobbies(db, now = Date.now()) {
  const { pastimes } = await scores(db, now);
  const have = new Set(((await db.prepare('SELECT id FROM rocky_hobbies').all()).results ?? []).map(row => row.id));
  const formed = [];
  const updates = [];
  for (const [id, entry] of pastimes) {
    const def = hobbies[id];
    if (!def) continue;
    if (have.has(id)) {
      updates.push(db.prepare('UPDATE rocky_hobbies SET peak = MAX(peak, ?), last_active_at = CASE WHEN ? > 0 THEN CURRENT_TIMESTAMP ELSE last_active_at END WHERE id = ?')
        .bind(entry.score, entry.recent, id));
    } else if (entry.score >= hobbyFormScore - 0.05 && entry.sources.size >= hobbyFormSources) {
      updates.push(db.prepare('INSERT OR IGNORE INTO rocky_hobbies (id, label, activity, peak) VALUES (?,?,?,?)').bind(id, def.label, def.activity, entry.score));
      formed.push(id);
    }
  }
  if (updates.length) await db.batch(updates);
  return formed;
}

const round = value => Math.round(value * 100) / 100;
const iso = ms => ms ? new Date(ms).toISOString() : null;

// The public shape of /api/rocky/interests.
export async function interestProfile(db, now = Date.now()) {
  const { interests, pastimes } = await scores(db, now);
  const total = [...interests.values()].reduce((sum, entry) => sum + entry.score, 0);
  const examples = new Map();
  let recent = [], stats = { knowledge: 0, research: 0, chat: 0, recalled: 0 };
  let formedRows = [], logRows = [];
  try {
    const rows = await db.batch([
      db.prepare('SELECT title, url, interest, origin, learned_at, recalled FROM knowledge ORDER BY learned_at DESC LIMIT 200'),
      db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(origin='research'),0) AS research, COALESCE(SUM(origin='chat'),0) AS chat, COALESCE(SUM(recalled),0) AS recalled FROM knowledge"),
      db.prepare('SELECT id, label, activity, formed_at, last_active_at, peak FROM rocky_hobbies ORDER BY formed_at'),
      db.prepare('SELECT slot, step, mode, reason, title, url, interest, created_at FROM rocky_research_log ORDER BY slot DESC, step DESC LIMIT 30')
    ]);
    recent = rows[0].results ?? [];
    const row = rows[1].results?.[0];
    if (row) stats = { knowledge: row.n, research: row.research, chat: row.chat, recalled: row.recalled };
    formedRows = rows[2].results ?? [];
    logRows = rows[3].results ?? [];
    for (const item of recent) if (item.interest && !examples.has(item.interest)) examples.set(item.interest, { title: item.title, url: item.url });
  } catch { /* tables are created on first learning */ }
  const interestList = [...interests.entries()].filter(([name]) => interestLabels[name]).sort((a, b) => b[1].score - a[1].score).map(([name, entry]) => {
    const share = total ? entry.score / total : 0;
    const dayShare = [...interests.values()].reduce((sum, item) => sum + item.recent, 0);
    const recentShare = dayShare ? entry.recent / dayShare : 0;
    return { id: name, label: interestLabels[name], score: round(entry.score), share: round(share), sources: entry.sources.size,
      fromVisitors: entry.visitors, trend: recentShare > share * 1.3 + 0.02 ? 'rising' : recentShare < share * 0.6 ? 'fading' : 'steady',
      lastLearnedAt: iso(entry.last), studies24h: entry.studies24h, studies7d: entry.studies7d, example: examples.get(name) ?? null };
  });
  const hobbyList = formedRows.filter(row => hobbies[row.id]).map(row => {
    const entry = pastimes.get(row.id);
    const strength = entry ? entry.score : 0;
    const def = hobbies[row.id];
    const evidence = recent.filter(item => item.url && entry?.sources.has(item.url)).slice(0, 3).map(item => ({ title: item.title, url: item.url }));
    return { id: row.id, label: row.label, activity: row.activity, interest: def.interest, strength: round(strength), peak: round(row.peak),
      sources: entry?.sources.size ?? 0, status: strength >= hobbyLapseScore ? 'active' : 'lapsed', formedAt: iso(utc(row.formed_at)), lastActiveAt: iso(utc(row.last_active_at)),
      drawIdeas: def.draws, evidence };
  }).sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || b.strength - a.strength);
  let shown = 0;
  for (const hobby of hobbyList) if (hobby.status === 'active' && ++shown > maxActiveHobbies) hobby.status = 'lapsed';
  // Pastimes that are building up but have not become hobbies yet, so the climb is visible.
  const formedIds = new Set(formedRows.map(row => row.id));
  const emerging = [...pastimes.entries()].filter(([id]) => hobbies[id] && !formedIds.has(id))
    .map(([id, entry]) => ({ id, label: hobbies[id].label, score: round(entry.score), sources: entry.sources.size,
      needScore: hobbyFormScore, needSources: hobbyFormSources, progress: round(Math.min(1, Math.min(entry.score / hobbyFormScore, entry.sources.size / hobbyFormSources))) }))
    .sort((a, b) => b.progress - a.progress || b.score - a.score).slice(0, 5);
  const feed = logRows.map(row => ({ at: iso(utc(row.created_at)), mode: row.mode, reason: row.reason, title: row.title, url: row.url,
    interest: row.interest, interestLabel: interestLabels[row.interest] ?? null }));
  const modes7d = {};
  const weekAgo = now - 7 * DAY_MS;
  for (const row of logRows) if (utc(row.created_at) >= weekAgo) modes7d[row.mode] = (modes7d[row.mode] ?? 0) + 1;
  let resident = null;
  try { resident = await residentMemory(db); } catch { /* not created yet */ }
  const nextFocus = resident?.nextFocus && interestLabels[resident.nextFocus] ? { id: resident.nextFocus, label: interestLabels[resident.nextFocus] } : null;
  const reading = feed[0] && now - Date.parse(feed[0].at) < 15 * 60000 ? feed[0] : null;
  // His current fascination, past ones, and (while he has none) the candidate leading to the next.
  const deepDive = await publicDives(db, now).catch(() => ({ current: null, backburner: null, past: [], leading: null }));
  for (const dive of [deepDive.current, deepDive.backburner, ...deepDive.past]) if (dive) dive.interestLabel = interestLabels[dive.interest] ?? null;
  const all = [...interests.values()];
  return {
    updatedAt: iso(now), interests: interestList.slice(0, 12), hobbies: hobbyList, emerging, guidance: await publicGuidance(db), deepDive,
    now: { reading, next: nextFocus, want: resident?.want ?? null, view: resident?.view ?? null },
    activity: { studies24h: all.reduce((n, item) => n + item.studies24h, 0), studies7d: all.reduce((n, item) => n + item.studies7d, 0),
      lastStudiedAt: feed[0]?.at ?? null, recentModes: modes7d },
    feed,
    recentTopics: recent.slice(0, 10).map(item => ({ title: item.title, url: item.url, interest: item.interest, origin: item.origin, learnedAt: iso(utc(item.learned_at)) })),
    stats, rules: { interestHalfLifeDays, hobbyHalfLifeDays, hobbyFormScore, hobbyFormSources, hobbyLapseScore, maxActiveHobbies }
  };
}

// Small nudge for planResident: favour subjects he has been drawn to, but never a subject that already dominates lately.
export function affinity(profile) {
  const bonus = {};
  for (const item of profile?.interests ?? []) {
    if (!pools[item.id]) continue;
    const pull = Math.min(1, item.score / 8) * 0.35;
    bonus[item.id] = item.share > 0.3 ? pull - 0.7 : item.trend === 'rising' && item.share > 0.2 ? pull - 0.2 : pull;
  }
  // What he is deep into pulls his attention a little, whatever area it sits in.
  const fascination = profile?.deepDive?.current?.interest;
  if (fascination && pools[fascination]) bonus[fascination] = (bonus[fascination] ?? 0) + 0.4;
  // Subjects a visitor told him to steer clear of are much less likely to be picked as the next area.
  for (const row of profile?.guidance?.avoiding ?? []) {
    for (const id of areasFor(row.topic).interests) if (pools[id]) bonus[id] = (bonus[id] ?? 0) - 1.2;
  }
  return bonus;
}

// One compact line for the chat prompt and notebook replies.
export function conversationHints(profile) {
  const active = (profile?.hobbies ?? []).filter(item => item.status === 'active').slice(0, 3);
  const dive = profile?.deepDive?.current ?? null;
  return {
    fascination: dive ? { topic: dive.topic, why: dive.why, description: dive.description, days: dive.daysIn, done: dive.angles.done, total: dive.angles.total,
      latest: (dive.recent ?? []).map(item => item.title).filter(Boolean).slice(0, 3) } : null,
    hobbies: active.map(item => item.label),
    hobbyLine: active.length ? active.map(item => `${item.label} (${item.activity})`).join('; ') : null,
    likes: (profile?.interests ?? []).slice(0, 3).map(item => item.label)
  };
}

let cached = { at: 0, profile: null };
export async function cachedProfile(db, now = Date.now(), ttl = 45000) {
  if (cached.profile && now - cached.at < ttl) return cached.profile;
  const profile = await interestProfile(db, now).catch(() => null);
  if (profile) cached = { at: now, profile };
  return profile;
}
export const resetProfileCache = () => { cached = { at: 0, profile: null }; };
