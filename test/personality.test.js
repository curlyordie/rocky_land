import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseVoice, phrases, speechText } from '../src/voice.js';
import { humanize, persona } from '../worker/chat.js';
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
  assert.match(persona, /"because\.\.\."/);
  assert.ok(Buffer.byteLength(persona) < 900);
});
