// Which art direction to draw. `?look=v2` opts into the storybook redesign (work in progress); without it the
// game renders exactly as before. Pure, so tests can check it without a browser.
export function lookFrom(search = '') {
  const params = new URLSearchParams(search);
  const v2 = params.get('look') === 'v2';
  // Quality tier: phones and tablets get the light tier unless ?tier=high is forced (and ?tier=low forces it on desktop).
  const forced = params.get('tier');
  return { v2, forcedTier: forced === 'high' || forced === 'low' ? forced : null };
}

export function tierFor({ forcedTier = null, coarsePointer = false, deviceMemory = 8 } = {}) {
  if (forcedTier) return forcedTier;
  return coarsePointer || deviceMemory < 4 ? 'low' : 'high';
}

const search = typeof location === 'undefined' ? '' : location.search;
export const look = lookFrom(search);
