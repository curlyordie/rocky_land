// Rocky's read-aloud voice. Browsers ship anything from neural voices to 1980s novelty robots,
// so pick the most human-sounding male English voice available and deliver lines with some rhythm.
const storageKey = 'rocky-voice';
const novelty = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|fred|good news|hysterical|jester|junior|kathy|organ|pipe organ|princess|ralph|superstar|trinoids|whisper|wobble|zarvox|espeak)\b/i;
const natural = /natural|neural|online|enhanced|premium|siri|wavenet|studio|journey/i;
const male = /\b(daniel|arthur|oliver|thomas|ryan|george|alfie|guy|rishi|aaron|tom|james|liam|brian|andrew|christopher|eric|davis|roger|steffan|connor|male|man)\b/i;

export function voiceOptions(speaker) {
  return (speaker?.getVoices() ?? []).filter(voice => /^en(-|_|$)/i.test(voice.lang) && !novelty.test(voice.name));
}

function score(voice) {
  let points = 0;
  const lang = voice.lang.replace('_', '-').toLowerCase();
  if (natural.test(voice.name)) points += 6;
  if (male.test(voice.name)) points += 4;
  if (/^en-(gb|ie)/.test(lang)) points += 3;
  else if (/^en-(au|nz)/.test(lang)) points += 1.5;
  else if (/^en-us/.test(lang)) points += 1;
  if (/google uk english male/i.test(voice.name)) points += 2;
  if (/female|samantha|karen|moira|tessa|victoria|zira|hazel|susan|libby|sonia/i.test(voice.name)) points -= 2.5;
  if (voice.localService === false) points += .5;
  return points;
}

export function savedVoice() {
  try { return localStorage.getItem(storageKey) ?? ''; } catch { return ''; }
}
export function saveVoice(name) {
  try { name ? localStorage.setItem(storageKey, name) : localStorage.removeItem(storageKey); } catch {}
}

export function chooseVoice(speaker, preferred = savedVoice()) {
  const voices = voiceOptions(speaker);
  return voices.find(voice => voice.name === preferred) ??
    voices.reduce((best, voice) => !best || score(voice) > score(best) ? voice : best, null);
}

// Spoken text: drop citations and symbols the voice would read out literally, and turn dashes into breaths.
export function speechText(text) {
  return text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/\s*\([^)]{0,80}\)\s*/g, match => ', ' + match.trim().slice(1, -1) + ', ')
    .replace(/[*_#`~<>[\]{}|]/g, '')
    .replace(/\be\.g\./gi, 'for example').replace(/\bi\.e\./gi, 'that is').replace(/\betc\./gi, 'and so on')
    .replace(/\s*,\s*([,.!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Break a reply into phrases so the browser takes natural pauses between them,
// then vary pace and pitch a little per phrase: quick asides, lifted questions, a slower last word.
export function phrases(text) {
  const clean = speechText(text);
  const parts = clean.match(/[^.!?…]+(?:[.!?…]+["”’)]*|$)/g) ?? [clean];
  return parts.map(part => part.trim()).filter(Boolean).map((part, i, all) => {
    const question = /\?["”’)]*$/.test(part);
    const exclaim = /!["”’)]*$/.test(part);
    const short = part.split(/\s+/).length <= 4;
    const last = i === all.length - 1;
    const jitter = ((part.length * 7 + i * 13) % 9 - 4) / 100;
    return {
      text: part,
      rate: Math.min(1.22, Math.max(.9, 1.03 + jitter + (short ? .07 : 0) + (exclaim ? .06 : 0) - (last && !question ? .04 : 0))),
      pitch: Math.min(1.25, Math.max(.82, .98 + jitter * 1.4 + (question ? .1 : 0) + (exclaim ? .06 : 0) - (short && !question ? .04 : 0)))
    };
  });
}

export function speak(speaker, text, preferred) {
  if (!speaker || !text) return;
  speaker.cancel();
  const voice = chooseVoice(speaker, preferred);
  for (const phrase of phrases(text)) {
    const line = new SpeechSynthesisUtterance(phrase.text);
    if (voice) { line.voice = voice; line.lang = voice.lang; }
    line.rate = phrase.rate;
    line.pitch = phrase.pitch;
    speaker.speak(line);
  }
}
