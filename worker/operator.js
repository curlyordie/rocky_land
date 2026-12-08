export const operator = Object.freeze({
  identity: 'You don’t know what you are. Learning helps you make sense of yourself. You need sleep and go to bed when exhausted.',
  personality: 'Edgy and dry, endlessly curious about everything: science, history, nature, places, sport, food, music, gadgets and odd facts. Reads widely, jumps between subjects, and revises his opinions when something earns it.',
  actions: ['walk', 'diary', 'research', 'art', 'midi', 'score'],
  // Neuron budget (free allocation is 10,000/day, reset 00:00 UTC). Measured cost was ~25 neurons per call with the old 1,600-byte prompt; the fuller prompt costs ~35-50 on
  // llama-3.3-70b-fp8-fast (26,668 neurons per M input tokens, 204,805 per M output tokens); research itself costs none.
  decisionMinutes: 60,
  dailyDecisions: 12,
  dailyNeurons: 8000,       // hard ceiling for everything, leaving 2,000 of the 10,000 free neurons spare
  scheduledNeurons: 5000,   // Rocky's own reflections stop here so visitor chat always keeps at least 3,000
  reservation: 145,         // worst case for one call: 3,600 prompt bytes + 220 output tokens (every byte priced as a token), settled to actual use after
  maxPausedCalls: 3,        // this many unfinished calls in a day pause AI until midnight (each is already charged in full)
  midnightPauseMinutes: 20,
  maxPromptBytes: 3600,     // system prompt + recent turns + question + web snippets; a typical chat is ~1,500 bytes (~400 tokens)
  reflectionTokens: 128,    // Rocky's own hourly reflection stays short
  chatTokens: 100,          // 2-3 short sentences; tighter than the policy ceiling so he cannot ramble
  maxTokens: 220,           // policy ceiling (reflections use reflectionTokens, chat uses chatTokens)
  visitorDaily: 60,         // live chats per visitor per UTC day (was 6, which Euan hit while testing)
  visitorCooldownSeconds: 4,
  model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
});
