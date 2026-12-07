// Any open page finishes Rocky's tunes: the Worker keeps each tune's score, and a browser renders it to audio, encodes the
// MP3 and uploads it once (the Worker checks the file really is that tune's MP3). Runs in idle time, one tune at a time.
const yieldNow = () => new Promise(resolve => setTimeout(resolve, 0));
let running = null;

export function masterPendingTunes() {
  if (running) return running;
  running = (async () => {
    let done = 0;
    try {
      const response = await fetch('/api/rocky/music/pending', { cache: 'no-store' });
      if (!response.ok) return 0;
      const { tunes = [] } = await response.json();
      for (const tune of tunes) {
        const { masterTune } = await import('./mp3.js');
        const bytes = await masterTune(tune, { yieldNow });
        const sent = await fetch(`/api/rocky/music/${tune.id}/mp3`, { method: 'POST', headers: { 'Content-Type': 'audio/mpeg' }, body: bytes });
        if (sent.ok || sent.status === 409) {
          done++;
          window.dispatchEvent(new CustomEvent('rocky:tune-ready', { detail: { id: tune.id } }));
        } else console.warn('Tune upload refused', sent.status);
      }
    } catch (error) {
      console.warn('Could not master a tune', error?.message);
    } finally {
      running = null;
    }
    return done;
  })();
  return running;
}
