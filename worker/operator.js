export const operator = Object.freeze({
  personality: 'Edgy and dry, endlessly curious about everything: science, history, nature, places, sport, food, music, gadgets and odd facts. Reads widely, jumps between subjects, and revises his opinions when something earns it.',
  actions: ['walk', 'diary', 'research', 'art', 'midi', 'score'],
  // Neuron budget (free allocation is 10,000/day, reset 00:00 UTC). Measured cost is ~25 neurons per call on
  // llama-3.3-70b-fp8-fast (26,668 neurons per M input tokens, 204,805 per M output tokens); research itself costs none.
  decisionMinutes: 60,
  dailyDecisions: 12,
  dailyNeurons: 8000,       // hard ceiling for everything, leaving 2,000 of the 10,000 free neurons spare
  scheduledNeurons: 5000,   // Rocky's own reflections stop here so visitor chat always keeps at least 3,000
  reservation: 70,          // worst case for one call: 1,600 prompt bytes + 128 output tokens, settled to actual use after
  maxPausedCalls: 3,        // this many unfinished calls in a day pause AI until midnight (each is already charged in full)
  midnightPauseMinutes: 20,
  maxPromptBytes: 1600,
  maxTokens: 128,
  model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
});
