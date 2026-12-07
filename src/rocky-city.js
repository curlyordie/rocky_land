// Rocky's own city. Shared by the Worker (deciding what to build) and the browser (drawing it).
// Everything here is pure and deterministic: no AI calls, no randomness that isn't seeded.

// ---- Pacing and caps --------------------------------------------------------------------------
export const growth = Object.freeze({
  // Every active hobby earns a building. A subject area (science, history, art...) earns one once it is this strong:
  // at least this much decayed interest, from this many different sources, and this share of everything he reads.
  interestScore: 8,
  interestSources: 6,
  interestShare: .1,
  // Before the interest tracker has data (the local demo), his older 0-30 taste scores are used instead.
  fallbackScore: 12,
  // He mulls a plan over for this many ten-minute ticks before breaking ground.
  planTicks: 3,
  // Building time in ten-minute ticks: 30 = 5 hours for a small building, up to 48 = 8 hours for a big one.
  minBuildTicks: 30,
  maxBuildTicks: 48,
  // At most this many new buildings started per UTC day, and only one site at a time.
  perDay: 2,
  plotsPerDistrict: 6,
  rings: 2,
  // Hard cap on the whole city so phones stay smooth.
  maxBuildings: 40
});
// South comes last: the Chalk Wall stands across the south road, so that arm is the last one he opens.
export const arms = ['east', 'west', 'north', 'south'];
export const maxPlots = growth.plotsPerDistrict * arms.length * growth.rings;
const core = { x: 19.5, z: 12.8 };
const armVector = { east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1] };
const district = { length: 22, halfWidth: 11, overlap: 2, road: 2.4 };
const districtNames = {
  east: ['Eastside', 'Far East End'], west: ['Westgate', 'Old West Reach'],
  south: ['Southbank', 'Low South'], north: ['North Rise', 'High North']
};

// ---- Building templates -----------------------------------------------------------------------
// Each kind is a low-poly shape the browser knows how to draw. match tests the interest key, its label,
// and the titles of what he has been reading in it. Order matters: the first match wins.
export const kinds = {
  observatory: { label: 'Observatory', match: /astronom|planet|star\b|stars|galax|cosmic|pulsar|black hole|neutron|nebula|telescope|orbit|moon|solar system|dark matter|aurora|space/i,
    palette: ['#a8a3ff', '#8ad8ff', '#c7a7ff'], walls: '#3c3d6a', size: [[4.6, 4.6], [3.4, 4.2]] },
  aquarium: { label: 'Aquarium', match: /ocean|marine|sea\b|reef|coral|fish|whale|octopus|squid|shark|kelp|cuttlefish|narwhal|shrimp|penguin|mangrove/i,
    palette: ['#4fe3ff', '#6af0c9', '#58b7ff'], walls: '#24465e', size: [[5.4, 4.6], [3.2, 4]] },
  garden: { label: 'Glasshouse', match: /plant|tree|flower|garden|botan|forest|rainforest|bamboo|baobab|sequoia|mycorrhiza|fung|flytrap|moss/i,
    palette: ['#9dff6a', '#7de8a0', '#c4ff8a'], walls: '#2f5345', size: [[5.2, 4.4], [3, 3.6]] },
  zoo: { label: 'Wildlife Centre', match: /nature|animal|bird|butterfly|insect|bee|mammal|wildlife|pangolin|axolotl|platypus|leopard|migration|natural world/i,
    palette: ['#ffd36b', '#b6f07a', '#ffb36b'], walls: '#4d4a3a', size: [[5.4, 4.8], [3, 3.6]] },
  musichall: { label: 'Music Hall', match: /music|song|jazz|blues|opera|synth|guitar|band|rhythm|octave|chant|karaoke|nightlife|bagpipe|reggae|techno|flamenco/i,
    palette: ['#ffaf58', '#ff7fb0', '#ffd27a'], walls: '#5a3a52', size: [[5.2, 4.8], [3.6, 4.4]] },
  gallery: { label: 'Gallery', match: /\bart\b|arts|paint|sculpt|drawing|artist|museum of art|design|photograph|illustrat|mural|sketch/i,
    palette: ['#ff8fd0', '#f7f2ff', '#ffb0a0'], walls: '#5c4f6e', size: [[5, 4.4], [3.4, 4]] },
  library: { label: 'Library', match: /book|literat|poet|novel|language|writing|word|alphabet|manuscript|scroll|librar|untranslatable|linguist/i,
    palette: ['#ffcf8a', '#e8c7ff', '#9fe0ff'], walls: '#4d3f5c', size: [[5.2, 4.6], [3.8, 4.6]] },
  museum: { label: 'Museum', match: /histor|ancient|empire|war\b|battle|pyramid|roman|viking|egypt|medieval|archaeolog|dynasty|castle|chapel|stone|wall|\bage\b/i,
    palette: ['#f0d6a8', '#d0c4ff', '#ffc08a'], walls: '#564a5e', size: [[5.4, 4.8], [3.6, 4.4]] },
  stadium: { label: 'Stadium', match: /sport|football|rugby|cricket|tennis|olymp|marathon|golf|hockey|basketball|curling|racing|formula|surf|skate|darts|snooker|chess|games/i,
    palette: ['#76e3d1', '#ff6d5e', '#9dff6a'], walls: '#33485a', size: [[5.6, 5.2], [2.2, 2.8]] },
  workshop: { label: 'Workshop', match: /tech|gadget|machine|robot|engine|computer|transistor|battery|laser|circuit|printing|drone|invent|semiconductor|turbine|compiler|algorithm/i,
    palette: ['#ffb05e', '#7ad7ff', '#ff8c67'], walls: '#46405a', size: [[5.2, 4.4], [3.2, 3.8]] },
  radiotower: { label: 'Radio Tower', match: /network|radio|signal|telegraph|morse|internet|packet|cable|satellite|wi-fi|bluetooth|broadcast|cryptograph|email|bbs|bulletin/i,
    palette: ['#55edff', '#a9a2ff', '#ff91a8'], walls: '#363a66', size: [[4, 4], [3, 3.6]] },
  foodhall: { label: 'Food Hall', match: /food|cook|kitchen|cuisine|dish|noodle|ramen|sushi|bread|cheese|chocolate|spice|pepper|pickl|ferment|umami|curry|recipe/i,
    palette: ['#ff6589', '#ffc479', '#ff9a6b'], walls: '#5e3a4a', size: [[5.2, 4.4], [3, 3.6]] },
  teahouse: { label: 'Tea House', match: /coffee|tea\b|drink|brew|espresso|wine|beer|whisky|sake|gin|cocktail|matcha|kombucha|cider/i,
    palette: ['#70ffc8', '#ffb36b', '#e1a7ff'], walls: '#3f4d5e', size: [[4.4, 4], [3, 3.6]] },
  travelhouse: { label: 'Travel House', match: /place|travel|island|desert|mountain|country|capital|lake|volcano|far-off|kyoto|venice|reykjav|everest|patagonia/i,
    palette: ['#ffd36b', '#8ad8ff', '#ff9ac2'], walls: '#3d4a64', size: [[4.8, 4.4], [3.2, 4]] },
  cinema: { label: 'Picture House', match: /film|movie|cinema|anime|cartoon|video game|television|franchise|superhero|pop culture|popculture|games and films/i,
    palette: ['#ff7a7a', '#ffd36b', '#b98cff'], walls: '#4a3346', size: [[5.2, 4.8], [3.4, 4.2]] },
  newsroom: { label: 'Newsroom', match: /\bnews\b|election|government|parliament|president|minister|happening in the world/i,
    palette: ['#ff4d5e', '#7ad7ff', '#ffd36b'], walls: '#383d55', size: [[4.8, 4.4], [3.8, 4.8]] },
  halloffame: { label: 'Hall of Fame', match: /people|biograph|inventor|explorer|pioneer|remarkable|famous/i,
    palette: ['#ffd28c', '#c7a7ff', '#ff9ac2'], walls: '#544660', size: [[5.2, 4.6], [3.6, 4.4]] },
  lighthouse: { label: 'Light House', match: /light-spotting|photograph|camera|lens|optic|rainbow|prism|neon/i,
    palette: ['#fff2b0', '#8ad8ff', '#ff9ac2'], walls: '#3d4a64', size: [[3.4, 3.4], [3, 3.6]] },
  lab: { label: 'Lab', match: /science|physic|chemi|biolog|quantum|atom|particle|element|gene|crispr|cell|entropy|magnet|lightning|superconduct|experiment/i,
    palette: ['#9be0df', '#b5a7ff', '#8dffb8'], walls: '#3a4560', size: [[5, 4.4], [3.4, 4.2]] },
  curiosity: { label: 'Curiosity Shop', match: /odd|strange|mystery|paradox|effect|phenomen|unexplained|myth|legend|conspiracy|weird|cicada|voynich|fermi/i,
    palette: ['#c7a7ff', '#ff91a8', '#9dff6a'], walls: '#4a3a5e', size: [[3.8, 3.8], [3.6, 4.6]] },
  studyhall: { label: 'Study Hall', match: /.^/, palette: ['#a9a2ff', '#ffc36b', '#76e3d1', '#ff8fd0'], walls: '#3f3d5e', size: [[4.6, 4.2], [3, 3.8]] }
};
export const kindIds = Object.keys(kinds);

// Deterministic 0..1 noise from an integer and a salt.
export const noise = (seed, salt = 0) => (Math.imul(((seed | 0) ^ Math.imul(salt + 1, 104729)) >>> 0, 2654435761) >>> 0) / 4294967296;

// Which kind of building fits an interest, judged by the interest's name and what he has been reading.
export function kindFor(interest, label = '', titles = [], exclude = []) {
  // What he actually read decides the flavour (pulsars make an observatory, not a generic lab); the interest's own
  // name is worth a bit more than one article so it wins ties and covers him when there's little reading yet.
  let best = null;
  for (const id of kindIds) {
    if (id === 'studyhall' || exclude.includes(id)) continue;
    const pattern = kinds[id].match;
    const score = (pattern.test(String(interest ?? '')) || pattern.test(String(label ?? '')) ? 1.5 : 0) +
      titles.reduce((n, title) => n + (pattern.test(String(title)) ? 1 : 0), 0);
    if (score > 0 && (!best || score > best.score)) best = { id, score };
  }
  return best?.id ?? 'studyhall';
}

const shorten = title => String(title ?? '').replace(/\s*\(.*\)$/, '').replace(/^(the|a|an)\s+/i, '').trim();
const nameWords = ['Night Owl', 'Neon', 'Lantern', 'Static', 'Afterhours', 'Copper', 'Velvet', 'Kerb', 'Drizzle', 'Midnight', 'Patchwork', 'Rust'];
// Rocky names a building after the topic that pushed him to build it, if it is short enough to fit a sign.
export function nameFor(kind, titles = [], seed = 0) {
  const candidates = titles.map(shorten).filter(title => title && title.length <= 16 && /^[\p{L}\p{N}' &.-]+$/u.test(title));
  const topic = candidates.length ? candidates[Math.floor(noise(seed, 3) * candidates.length)] : nameWords[Math.floor(noise(seed, 4) * nameWords.length)];
  const label = kinds[kind]?.label ?? kinds.studyhall.label;
  const titled = topic.replace(/(^|[\s-])(\p{Ll})/gu, (_, gap, letter) => gap + letter.toUpperCase());
  return { name: `The ${titled} ${label}`, sign: topic.toUpperCase().slice(0, 16), suffix: label.toUpperCase() };
}

// ---- Plots and districts ----------------------------------------------------------------------
// Plot i: district floor(i/6); districts go east, west, north, south, then a second ring further out.
export function districtInfo(index) {
  const arm = arms[index % arms.length];
  const ring = Math.floor(index / arms.length);
  const [ax, az] = armVector[arm];
  const start = (ax ? core.x : core.z) + ring * district.length;
  const end = start + district.length;
  // Rectangle in world coordinates [left, top, right, bottom], overlapping the previous area so the seam is walkable.
  const near = start - district.overlap;
  const rect = ax
    ? [ax > 0 ? near : -end, -district.halfWidth, ax > 0 ? end : -near, district.halfWidth]
    : [-district.halfWidth, az > 0 ? near : -end, district.halfWidth, az > 0 ? end : -near];
  const roadRect = ax
    ? [ax > 0 ? start - .5 : -end, -district.road, ax > 0 ? end : -start + .5, district.road]
    : [-district.road, az > 0 ? start - .5 : -end, district.road, az > 0 ? end : -start + .5];
  const lanes = [];
  for (let along = start - 1; along <= end - .8; along += 3.6) lanes.push(ax ? [ax * along, 0] : [0, az * along]);
  return { index, arm, ring, name: districtNames[arm][ring] ?? `${arm} ${ring + 1}`, rect, roadRect, lanes, start, end, axis: [ax, az] };
}

export function plotInfo(plot) {
  const districtIndex = Math.floor(plot / growth.plotsPerDistrict);
  const local = plot % growth.plotsPerDistrict;
  const d = districtInfo(districtIndex);
  const column = Math.floor(local / 2);
  const side = local % 2 ? 1 : -1;
  const along = d.start + 4.2 + column * 7;
  const across = side * 7.3;
  const [ax, az] = d.axis;
  const center = ax ? [ax * along, across] : [across, az * along];
  // The building faces the road down the middle of its district.
  const front = ax ? [0, -side] : [-side, 0];
  return { plot, district: d, center, front, side };
}

// World-space footprint, door and stand-in-front point for a building on a plot.
export function placeFor(building) {
  const info = plotInfo(building.plot);
  const kind = kinds[building.kind] ?? kinds.studyhall;
  const seed = building.seed ?? building.plot;
  const [[w0, d0], [h0, h1]] = kind.size;
  const level = Math.max(1, Math.min(3, building.level ?? 1));
  const wide = w0 * (.88 + noise(seed, 1) * .12);
  const deep = d0 * (.88 + noise(seed, 2) * .12);
  const tall = h0 + (h1 - h0) * noise(seed, 5) + (level - 1) * 1.1;
  const [fx, fz] = info.front;
  // size is always [x extent, z extent, height]; turn the building's own width/depth onto the world axes.
  const size = fx ? [deep, wide, tall] : [wide, deep, tall];
  const toRoad = (fx ? deep : deep) / 2 + .95;
  const stop = [info.center[0] + fx * toRoad, info.center[1] + fz * toRoad];
  const color = kind.palette[Math.floor(noise(seed, 6) * kind.palette.length)];
  return {
    id: `rocky-${building.id}`, built: true, kind: building.kind, name: building.name,
    short: building.name.replace(/^The\s+/, ''), sign: building.sign, suffix: building.suffix,
    theme: building.kind, center: info.center, size, stop, front: info.front, color, walls: kind.walls,
    subject: building.interestLabel ?? building.interest, seed,
    description: building.reason, reason: building.reason, district: info.district.name,
    stage: building.stage ?? 4, progress: building.progress ?? 1, enter: (building.stage ?? 4) >= 4,
    lessons: [[`Studying ${building.interestLabel ?? building.interest} at ${building.name}`, building.reason]]
  };
}

// ---- Construction ------------------------------------------------------------------------------
export const buildTicksFor = (kind, seed) => {
  const [[w, d], [, h]] = (kinds[kind] ?? kinds.studyhall).size;
  const bulk = Math.min(1, Math.max(0, (w * d * h - 40) / 90));
  return Math.round(growth.minBuildTicks + (growth.maxBuildTicks - growth.minBuildTicks) * (bulk * .7 + noise(seed, 9) * .3));
};
// Stages: 0 groundwork, 1 frame, 2 walls going up, 3 roof and fit-out, 4 open.
export const stageNames = ['Groundwork', 'Frame going up', 'Walls going up', 'Roof and fit-out', 'Open'];
export function progressOf(building, slot) {
  if (building.completed_slot != null) return { progress: 1, stage: 4 };
  const ticks = building.build_ticks || growth.minBuildTicks;
  const progress = Math.max(0, Math.min(1, (slot - building.started_slot) / ticks));
  return { progress, stage: progress >= 1 ? 4 : Math.min(3, Math.floor(progress * 4)) };
}

// Districts currently open: every district up to the one holding the highest used plot.
export function openDistricts(buildings) {
  const top = buildings.reduce((n, b) => Math.max(n, b.plot), -1);
  const count = top < 0 ? 0 : Math.floor(top / growth.plotsPerDistrict) + 1;
  return Array.from({ length: count }, (_, i) => districtInfo(i));
}
// Next free plot: fill the newest district first, then open the next one.
export function nextPlot(buildings) {
  const used = new Set(buildings.map(b => b.plot));
  for (let plot = 0; plot < maxPlots; plot++) if (!used.has(plot)) return plot;
  return null;
}

// ---- Decisions ---------------------------------------------------------------------------------
// The building each hobby and each subject area naturally calls for. Anything not listed is matched by keywords.
export const hobbyKinds = { stargazing: 'observatory', birdwatching: 'zoo', cooking: 'foodhall', brewing: 'teahouse', music: 'musichall',
  history: 'museum', hiking: 'travelhouse', tinkering: 'workshop', oceanwatching: 'aquarium', gardening: 'garden', watchingsport: 'stadium',
  puzzles: 'curiosity', armchairtravel: 'travelhouse', sketching: 'gallery', wordplay: 'library', gaming: 'cinema', lightspotting: 'lighthouse' };
export const interestKinds = { science: 'lab', cooking: 'foodhall', coffee: 'teahouse', music: 'musichall', networks: 'radiotower',
  history: 'museum', nature: 'zoo', places: 'travelhouse', sport: 'stadium', tech: 'workshop', oddities: 'curiosity', art: 'gallery',
  people: 'halloffame', language: 'library', popculture: 'cinema', news: 'newsroom' };

// What a candidate wants to be: what he has actually been reading wins when it points clearly somewhere (several
// astronomy articles under "science" make an observatory), otherwise the natural fit, otherwise keywords.
// A kind already standing in his city is skipped so the skyline stays varied; the study hall can repeat.
export function kindForCandidate(candidate, used = []) {
  const read = candidate.titles ?? [];
  const natural = (candidate.origin === 'hobby' ? hobbyKinds : interestKinds)[candidate.id];
  let strongest = null;
  for (const id of kindIds) {
    if (id === 'studyhall' || used.includes(id)) continue;
    const hits = read.filter(title => kinds[id].match.test(String(title))).length;
    if (hits >= 2 && (!strongest || hits > strongest.hits)) strongest = { id, hits };
  }
  if (strongest && strongest.id !== natural) return strongest.id;
  if (natural && !used.includes(natural)) return natural;
  return kindFor(candidate.id, candidate.label, read, used);
}

// candidates: [{ origin: 'hobby' | 'interest', id, label, strength, titles }], strongest first, already filtered to the
// ones strong enough to deserve a building. buildings: what stands or is going up. One building per hobby or interest.
export function choosePlan({ candidates, buildings, slot }) {
  if (buildings.length >= growth.maxBuildings || nextPlot(buildings) === null) return null;
  const owned = new Set(buildings.map(b => `${b.origin}:${b.interest}`));
  // The same subject coming in as both a hobby and an interest only gets one building.
  const label = c => String(c.label ?? c.id);
  const pick = candidates.find(c => !owned.has(`${c.origin}:${c.id}`) &&
    !buildings.some(b => b.interest === c.id || (c.origin === 'hobby' && b.origin === 'interest' && hobbyKinds[c.id] === b.kind)));
  if (!pick) return null;
  const used = buildings.map(b => b.kind);
  const kind = kindForCandidate(pick, used);
  const seed = (Math.imul(slot, 31) + pick.id.length * 7919) >>> 0;
  const read = pick.titles ?? [];
  const naming = nameFor(kind, read, seed);
  const topics = [...new Set(read.map(shorten).filter(Boolean))].slice(0, 2);
  const because = topics.length ? ` I keep going back to ${topics.join(' and ')}.` : '';
  const reason = pick.origin === 'hobby'
    ? `${label(pick)[0].toUpperCase() + label(pick).slice(1)} turned into a proper hobby, so it deserved a building of its own.${because}`
    : `I've read so much about ${label(pick)} lately that it needed somewhere to live.${because}`;
  return { origin: pick.origin, interest: pick.id, interestLabel: label(pick), kind, seed, ...naming,
    reason: reason.slice(0, 280), plannedSlot: slot, strength: pick.strength ?? null };
}
