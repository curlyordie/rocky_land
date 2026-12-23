export const operator = Object.freeze({
  identity: 'You don’t know what you are. Learning helps you make sense of yourself. You need sleep and go to bed when exhausted.',
  personality: 'Edgy and dry, endlessly curious about everything: science, history, nature, places, sport, food, music, gadgets and odd facts. Reads widely, jumps between subjects, and revises his opinions when something earns it.',
  actions: ['walk', 'diary', 'research', 'art', 'midi', 'score'],
  // Free allocation is 10,000 neurons/day (UTC reset). Hard cap is 8,500 neurons/day, leaving 1,500 spare.
  // Verified pricing (developers.cloudflare.com/workers-ai/platform/pricing/):
  // - Quality: @cf/meta/llama-3.3-70b-instruct-fp8-fast (26,668 / M input, 204,805 / M output)
  // - Fast:    @cf/meta/llama-3.1-8b-instruct-fp8-fast  ( 4,119 / M input,  34,868 / M output)
  decisionMinutes: 60,
  // Call-count guard only. The old value of 12 stopped every AI call by ~04:00 UTC while most of the
  // neuron budget was unused. scheduledNeurons and dailyNeurons below are the real ceilings.
  dailyDecisions: 240,
  dailyNeurons: 8500,       // hard ceiling for everything, leaving 1,500 of the 10,000 free neurons spare
  scheduledNeurons: 5500,   // Rocky's own scheduled decisions stop here so visitor chat keeps 3,000 reserve
  qualityReserve: 900,      // downgrade quality -> fast when remaining scheduled budget drops below this
  fastReserve: 200,         // downgrade fast -> skip when remaining scheduled budget drops below this
  reservation: 149,         // worst case for one 70B call: 3,600 prompt bytes + 256 painting output tokens, settled to actual use
  fastReservation: 24,      // worst case for one 8B call: 3,600 prompt bytes + 220 output tokens
  maxPausedCalls: 3,        // this many unfinished calls in a day pause AI until midnight (each is already charged in full)
  midnightPauseMinutes: 20,
  maxPromptBytes: 3600,     // system prompt + recent turns + question + web snippets
  reflectionTokens: 128,    // Rocky's own hourly reflection stays short
  chatTokens: 100,          // 2-3 short sentences; tighter than the policy ceiling so he cannot ramble
  maxTokens: 220,           // policy ceiling (reflections use reflectionTokens, chat uses chatTokens)
  paintingTokens: 256,      // paintings only: 220 cut off longer sketches; 256 is the validPolicy ceiling and reservation covers it
  visitorDaily: 60,         // live chats per visitor per UTC day
  visitorCooldownSeconds: 4,
  model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  fastModel: '@cf/meta/llama-3.1-8b-instruct-fp8-fast'
});
