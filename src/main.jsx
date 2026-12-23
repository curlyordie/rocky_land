import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/space-grotesk';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import { CityView } from './city-view.jsx';
import { BrainView } from './brain-view.jsx';
import { pageFromPath } from './phone.jsx';
import { masterPendingTunes } from './mastering.js';
import { WORLD_SLOT_MS } from './life-world.js';
import './style.css';
import './phone.css';

function useSnapshot() {
  const [state, setState] = useState({ snapshot: null, status: 'connecting' });
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function refresh() {
      let delay = 45000;
      try {
        const response = await fetch('/api/snapshot', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('Snapshot request failed');
        const data = await response.json();
        if (document.visibilityState === 'visible' && Number.isFinite(data.world?.slot)) {
          const untilNext = (data.world.slot + 1) * WORLD_SLOT_MS - Date.now();
          if (untilNext >= -45000) delay = Math.min(delay, Math.max(6000, untilNext + 1500));
        }
        if (!controller.signal.aborted) {
          setState(previous => previous.snapshot?.world && (!data.world || previous.snapshot.world.slot > data.world.slot)
            ? { ...previous, status: 'connected' } : { snapshot: data, status: 'connected' });
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.warn('Could not refresh Rocky Land', error);
          setState(previous => ({ ...previous, status: previous.snapshot ? 'reconnecting' : 'connecting' }));
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, delay);
      }
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);
  return state;
}

function App() {
  if (window.location.pathname === '/brain') return <BrainView standalone />;
  const { snapshot, status } = useSnapshot();
  // When a tune is waiting for its MP3, the game finishes it, a little after loading.
  useEffect(() => {
    const timer = setTimeout(() => { if (document.visibilityState === 'visible') masterPendingTunes(); }, 6000);
    return () => clearTimeout(timer);
  }, []);
  return <div className="app game">
    <main className="game-main" tabIndex={-1}>
      <CityView snapshot={snapshot} status={status} initialPage={pageFromPath(window.location.pathname)}/>
    </main>
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
