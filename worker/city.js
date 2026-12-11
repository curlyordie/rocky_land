import { roll } from './life.js';
// Rocky's city: what he has built, what is going up, and what he is planning next.
// All decisions are procedural (no AI calls, zero neurons). One small table; every write is an insert or a one-off
// "finished" stamp, nothing is ever deleted.
import { buildTicksFor, choosePlan, districtInfo, growth, hobbyKinds, interestKinds, kinds, maxPlots, nextPlot, openDistricts, placeFor, progressOf, stageNames } from '../src/rocky-city.js';
import { hobbies as pastimes, interestLabels } from './interests.js';
import { interestsLabel } from './resident.js';
import { selectable } from './topics.js';

export const citySchema = [
  `CREATE TABLE IF NOT EXISTS city_buildings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plot INTEGER NOT NULL UNIQUE,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    sign TEXT NOT NULL,
    suffix TEXT NOT NULL,
    origin TEXT NOT NULL CHECK (origin IN ('hobby','interest')),
    interest TEXT NOT NULL,
    interest_label TEXT NOT NULL,
    reason TEXT NOT NULL,
    seed INTEGER NOT NULL,
    planned_slot INTEGER NOT NULL,
    started_slot INTEGER NOT NULL,
    build_ticks INTEGER NOT NULL,
    completed_slot INTEGER,
    utc_day TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  'CREATE INDEX IF NOT EXISTS city_buildings_day ON city_buildings(utc_day)'
];
const missing = error => /no such table: (?:main\.)?city_buildings/i.test(error?.message ?? '');
const SLOT_MS = 600000;
const dayOf = slot => new Date(slot * SLOT_MS).toISOString().slice(0, 10);

export async function loadBuildings(db, { create = false } = {}) {
  try {
    const rows = await db.prepare('SELECT * FROM city_buildings WHERE plot>=0 ORDER BY id LIMIT 200').all();
    return rows.results ?? [];
  } catch (error) {
    if (!missing(error)) throw error;
    if (create) await db.batch(citySchema.map(sql => db.prepare(sql)));
    return [];
  }
}

// The subject area a building belongs to: hobbies map onto the area they grew out of.
export const areaOf = building => building.origin === 'hobby' ? pastimes[building.interest]?.interest ?? null : building.interest;
const finished = (building, slot) => building.completed_slot != null || slot - building.started_slot >= building.build_ticks;

// Places he can go and study in. Passed to planResident.
export const visitable = (buildings, slot) => buildings.filter(b => finished(b, slot))
  .map(b => ({ id: `rocky-${b.id}`, name: b.name, area: areaOf(b) }));

export function placeName(location, buildings) {
  const match = /^rocky-(\d+)$/.exec(location ?? '');
  return match ? buildings.find(b => b.id === Number(match[1]))?.name ?? null : null;
}

// Who is strong enough to deserve a building, strongest first. Hobbies come first: a hobby is a sustained interest.
export function candidatesFrom(profile, resident) {
  const hobbies = (profile?.hobbies ?? []).filter(item => item.status === 'active')
    .sort((a, b) => b.strength - a.strength)
    .map(item => ({ origin: 'hobby', id: item.id, label: item.label, strength: item.strength,
      titles: (item.evidence ?? []).map(e => e.title), why: `${item.label} is an active hobby` }));
  let areas = (profile?.interests ?? [])
    .filter(item => item.score >= growth.interestScore && item.sources >= growth.interestSources && item.share >= growth.interestShare)
    .map(item => ({ origin: 'interest', id: item.id, label: item.label, strength: item.score, titles: item.example ? [item.example.title] : [],
      why: `${item.label} is ${Math.round(item.share * 100)}% of what he reads` }));
  // No tracker data yet (fresh database or the offline demo): fall back to his own taste scores.
  if (!profile?.interests?.length && resident?.interests) {
    areas = Object.entries(resident.interests).filter(([key, score]) => selectable.includes(key) && score >= growth.fallbackScore)
      .sort((a, b) => b[1] - a[1])
      .map(([key, score]) => ({ origin: 'interest', id: key, label: interestLabels[key] ?? interestsLabel(key), strength: score,
        titles: resident.beliefs?.[key]?.source ? [String(resident.beliefs[key].source).replace(/\s*·.*$/, '')] : [], why: `he keeps coming back to ${interestsLabel(key)}` }));
  }
  return [...hobbies, ...areas];
}

// What he is closest to building next, for the City tab, even before anything qualifies.
export function considering(profile, buildings) {
  const owned = new Set(buildings.map(b => b.interest));
  const hobby = (profile?.emerging ?? [])[0];
  const area = (profile?.interests ?? []).find(item => !owned.has(item.id));
  const options = [];
  if (area) options.push({ label: area.label, progress: Math.min(1, Math.min(area.score / growth.interestScore, area.sources / growth.interestSources, area.share / growth.interestShare)),
    kind: kinds[interestKinds[area.id] ?? 'studyhall'].label, note: `${area.label} gets a building once it's strong enough` });
  if (hobby) options.push({ label: hobby.label, progress: hobby.progress, kind: kinds[hobbyKinds[hobby.id] ?? 'studyhall'].label,
    note: `if ${hobby.label} turns into a hobby, it gets a building` });
  return options.sort((a, b) => b.progress - a.progress)[0] ?? null;
}

async function recentTitles(db, candidate) {
  if (candidate.origin === 'hobby' && candidate.titles.length >= 2) return candidate.titles;
  try {
    const area = candidate.origin === 'hobby' ? pastimes[candidate.id]?.interest : candidate.id;
    const [log, kept] = await db.batch([
      db.prepare('SELECT title FROM rocky_research_log WHERE interest = ? ORDER BY slot DESC LIMIT 8').bind(area),
      db.prepare('SELECT title FROM knowledge WHERE interest = ? ORDER BY learned_at DESC LIMIT 8').bind(area)
    ]);
    return [...new Set([...candidate.titles, ...(log.results ?? []), ...(kept.results ?? [])].map(row => row.title ?? row))].slice(0, 8);
  } catch {
    return candidate.titles;
  }
}

// One tick of city life. Mutates resident.city (plan and log) and returns statements for the tick's batch,
// plus a sentence for anything worth announcing.
export async function cityStep(db, { slot, resident, profile, buildings, action, autonomous=false, selfDirected=false }) {
  const statements = [];
  const news = [];
  const city = resident.city = { plan: null, log: [], ...resident.city };
  // Finish anything whose build time is up.
  for (const b of buildings) {
    if (b.completed_slot == null && slot - b.started_slot >= b.build_ticks) {
      statements.push(db.prepare('UPDATE city_buildings SET completed_slot = ? WHERE id = ? AND completed_slot IS NULL').bind(slot, b.id));
      b.completed_slot = slot;
      news.push(`Finished building ${b.name}. It's open.`);
    }
  }
  if (selfDirected) {
    if (news.length) city.log=[...news.map(text=>({slot,text})),...city.log].slice(0,12);
    city.plan=null;
    return {statements,news};
  }
  const building = buildings.some(b => b.completed_slot == null);
  // Give old structures another use by freeing the plot. The completed building remains in the record.
  if(autonomous && action==='garden' && !building && roll(slot,271)>.89) {
    const active=new Set((profile?.hobbies ?? []).filter(item=>item.status==='active').map(item=>item.id));
    const supported=new Set((profile?.interests ?? []).filter(item=>item.score>=growth.interestScore/2).map(item=>item.id));
    const stale=buildings.find(item=>item.completed_slot!=null && slot-item.completed_slot>432 &&
      !(item.origin==='hobby' ? active : supported).has(item.interest));
    if(stale) {
      statements.push(db.prepare('UPDATE city_buildings SET plot=-id WHERE id=? AND plot>=0').bind(stale.id));
      news.push(`Took down ${stale.name} and cleared the plot. My interests have moved on.`);
      city.log=[{slot,text:news.at(-1)},...(city.log ?? [])].slice(0,12);
      return {statements,news};
    }
  }
  const today = dayOf(slot);
  const startedToday = buildings.filter(b => b.utc_day === today).length;
  const full = buildings.length >= growth.maxBuildings || nextPlot(buildings) === null;
  const awake = action !== 'sleep' && (!autonomous || ['garden','make','practice'].includes(action));
  if (city.plan && !building && awake && !full && startedToday < growth.perDay && slot - city.plan.plannedSlot >= growth.planTicks) {
    const plan = city.plan;
    const plot = nextPlot(buildings);
    const ticks = buildTicksFor(plan.kind, plan.seed);
    statements.push(db.prepare(`INSERT INTO city_buildings (plot, kind, name, sign, suffix, origin, interest, interest_label, reason, seed,
      planned_slot, started_slot, build_ticks, utc_day) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(plot) DO NOTHING`)
      .bind(plot, plan.kind, plan.name, plan.sign, plan.suffix, plan.origin, plan.interest, plan.interestLabel, plan.reason, plan.seed,
        plan.plannedSlot, slot, ticks, today));
    const district = districtInfo(Math.floor(plot / growth.plotsPerDistrict));
    const opened = !buildings.some(b => Math.floor(b.plot / growth.plotsPerDistrict) === district.index);
    news.push(`${opened ? `Opened up a new district, ${district.name}, and broke` : 'Broke'} ground on ${plan.name}.`);
    city.plan = null;
  } else if (!city.plan && !building && awake && !full && startedToday < growth.perDay && slot % 3 === 0) {
    const candidates = candidatesFrom(profile, resident);
    const first = choosePlan({ candidates, buildings, slot });
    if (first) {
      const pick = candidates.find(c => c.origin === first.origin && c.id === first.interest);
      const titles = await recentTitles(db, pick);
      const plan = choosePlan({ candidates: [{ ...pick, titles }], buildings, slot });
      if (plan) {
        city.plan = { ...plan, why: pick.why };
        news.push(`Planning ${plan.name}. ${plan.reason}`);
      }
    }
  }
  if (news.length) city.log = [...news.map(text => ({ slot, text })), ...(city.log ?? [])].slice(0, 12);
  return { statements, news };
}

const iso = slot => slot == null ? null : new Date(slot * SLOT_MS).toISOString();
// The public shape of a building, for the snapshot, /api/rocky/city and the 3D scene.
export function publicBuilding(b, slot) {
  const { progress, stage } = progressOf(b, slot);
  return {
    id: b.id, plot: b.plot, kind: b.kind, kindLabel: kinds[b.kind]?.label ?? 'Study Hall', name: b.name, sign: b.sign, suffix: b.suffix,
    origin: b.origin, interest: b.interest, interestLabel: b.interest_label, reason: b.reason, seed: b.seed,
    district: districtInfo(Math.floor(b.plot / growth.plotsPerDistrict)).name,
    plannedAt: iso(b.planned_slot), startedAt: iso(b.started_slot), builtAt: iso(b.completed_slot ?? (progress >= 1 ? b.started_slot + b.build_ticks : null)),
    readyAt: iso(b.started_slot + b.build_ticks), progress: Math.round(progress * 100) / 100, stage, stageName: stageNames[stage]
  };
}

export function publicCity(buildings, slot, resident) {
  const list = buildings.map(b => publicBuilding(b, slot ?? 0));
  const plan = resident?.city?.plan ?? null;
  const plannedPlot = plan ? nextPlot(buildings) : null;
  return {
    buildings: list, ward:resident?.life?.ward ?? null, garden:resident?.life?.garden ?? [],
    underConstruction: list.filter(b => b.stage < 4),
    plan: plan ? { name: plan.name, kind: plan.kind, kindLabel: kinds[plan.kind]?.label, interestLabel: plan.interestLabel, origin: plan.origin,
      reason: plan.reason, why: plan.why ?? null, district:plannedPlot==null ? null : districtInfo(Math.floor(plannedPlot / growth.plotsPerDistrict)).name, plannedAt: iso(plan.plannedSlot), breaksGroundAfter: iso(plan.plannedSlot + growth.planTicks) } : null,
    districts: openDistricts(buildings).map(d => ({ name: d.name, arm: d.arm, ring: d.ring })),
    log: (resident?.city?.log ?? []).map(item => ({ at: iso(item.slot), text: item.text })),
    rules: { perDay: growth.perDay, maxBuildings: Math.min(growth.maxBuildings, maxPlots), plotsPerDistrict: growth.plotsPerDistrict,
      buildHours: [growth.minBuildTicks / 6, growth.maxBuildTicks / 6], planMinutes: growth.planTicks * 10,
      interestScore: growth.interestScore, interestSources: growth.interestSources, interestShare: growth.interestShare }
  };
}

// One short line for the chat prompt.
export function cityLine(buildings, plan) {
  const done = buildings.filter(b => b.completed_slot != null).slice(-4).map(b => `${b.name} (for ${b.interest_label})`);
  const going = buildings.find(b => b.completed_slot == null);
  const parts = [];
  if (done.length) parts.push('built ' + done.join(', '));
  if (going) parts.push('building ' + going.name);
  if (plan) parts.push('planning ' + plan.name);
  return parts.length ? parts.join('; ').slice(0, 300) : null;
}

export { placeFor, hobbyKinds };
