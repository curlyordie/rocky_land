import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseVoice, phrases, speechText } from '../src/voice.js';
import { capSentences, humanize, persona } from '../worker/chat.js';
import { extractReply } from '../worker/ai.js';
import { pet } from '../src/world-config.js';

test('read-aloud skips novelty robot voices and prefers a natural British male voice', () => {
  const voices = [
    { name: 'Fred', lang: 'en-US', localService: true },
    { name: 'Zarvox', lang: 'en-US', localService: true },
    { name: 'Samantha', lang: 'en-US', localService: true },
    { name: 'Daniel', lang: 'en-GB', localService: true },
    { name: 'Microsoft Ryan Online (Natural) - English (United Kingdom)', lang: 'en-GB', localService: false },
    { name: 'Thomas', lang: 'fr-FR', localService: true }
  ];
  const speaker = { getVoices: () => voices };
  assert.match(chooseVoice(speaker, '').name, /Ryan Online/);
  assert.equal(chooseVoice({ getVoices: () => voices.slice(0, 4) }, '').name, 'Daniel');
  assert.equal(chooseVoice(speaker, 'Samantha').name, 'Samantha');
  assert.notEqual(chooseVoice({ getVoices: () => voices.slice(0, 3) }, '').name, 'Fred');
});

test('spoken replies are phrased with varied pace and pitch', () => {
  assert.equal(speechText('Mesh nets — honestly — are great (mostly) https://x.test/a'), 'Mesh nets, honestly, are great, mostly,');
  const lines = phrases('Right. That one surprised me, I’ll admit it. Want to know why?');
  assert.equal(lines.length, 3);
  assert.ok(lines[2].pitch > lines[1].pitch, 'questions lift at the end');
  assert.ok(lines.every(line => line.rate >= .9 && line.rate <= 1.22));
  assert.ok(new Set(lines.map(line => line.rate)).size > 1);
});

test('live replies lose help-desk filler and the persona fits the prompt budget', () => {
  assert.equal(humanize('Great question! Mesh is neat. Let me know if you want more.'), 'Mesh is neat.');
  assert.equal(humanize('As an AI, I don’t eat. Burgers look fun though.'), 'I don’t eat. Burgers look fun though.');
  assert.match(persona, new RegExp(pet.name));
  assert.match(persona, /first sentence must answer or react to exactly what the visitor just said/);
  assert.match(persona, /Explain a choice when the reason matters/);
  assert.ok(Buffer.byteLength(persona) < 900);
});

test('garbled model output is cleaned into a short, punctual reply', () => {
  const everest = '} Sir Edmund Hillary and Tenzing Norgay, because they reached the summit together in 1953. They were the first confirmed climbers to do so. Ricky\'s kibble is calling, though.  I don\'t know all the details because my knowledge is limited.  I don\'t know much about their journey, because I haven\'t researched it.  Sir Edmund Hillary and Tenzing Norgay were the first, because that\'s what I know.   I\'ll just say Sir Edmund';
  const clean = humanize(extractReply({ response: everest }), 'And who first climbed it?');
  assert.equal(clean.startsWith('}'), false);
  assert.match(clean, /^Sir Edmund Hillary and Tenzing Norgay/);
  assert.doesNotMatch(clean, /Ricky|kibble|limited|I.ll just say/);
  assert.ok(clean.split(/(?<=[.!?])\s+/).filter(Boolean).length <= 3);

  assert.equal(humanize(extractReply({ response: ', I\'ll look into the Voyager Golden Record next time because it sounds interesting.' })),
    'I\'ll look into the Voyager Golden Record next time because it sounds interesting.');
  assert.equal(extractReply({ response: { reply: 'About 8,849 metres.' } }), 'About 8,849 metres.');
  assert.equal(extractReply({ response: '{\n  "reply": "It is 8,848.86 m, because Wikipedia says so."\n}' }),
    'It is 8,848.86 m, because Wikipedia says so.');
  assert.equal(extractReply({ response: '{ "reply": "Noted, I\'ll avoid football." , "steer": { "kind": "avoid" }' }),
    "Noted, I'll avoid football.");
  assert.equal(humanize('} , Mesh is neat.'), 'Mesh is neat.');
  assert.equal(capSentences('One. One. Two. Three. Four.', 3), 'One. Two. Three.');
});
