import { composeDrawing } from './drawings.js';

// Fallback fascinations if he has not formed hobbies yet, so the house is never bare.
const fallback = [
  { id: 'music', label: 'music', topic: 'a late-night gig' },
  { id: 'networks', label: 'networks', topic: 'how a city stays in touch' },
  { id: 'oddities', label: 'strange facts', topic: 'a fact too odd to ignore' },
  { id: 'science', label: 'science', topic: 'something that made him look twice' }
];

function fromHobby(hobby, seed) {
  const ideas = hobby.drawIdeas ?? [];
  const topic = ideas.length ? ideas[Math.abs(seed) % ideas.length] : hobby.label;
  return { id: hobby.id, title: hobby.label, topic, interest: hobby.interest ?? hobby.id, kind: 'hobby' };
}

function fromInterest(item) {
  const title = item.label ?? item.name ?? item.id;
  const topic = item.example?.title ?? item.evidence?.point ?? title;
  return { id: item.id ?? title, title, topic, interest: item.id ?? item.name ?? title, kind: 'interest' };
}

// Three or four posters for Rocky's bedroom, titled with his current fascinations.
// Active hobbies come first, then his strongest interests, then a short fallback list.
export function pickPosters(profile = {}, seed = 0, count = 4) {
  const n = Math.min(4, Math.max(3, count));
  const seen = new Set();
  const picks = [];
  const add = candidate => {
    if (!candidate || picks.length >= n) return;
    const key = candidate.id || candidate.title;
    if (!key || seen.has(key) || seen.has(candidate.interest)) return;
    seen.add(key);
    if (candidate.interest) seen.add(candidate.interest);
    picks.push(candidate);
  };
  // What he is deep into right now comes first, named exactly (a specific topic, not a broad area).
  const dive = profile.deepDive?.current;
  if (dive?.topic) add({ id: 'dive:' + dive.id, title: dive.topic, topic: dive.topic, interest: dive.interest ?? 'history', kind: 'fascination' });
  for (const hobby of (profile.hobbies ?? []).filter(item => item.status === 'active')) add(fromHobby(hobby, seed + picks.length));
  const interests = [...(profile.interests ?? [])].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  for (const item of interests) {
    if ((item.score ?? 0) <= 0) continue;
    add(fromInterest(item));
  }
  for (const item of fallback) add(item);
  return picks.map((item, i) => {
    const drawing = composeDrawing({ topic: item.topic, interest: item.interest, seed: Number(seed) + i * 17 + 3 });
    return { title: item.title ?? item.label, kind: item.kind, id: item.id, interest: item.interest, topic: drawing.topic, motif: drawing.motif, strokes: drawing.strokes };
  });
}
