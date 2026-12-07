const sources = [
  {
    name: 'Open Library', url: 'https://openlibrary.org/subjects/botany.json?limit=1',
    fixture: 'Open Library groups books about plants under the subject “Botany.”'
  },
  {
    name: 'USGS Earthquake Hazards Program',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.atom',
    fixture: 'The USGS feed reports earthquakes with their estimated magnitude and location.'
  }
];
const maxBytes = 65536;

export async function collectResearch(choice, mock, request = fetch) {
  const source = sources[choice];
  if (!Number.isInteger(choice) || !source) return null;
  const { name, url, fixture } = source;
  if (mock) return { name, url, observation: fixture, fixture: 1 };
  const response = await request(url, {
    method: 'GET', redirect: 'error', signal: AbortSignal.timeout(4000)
  });
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok || response.redirected ||
      Number(response.headers.get('content-length')) > maxBytes ||
      !(choice === 0 ? /^application\/json\b/i : /^(application\/(atom\+xml|xml)|text\/xml)\b/i).test(type)) {
    await response.body?.cancel();
    throw new Error('Unexpected research response');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let body = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error('Research response too large');
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  let observation;
  if (choice === 0) {
    const subject = JSON.parse(body);
    if (subject.key !== '/subjects/botany' || !Number.isSafeInteger(subject.work_count) || subject.work_count < 0) {
      throw new Error('Invalid subject response');
    }
    observation = `Open Library lists ${subject.work_count} works in its Botany subject.`;
  } else {
    if (!/<feed\b[^>]*xmlns=["']http:\/\/www\.w3\.org\/2005\/Atom["']/i.test(body) || !/<\/feed>\s*$/.test(body)) {
      throw new Error('Invalid Atom response');
    }
    const entries = body.match(/<entry(?:\s[^>]*)?>/g)?.length ?? 0;
    observation = `The USGS feed listed ${entries} earthquakes of magnitude 2.5 or greater in its past-day summary.`;
  }
  return { name, url, observation, fixture: 0 };
}
