import { WORLD_SLOT_MS } from '../src/life-world.js';
import { dubaiClock, weatherAt } from '../src/sky-clock.js';

const details = {
  clear: ['a clear sky', 'Cloud', 'What makes clouds disappear after a spell of grey weather?'],
  cloudy: ['low cloud', 'Cloud', 'What makes a layer of cloud hang low for hours?'],
  rain: ['rain', 'Rain', 'Why do some clouds bring rain while others just hang there?'],
  fog: ['fog', 'Fog', 'Why does fog tend to form before the day warms up?'],
  haze: ['haze', 'Haze', 'What makes distant buildings fade into haze?'],
  sandstorm: ['blowing dust', 'Dust storm', 'How does the wind lift enough dust to change the whole sky?']
};

export function noticeWeather(life, slot) {
  const now = slot * WORLD_SLOT_MS;
  const { kind } = weatherAt(now);
  const { hours } = dubaiClock(now);
  const memory = life.weather ?? { samples: [], notices: [] };
  const [last] = memory.samples;
  if (last && slot-last.at < 6) return null;
  const sample = { kind, at:slot, morning:hours<10 };
  const previous = memory.samples.find(item=>item.kind===kind && slot-item.at>=144 && slot-item.at<=1008);
  life.weather = { ...memory, samples:[sample,...memory.samples].slice(0,64) };
  if (!last || last.kind===kind || slot-last.at>144) return null;
  if (memory.notices.some(item=>item.kind===kind && slot-item.at<144)) return null;
  const [label, topic, question] = details[kind];
  const repeatedMorning = kind==='fog' && previous?.morning && sample.morning;
  const observation = repeatedMorning
    ? 'Fog again this morning. Last time I saw it early too. I wonder what changes after the sun comes up.'
    : kind==='rain' && previous
      ? 'Rain again. I thought I’d seen the last of it. ' + question
      : `Last time I was out, I noticed ${details[last.kind][0]}. Now I’m seeing ${label}. ${question}`;
  const notice = { kind, at:slot, topic, question, observation, area:'science' };
  life.weather.notices = [notice,...memory.notices].slice(0,6);
  return notice;
}
