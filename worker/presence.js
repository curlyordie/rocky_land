const schema='CREATE TABLE IF NOT EXISTS rocky_presence (id INTEGER PRIMARY KEY CHECK(id=1), seen INTEGER NOT NULL)';
const missing=error=>/no such table.*rocky_presence/i.test(error?.message ?? '');

export async function noticeVisitor(db, now=Date.now()) {
  const seen=Math.floor(now/60000);
  const update=()=>db.prepare('INSERT INTO rocky_presence VALUES (1,?) ON CONFLICT(id) DO UPDATE SET seen=excluded.seen WHERE excluded.seen>rocky_presence.seen').bind(seen).run();
  try { await update(); }
  catch(error) {
    if(!missing(error)) throw error;
    await db.prepare(schema).run();
    await update();
  }
}

export async function presenceSince(db, timestamp) {
  try {
    const minute=await db.prepare('SELECT seen FROM rocky_presence WHERE id=1').first('seen');
    const elapsed=Math.floor(timestamp/60000)-minute;
    return Number.isInteger(minute) && elapsed>=0 && elapsed<=15 ? minute : null;
  } catch(error) {
    if(!missing(error)) throw error;
    return null;
  }
}
