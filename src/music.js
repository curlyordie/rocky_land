// Rocky's tunes. Everything here is procedural: no AI calls, no neurons. composeTune() turns a subject and an interest into
// a short score (melody, bass, chords and a beat) with a title and a reason; renderTune() turns that score into samples.
// The same score always renders the same audio, so the MP3 can be mastered by any browser (or Node) and checked by length.
import { hashText, shortTopic } from './drawings.js';

export const TUNE = { sampleRate: 22050, minSeconds: 15, maxSeconds: 40, kbps: 64 };
const TAIL = 1.4;

function rng(seed) {
  let s = (Number(seed) >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const modes = {
  major: { name: 'major', steps: [0, 2, 4, 5, 7, 9, 11] }, dorian: { name: 'dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  mixolydian: { name: 'mixolydian', steps: [0, 2, 4, 5, 7, 9, 10] }, lydian: { name: 'lydian', steps: [0, 2, 4, 6, 7, 9, 11] },
  minor: { name: 'minor', steps: [0, 2, 3, 5, 7, 8, 10] }, phrygian: { name: 'phrygian', steps: [0, 1, 3, 5, 7, 8, 10] }
};
const keys = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

// Mood by subject area: mode, tempo range, voices and how busy the beat is. wave: 0 soft sine, 1 triangle, 2 square, 3 pluck.
export const moods = {
  science: { mood: 'wide-eyed', mode: 'lydian', bpm: [68, 84], wave: 0, beat: 0, penta: false, gear: 'a glassy synth' },
  nature: { mood: 'gentle', mode: 'major', bpm: [72, 88], wave: 3, beat: 0, penta: true, gear: 'a plucked guitar' },
  history: { mood: 'stately', mode: 'dorian', bpm: [70, 86], wave: 1, beat: 1, penta: false, gear: 'a little organ' },
  tech: { mood: 'bright and clicky', mode: 'major', bpm: [118, 134], wave: 2, beat: 2, penta: true, gear: 'a square-wave synth' },
  networks: { mood: 'restless', mode: 'minor', bpm: [112, 130], wave: 2, beat: 2, penta: true, gear: 'a blippy arpeggiator' },
  places: { mood: 'on the move', mode: 'mixolydian', bpm: [100, 116], wave: 3, beat: 1, penta: false, gear: 'a bright guitar' },
  cooking: { mood: 'bouncy', mode: 'major', bpm: [104, 120], wave: 3, beat: 2, penta: true, gear: 'a rubbery pluck' },
  coffee: { mood: 'mellow', mode: 'dorian', bpm: [82, 96], wave: 1, beat: 1, penta: false, gear: 'an electric piano' },
  music: { mood: 'loose', mode: 'mixolydian', bpm: [92, 112], wave: 3, beat: 2, penta: true, gear: 'a pub guitar' },
  sport: { mood: 'pumped-up', mode: 'major', bpm: [124, 140], wave: 2, beat: 2, penta: true, gear: 'a stadium synth' },
  oddities: { mood: 'wonky', mode: 'phrygian', bpm: [88, 104], wave: 1, beat: 1, penta: false, gear: 'a slightly out-of-tune toy piano' },
  art: { mood: 'dreamy', mode: 'lydian', bpm: [74, 90], wave: 0, beat: 0, penta: false, gear: 'a pastel synth' },
  people: { mood: 'warm', mode: 'major', bpm: [84, 98], wave: 1, beat: 1, penta: false, gear: 'a soft keyboard' },
  language: { mood: 'chatty', mode: 'dorian', bpm: [96, 110], wave: 3, beat: 1, penta: false, gear: 'a marimba' },
  popculture: { mood: 'arcade-bright', mode: 'major', bpm: [116, 132], wave: 2, beat: 2, penta: true, gear: 'a chiptune lead' },
  news: { mood: 'uneasy', mode: 'minor', bpm: [80, 96], wave: 1, beat: 1, penta: false, gear: 'a brooding organ' },
  pets: { mood: 'playful', mode: 'major', bpm: [100, 116], wave: 3, beat: 1, penta: true, gear: 'a bouncy ukulele' }
};
const progressions = [[0, 5, 3, 4], [0, 3, 4, 0], [0, 4, 5, 3], [5, 3, 0, 4], [0, 2, 3, 4], [0, 5, 1, 4]];
const rhythms = [[1, 1, 1, 1], [1.5, .5, 1, 1], [.5, .5, 1, 2], [2, 1, 1], [1, .5, .5, 2], [.5, .5, .5, .5, 1, 1], [1, 1, 2], [1.5, .5, 2], [.5, .5, 1, .5, .5, 1]];
const bare = text => text.replace(/^(the|a|an) /i, '');
const titleForms = [
  t => `${t}, slowly`, t => `Lullaby for ${t}`, t => `What ${t} sounds like`, t => `${t} after midnight`, t => `The ${bare(t)} shuffle`,
  t => `${t}, Neon Ward edit`, t => `${t} (demo)`, t => `Small tune about ${t}`, t => `${t} on repeat`, t => `Rainy-day ${t}`
];
const reasons = [
  'it kept looping in my head, so I wrote it down',
  'I couldn’t explain it properly, so I wrote a tune instead',
  'some things make more sense as a melody',
  'it felt like the right sound for it and I didn’t argue'
];

const midiName = midi => keys[midi % 12];
const sentence = text => text.charAt(0).toUpperCase() + text.slice(1);
export const slug = text => String(text ?? '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'untitled';

// subject: { topic, interest, hobby? }. seed makes it repeatable. Returns the stored form of a tune.
export function composeTune({ topic = '', interest = '', seed = 1, hobby = null, phraseRest = false } = {}) {
  const subject = shortTopic(topic) || 'a quiet moment';
  const area = moods[interest] ? interest : 'music';
  const spec = moods[area];
  const rand = rng(hashText(`${subject}|${seed}|tune`));
  const pick = list => list[Math.floor(rand() * list.length)];
  const bpm = Math.round(spec.bpm[0] + rand() * (spec.bpm[1] - spec.bpm[0]));
  const root = 48 + Math.floor(rand() * 8);
  const mode = modes[spec.mode].steps;
  const beatLength = 60 / bpm;
  let bars = Math.round((TUNE.minSeconds + 5 + rand() * (TUNE.maxSeconds - TUNE.minSeconds - 12)) / (beatLength * 4) / 2) * 2;
  while (bars * beatLength * 4 + TAIL > TUNE.maxSeconds - .5) bars -= 2;
  while (bars * beatLength * 4 + TAIL < TUNE.minSeconds + .5) bars += 2;
  const degreeNote = (degree, octave = 0) => {
    const size = mode.length, index = ((degree % size) + size) % size, wraps = Math.floor(degree / size);
    return root + mode[index] + 12 * (wraps + octave);
  };
  // Melodies move in diatonic degrees. Pentatonic moods then lean away from the two notes that clash (degrees 3 and 6).
  const allowed = degree => !spec.penta || [0, 1, 2, 4, 5].includes(((degree % 7) + 7) % 7);
  const nearest = (degree, pool = null) => {
    for (let spread = 0; spread < 7; spread++) {
      for (const candidate of [degree + spread, degree - spread]) if (allowed(candidate) && (!pool || pool.includes(((candidate % 7) + 7) % 7))) return candidate;
    }
    return degree;
  };
  const progression = pick(progressions);
  const phrase = () => {
    const events = [];
    let degree = nearest(5 + Math.floor(rand() * 3));
    for (let bar = 0; bar < 4; bar++) {
      let beat = 0;
      const chord = [0, 2, 4].map(offset => (progression[bar] + offset) % 7);
      for (const length of pick(rhythms)) {
        const move = rand() < .22 ? pick([-3, -2, 2, 3]) : pick([-1, -1, 0, 1, 1]);
        degree = Math.max(2, Math.min(12, degree + move));
        // Strong beats land on a chord tone, the rest on any note the mood allows.
        degree = beat % 2 === 0 ? nearest(degree, chord) : nearest(degree);
        if (!(rand() < .08 && beat > 0)) events.push({ bar, beat, length, degree });
        beat += length;
      }
    }
    return events;
  };
  const A = phrase(), B = phrase();
  const A2 = A.map(e => e.bar === 3 ? { ...e, degree: nearest(e.degree + (rand() < .5 ? 1 : -1)) } : e);
  const form = [A, A2, B, A];
  const events = [];
  const add = (beat, midi, length, voice, level) => events.push([Math.round(beat * 1000) / 1000, midi, Math.round(length * 1000) / 1000, voice, Math.round(level * 100) / 100]);
  for (let bar = 0; bar < bars; bar++) {
    const section = Math.floor(bar / 4) % form.length;
    const last = bar === bars - 1;
    const chordDegree = last ? 0 : progression[bar % 4];
    const origin = bar * 4;
    // Melody: the section's phrase (the final bar rings out on the tonic).
    if (last) add(origin, degreeNote(7), 4, 0, .55);
    else for (const e of form[section].filter(item => item.bar === bar % 4)) add(origin + e.beat, degreeNote(e.degree, 0), e.length * .94, 0, e.beat === 0 ? .6 : .5);
    // Bass on the root, with a fifth on the off-beat.
    add(origin, degreeNote(chordDegree, -1), last ? 4 : 1.9, 1, .6);
    if (!last) add(origin + 2, degreeNote(chordDegree + (spec.beat ? 4 : 0), -1), 1.9, 1, .5);
    // Pad: the three chord tones held for the bar.
    for (const offset of [0, 2, 4]) add(origin, degreeNote(chordDegree + offset, 0), last ? 4 : 3.9, 2, .17);
    // Beat: kick on 1 and 3, hat on the off-beats (busier when the mood is).
    if (spec.beat && !last) {
      add(origin, 36, .3, 3, .8);
      add(origin + 2, 36, .3, 3, .7);
      if (spec.beat === 2) { add(origin + 1, 36, .3, 3, .35); add(origin + 3.5, 36, .3, 3, .3); }
      for (let eighth = 1; eighth < (spec.beat === 2 ? 8 : 4); eighth += spec.beat === 2 ? 1 : 2) add(origin + eighth * (spec.beat === 2 ? .5 : 1), 80, .1, 4, spec.beat === 2 ? .25 : .2);
    }
  }
  const seconds = Math.round((bars * 4 * beatLength + TAIL) * 10) / 10;
  const title = sentence(pick(titleForms)(subject)).slice(0, 60);
  const key = `${midiName(root)} ${modes[spec.mode].name}`;
  const why = `${sentence(reasons[Math.floor(rand() * reasons.length)])}. I’d been into ${hobby ?? subject}, and it came out ${spec.mood}: ${key}, ${bpm} bpm, ${spec.gear}.`;
  const restStart=16;
  const arranged=phraseRest ? events.filter(([beat])=>beat<restStart || beat>=restStart+1)
    .map(event=>event[0]<restStart && event[0]+event[2]>restStart
      ? [event[0],event[1],restStart-event[0],event[3],event[4]] : event) : events;
  return { title, topic: subject, interest: area, hobby, mood: spec.mood, key, tempo: bpm, seconds, why: (phraseRest ? 'I left a beat empty before the next phrase. The music box made me want to hear what a deliberate gap does. '+why : why).slice(0,280),
    score: { bpm, bars, wave: spec.wave, events:arranged } };
}

export function validScore(score) {
  return !!score && Number.isFinite(score.bpm) && score.bpm >= 40 && score.bpm <= 200 && Number.isInteger(score.bars) && score.bars >= 2 && score.bars <= 64 &&
    [0, 1, 2, 3].includes(score.wave) && Array.isArray(score.events) && score.events.length > 0 && score.events.length <= 1500 &&
    score.events.every(e => Array.isArray(e) && e.length === 5 && e.every(Number.isFinite) && e[0] >= 0 && e[0] < score.bars * 4 && e[2] > 0 && e[2] <= 16 && e[3] >= 0 && e[3] <= 4);
}

const hz = midi => 440 * 2 ** ((midi - 69) / 12);
const oscillator = (wave, phase) => {
  const p = phase - Math.floor(phase);
  if (wave === 0) return Math.sin(p * 6.2832) + .22 * Math.sin(p * 12.5664);
  if (wave === 1) return (p < .5 ? 4 * p - 1 : 3 - 4 * p) * .9 + .2 * Math.sin(p * 18.8496);
  if (wave === 2) return (p < .5 ? .55 : -.55) + .2 * Math.sin(p * 6.2832);
  return Math.sin(p * 6.2832) + .5 * Math.sin(p * 12.5664) + .25 * Math.sin(p * 18.8496) + .12 * Math.sin(p * 25.1327);
};

// Renders the score to mono samples in [-1, 1]. yieldEvery: optional async hook so browsers stay responsive.
export async function renderTune(score, { sampleRate = TUNE.sampleRate, onProgress, yieldNow } = {}) {
  const beat = 60 / score.bpm;
  const total = Math.ceil((score.bars * 4 * beat + TAIL) * sampleRate);
  const out = new Float32Array(total);
  const noise = rng(7);
  let done = 0;
  for (const [start, midi, length, voice, level] of score.events) {
    const from = Math.floor(start * beat * sampleRate);
    if (voice === 3) {
      // Kick: a quick falling sine.
      const n = Math.floor(.22 * sampleRate);
      let phase = 0;
      for (let i = 0; i < n && from + i < total; i++) {
        const t = i / sampleRate;
        phase += (46 + 90 * Math.exp(-t * 30)) / sampleRate;
        out[from + i] += Math.sin(phase * 6.2832) * Math.exp(-t * 14) * level * .9;
      }
    } else if (voice === 4) {
      // Hat: a short burst of noise.
      const n = Math.floor(.05 * sampleRate);
      let previous = 0;
      for (let i = 0; i < n && from + i < total; i++) {
        const x = noise() * 2 - 1;
        out[from + i] += (x - previous) * .5 * Math.exp(-i / sampleRate * 70) * level * .5;
        previous = x;
      }
    } else {
      const seconds = length * beat;
      const attack = voice === 2 ? .12 : voice === 1 ? .015 : .01;
      const release = voice === 2 ? .25 : .12;
      const n = Math.floor((seconds + release) * sampleRate);
      const wave = voice === 1 ? 0 : voice === 2 ? 1 : score.wave;
      const pluck = wave === 3 && voice === 0;
      const step = hz(midi) / sampleRate;
      let phase = 0;
      for (let i = 0; i < n && from + i < total; i++) {
        const t = i / sampleRate;
        let env = t < attack ? t / attack : 1;
        if (t > seconds) env *= Math.max(0, 1 - (t - seconds) / release);
        if (pluck) env *= .25 + .75 * Math.exp(-t * 3.2);
        else if (voice === 0) env *= .8 + .2 * Math.exp(-t * 2);
        phase += step;
        out[from + i] += oscillator(wave, phase) * env * level * (voice === 1 ? .55 : .42);
      }
    }
    if (yieldNow && ++done % 24 === 0) { await yieldNow(); onProgress?.(done / score.events.length); }
  }
  // Normalise, then a short fade in and a fade out over the tail.
  let peak = 0;
  for (let i = 0; i < total; i++) peak = Math.max(peak, Math.abs(out[i]));
  const gain = peak > 0 ? .72 / peak : 1;
  const fadeIn = Math.floor(.02 * sampleRate), fadeOut = Math.floor(1.2 * sampleRate);
  for (let i = 0; i < total; i++) {
    let g = gain;
    if (i < fadeIn) g *= i / fadeIn;
    if (i > total - fadeOut) g *= (total - i) / fadeOut;
    out[i] *= g;
  }
  return out;
}
