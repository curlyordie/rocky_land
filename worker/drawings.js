import { artStyles } from '../src/art-studies.js';
import { applyArtStudy, composeDrawing, GALLERY_LIMIT, hashText, pickMotif, shortTopic, validStrokes } from '../src/drawings.js';
import { pet } from '../src/world-config.js';

// Rocky's chalk wall: every picture he draws is kept here so the gallery fills up. Drawings are small procedural
// line art (see src/drawings.js), so this costs no AI neurons. Older pictures rotate off once the gallery is full.
const schema = `CREATE TABLE IF NOT EXISTS drawings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slot INTEGER NOT NULL UNIQUE,
  topic TEXT NOT NULL,
  interest TEXT,
  motif TEXT NOT NULL,
  caption TEXT NOT NULL,
  why TEXT,
  source_url TEXT,
  strokes TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`;
// Things he'll sketch when he has run out of fresh reading: the city, his own life, and a few favourites.
const stock = ['the night sky', 'a bowl of ramen', 'a lighthouse', 'an old key', 'the moon over Neon Ward', 'a robot with a scarf', 'a mushroom', 'a paper boat', 'a tiny castle', 'a cup of coffee', 'a guitar', 'a ghost'];
const missing = error => /no such table: (?:main\.)?drawings/i.test(error?.message ?? '');
const mix = (slot, salt) => (Math.imul((slot ^ (salt * 104729)) >>> 0, 2654435761) >>> 0) / 4294967296;

export async function ensureDrawings(db) {
  try {
    await db.prepare(schema).run();
    return true;
  } catch (error) {
    console.warn('Drawings table unavailable', error?.message);
    return false;
  }
}

const firstSentence = text => {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  const end = clean.search(/[.!?](\s|$)/);
  return (end > 20 ? clean.slice(0, end + 1) : clean).slice(0, 160);
};

// What he has been reading lately, newest first. Falls back to nothing if the knowledge table isn't there yet.
export async function recentReading(db, limit = 14) {
  try {
    const rows = await db.prepare('SELECT title, interest, observation, url FROM knowledge ORDER BY learned_at DESC LIMIT ?').bind(limit).all();
    return rows.results ?? [];
  } catch {
    return [];
  }
}

export async function recentDrawings(db, limit = 12) {
  try {
    const rows = await db.prepare('SELECT topic, motif FROM drawings ORDER BY id DESC LIMIT ?').bind(limit).all();
    return rows.results ?? [];
  } catch (error) {
    if (!missing(error)) throw error;
    return [];
  }
}

// Decides what to draw. Mostly something he has just read about; now and then Ricky or one of his current interests.
// Pure: the caller supplies what he has read, what he already drew and his interests.
export function chooseSubject({ slot, reading = [], drawn = [], interests = [], hobbyTopics = [], fascination = null, allowStock = true }) {
  const done = new Set(drawn.map(item => shortTopic(item.topic).toLowerCase()));
  const lastMotif = drawn[0]?.motif;
  const fresh = reading.filter(item => item.title && !done.has(shortTopic(item.title).toLowerCase()));
  if (!drawn.some(item => /ricky/i.test(item.topic)) && mix(slot, 3) < .35) {
    return { topic: pet.name, interest: 'pets', why: `${pet.name} keeps following me about, so he gets a portrait.`, url: null };
  }
  // What he is deep into right now gets drawn often (about one picture in three), as something new each time.
  if (fascination?.topic && mix(slot, 4) < .34 && !done.has(shortTopic(fascination.topic).toLowerCase())) {
    return { topic: fascination.topic, interest: fascination.interest ?? 'history', why: `I’m deep into ${fascination.topic} at the moment.`, url: fascination.url ?? null };
  }
  if (mix(slot, 5) < .22 && hobbyTopics.length) {
    const pick = hobbyTopics[Math.floor(mix(slot, 9) * hobbyTopics.length)];
    if (!done.has(shortTopic(pick.topic).toLowerCase())) return { topic: pick.topic, interest: pick.interest ?? 'hobbies', why: pick.why ?? null, url: null };
  }
  // Skip anything that would repeat the last picture's motif, so the wall never gets two of a kind in a row.
  const varied = fresh.filter(item => pickMotif(item.title + ' ' + (item.interest ?? ''), item.interest, hashText(item.title)) !== lastMotif);
  const pool = varied.length ? varied : fresh;
  if (pool.length) {
    const item = pool[Math.floor(mix(slot, 7) * Math.min(pool.length, 6))];
    return { topic: item.title, interest: item.interest ?? '', why: firstSentence(item.observation) || null, url: item.url ?? null };
  }
  if (!allowStock) return null;
  const spare = [...interests, ...stock].find(label => !done.has(shortTopic(label).toLowerCase()));
  return { topic: spare ?? stock[Math.floor(mix(slot, 13) * stock.length)], interest: '', why: null, url: null };
}

export function makeDrawing(subject, slot, study) {
  if (!subject) return null;
  const drawing = composeDrawing({ topic: subject.topic, interest: subject.interest, seed: slot });
  if(!study) return { ...drawing, why: subject.why ?? null, url: subject.url ?? null };
  const style=artStyles[study.style];
  const revision=study.practices+1;
  const chalk=applyArtStudy(drawing,study.style,Math.min(3,revision),slot);
  return {...chalk,motif:'study-'+study.style+'-'+revision,
    caption:revision===1 ? style.reflection : style.revision,
    why:revision===1 ? style.exercise : style.nextExercise,url:study.source};
}

// Statements for the tick batch: add this picture, then drop the oldest ones beyond the gallery size.
export function drawingStatements(db, slot, drawing) {
  return [
    db.prepare('INSERT OR IGNORE INTO drawings (slot, topic, interest, motif, caption, why, source_url, strokes) VALUES (?,?,?,?,?,?,?,?)')
      .bind(slot, drawing.topic.slice(0, 80), drawing.interest.slice(0, 40), drawing.motif, drawing.caption.slice(0, 200),
        drawing.why ? drawing.why.slice(0, 200) : null, drawing.url, JSON.stringify(drawing.strokes)),
    db.prepare('DELETE FROM drawings WHERE id NOT IN (SELECT id FROM drawings ORDER BY id DESC LIMIT ?)').bind(GALLERY_LIMIT)
  ];
}

export async function listDrawings(db, limit = GALLERY_LIMIT) {
  const count = Math.max(1, Math.min(GALLERY_LIMIT, Number.parseInt(limit, 10) || GALLERY_LIMIT));
  try {
    const rows = await db.prepare(
      'SELECT id, slot, topic, interest, motif, caption, why, source_url AS url, strokes, created_at FROM drawings ORDER BY id DESC LIMIT ?'
    ).bind(count).all();
    return (rows.results ?? []).flatMap(row => {
      try {
        const strokes = JSON.parse(row.strokes);
        return validStrokes(strokes) ? [{ ...row, strokes }] : [];
      } catch {
        return [];
      }
    });
  } catch (error) {
    if (!missing(error)) throw error;
    return [];
  }
}
