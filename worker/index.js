import { formats } from './artifacts.js';
import { runTick } from './simulation.js';
import { answerChat, chatStatus } from './chat.js';
import { publicResident, recentSessions, residentMemory } from './resident.js';

const safety = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
  'Cache-Control': 'no-store'
};
const json = (value, status = 200, headers = {}) => Response.json(value, { status, headers: { ...safety, ...headers } });

async function snapshot(db, mode) {
  const queries = [
    'SELECT t.slot, t.location, t.created_at, a.kind, a.sentence FROM ticks t LEFT JOIN activity a USING(slot) ORDER BY t.slot DESC LIMIT 1',
    'SELECT a.*, t.created_at, t.location FROM activity a JOIN ticks t USING(slot) ORDER BY a.slot DESC LIMIT 14',
    'SELECT d.*, t.created_at FROM diary d JOIN ticks t USING(slot) ORDER BY d.slot DESC LIMIT 12',
    'SELECT r.*, t.created_at, t.location FROM research r JOIN ticks t USING(slot) ORDER BY r.slot DESC LIMIT 12',
    'SELECT p.*, t.created_at FROM projects p JOIN ticks t USING(slot) ORDER BY p.slot DESC LIMIT 12'
  ];
  const [world, activity, diary, research, gallery] = await db.batch(queries.map(query => db.prepare(query)));
  const [memory, sessions] = await Promise.all([residentMemory(db),recentSessions(db,research.results.map(note=>note.slot))]);
  return { world: world.results[0] ?? null, resident: publicResident(memory), activity: activity.results, diary: diary.results,
    research: research.results.map(note=>({ ...note, session:sessions.get(note.slot) ?? null })),
    gallery: gallery.results, demo: mode === 'mock' };
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (pathname === '/api/chat') {
      try {
        if (request.method === 'GET') return json(await chatStatus(env));
        if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, POST' });
        const result = await answerChat(request, env);
        return result.error ? json({ error: result.error }, result.status) : json(result);
      } catch (error) {
        console.error('Rocky chat failed', error?.name);
        return json({ error: 'Rocky is temporarily unavailable' }, 503);
      }
    }
    const match = pathname.match(/^\/api\/artifacts\/(\d{1,12})(\/preview)?$/);
    if (pathname !== '/api/snapshot' && !match) return json({ error: 'Not found' }, 404);
    if (!['GET', 'HEAD'].includes(request.method)) return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, HEAD' });
    try {
      let response;
      if (!match) response = json(await snapshot(env.DB, env.AI_MODE));
      else {
        const row = await env.DB.prepare('SELECT p.format, a.body FROM artifacts a JOIN projects p USING(slot) WHERE a.slot = ?')
          .bind(Number(match[1])).first();
        if (!row || !formats[row.format] || (match[2] && row.format !== 'svg')) return json({ error: 'Not found' }, 404);
        response = new Response(Uint8Array.from(atob(row.body), char => char.charCodeAt(0)), {
          headers: { ...safety, 'Content-Type': formats[row.format].type,
            'Content-Disposition': `${match[2] ? 'inline' : 'attachment'}; filename="rocky-${match[1]}.${row.format}"` }
        });
      }
      return request.method === 'HEAD' ? new Response(null, response) : response;
    } catch (error) {
      console.error('Public read failed', error?.name);
      return json({ error: 'World temporarily unavailable' }, 503);
    }
  },
  scheduled(event, env, ctx) {
    event.noRetry();
    ctx.waitUntil(runTick(env, event.scheduledTime));
  }
};
