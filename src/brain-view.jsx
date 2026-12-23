import React, { useEffect, useState } from 'react';
import './brain.css';

const CATEGORY_LABELS = [
  ['like', 'What he is like'],
  ['cares', 'What he cares about'],
  ['fears', 'What frightens him'],
  ['interests', 'What interests him'],
  ['preferences', 'Personal preferences'],
  ['beliefs', 'Developing beliefs'],
  ['relationships', 'Relationships'],
  ['ambitions', 'Ambitions'],
];

const pct = (value, max) => max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;

export function BrainView({ open, standalone = false }) {
  const [mindData, setMindData] = useState(null);
  const [memData, setMemData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const [mRes, memRes] = await Promise.all([
          fetch('/api/v1/mind', { signal: abort.signal }),
          fetch('/api/v1/memories', { signal: abort.signal }),
        ]);
        if (!mRes.ok) throw new Error('Mind unavailable');
        const mJson = await mRes.json();
        const memJson = memRes.ok ? await memRes.json() : null;
        if (!abort.signal.aborted) {
          setMindData(mJson);
          setMemData(memJson);
          setFailed(false);
        }
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    }
    load();
    const refresh = setInterval(load, 60000);
    return () => { abort.abort(); clearInterval(refresh); };
  }, []);

  if (!mindData) {
    const msg = failed ? 'Rocky’s brain state is temporarily unavailable.' : 'Loading Rocky’s brain…';
    return standalone
      ? <div className="brain-shell"><div className="brain-container"><p className="brain-empty" role="status">{msg}</p></div></div>
      : <p className="phone-empty" role="status">{msg}</p>;
  }

  const { now, mind, cognition, budget, character, creative } = mindData;
  const cogState = cognition?.state ?? null;
  const activeThreads = cognition?.activeThreads ?? [];
  const waitingRoom = cognition?.waitingRoom ?? [];
  const stagnation = cognition?.stagnation ?? [];
  const sleepLog = cognition?.sleepLog ?? [];
  const sheet = character?.sheet ?? null;
  const consolidatedMemories = memData?.consolidated ?? [];
  const creativeProjects = creative?.creativeProjects ?? [];
  const deployments = creative?.deployments ?? [];
  const tools = creative?.tools ?? [];
  const skills = creative?.skills ?? [];
  const unapplied = creative?.unappliedResearch ?? null;

  const attUsed = cogState?.attentionUsed ?? mind?.attention?.used ?? 0;
  const attCap = cogState?.attentionCapacity ?? mind?.attention?.capacity ?? 6;
  const moodAxis = cogState?.moodAxis != null ? cogState.moodAxis.toFixed(2) : (now?.mood ?? '—');
  const energyAxis = cogState?.energyAxis != null ? cogState.energyAxis.toFixed(2) : (now?.energy != null ? `${Math.round(now.energy)}%` : '—');

  const content = (
    <div className={standalone ? 'brain-grid' : 'brain-phone-wrap'}>
      {/* 1. NOW & ATTENTION */}
      <section className="brain-card brain-card-wide">
        <h2>
          <span>Right now</span>
          <span className="brain-pill">{now?.asleep ? 'Asleep' : 'Awake'}</span>
        </h2>
        <h3>{now?.activity || now?.action || 'Idle'}</h3>
        <p className="brain-muted">
          {[now?.place, now?.intention ? `Intention: ${now.intention}` : null, cogState?.lastWakeTier ? `Last wake: ${cogState.lastWakeTier}` : null].filter(Boolean).join(' · ') || 'No active location recorded.'}
        </p>
        <div className="brain-kpis">
          <div className="brain-kpi"><span className="brain-kpi-label">Mood axis</span><span className="brain-kpi-val">{moodAxis}</span></div>
          <div className="brain-kpi"><span className="brain-kpi-label">Energy</span><span className="brain-kpi-val">{energyAxis}</span></div>
          <div className="brain-kpi"><span className="brain-kpi-label">Attention</span><span className="brain-kpi-val">{attUsed} / {attCap}</span></div>
          {budget && <div className="brain-kpi"><span className="brain-kpi-label">Neurons today</span><span className="brain-kpi-val">{budget.neuronsUsed} / {budget.dailyCap}</span></div>}
        </div>
        <div>
          <div className="brain-item-head">
            <span className="brain-mono">Attention load ({pct(attUsed, attCap)}%)</span>
            {budget && <span className="brain-mono">{budget.neuronsLeft} neurons left (free tier)</span>}
          </div>
          <div className="brain-bar-track"><div className="brain-bar-fill" style={{ width: `${pct(attUsed, attCap)}%` }} /></div>
        </div>
      </section>

      {/* 2. ACTIVE MIND & WAITING ROOM */}
      <section className="brain-card">
        <h2>
          <span>Active mind &amp; open threads</span>
          <span className="brain-pill">{activeThreads.length} active</span>
        </h2>
        {activeThreads.length ? (
          <div className="brain-list">
            {activeThreads.map(t => (
              <div className="brain-item" key={t.id}>
                <div className="brain-item-head">
                  <strong>{t.title}</strong>
                  <span className="brain-pill">{t.kind} · load {t.attentionCost}</span>
                </div>
                {t.detail && <p className="brain-muted">{t.detail}</p>}
              </div>
            ))}
          </div>
        ) : <p className="brain-empty">No active cognitive threads right now.</p>}
      </section>

      <section className="brain-card">
        <h2>
          <span>Cognitive waiting room</span>
          <span className="brain-pill">{waitingRoom.length} parked · 0 load</span>
        </h2>
        {waitingRoom.length ? (
          <div className="brain-list">
            {waitingRoom.map(t => (
              <div className="brain-item" key={t.id}>
                <div className="brain-item-head">
                  <strong>{t.title}</strong>
                  <span className="brain-pill">0 attention load</span>
                </div>
                {t.resurfaceTrigger && <p className="brain-mono">Resurfaces on: {t.resurfaceTrigger}</p>}
              </div>
            ))}
          </div>
        ) : <p className="brain-empty">Waiting room is empty.</p>}
        {stagnation.length > 0 && (
          <div className="brain-list">
            <h3>Stagnation evidence</h3>
            {stagnation.slice(0, 3).map(s => (
              <div className="brain-item" key={s.id}>
                <div className="brain-item-head">
                  <span>{s.signature}</span>
                  <span className="brain-pill warn">{s.dimension} ×{s.repeatCount}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. EVOLVING CHARACTER SHEET (8 CATEGORIES: CREATOR BASELINE VS SELF-DEVELOPED) */}
      <section className="brain-card brain-card-wide" id="character-sheet">
        <h2>
          <span>Evolving character sheet</span>
          <span className="brain-mono">
            {sheet ? `${sheet.counts.creator} creator baseline (locked) · ${sheet.counts.selfDeveloped} self-developed` : 'Baseline only'}
          </span>
        </h2>
        <p className="brain-muted">
          Creator-defined traits are immutable. Self-developed traits emerge only from verified experience under 5 drift guards (60% drift cap, baseline+2 limit, 12h cooldown, evidence floor, 30-day decay).
        </p>
        <div className="brain-sheet-cols">
          {CATEGORY_LABELS.map(([key, label]) => {
            const cat = sheet?.categories?.[key];
            const creatorItems = cat?.creator ?? [];
            const selfItems = cat?.selfDeveloped ?? [];
            return (
              <div className="brain-sheet-cat" key={key}>
                <h3>{label}</h3>
                {creatorItems.map(item => (
                  <div className="brain-item" key={item.id}>
                    <div className="brain-item-head"><span className="brain-pill creator">Creator baseline</span></div>
                    <span>{item.text}</span>
                  </div>
                ))}
                {selfItems.length ? selfItems.map(item => (
                  <div className="brain-item" key={item.id}>
                    <div className="brain-item-head">
                      <span className="brain-pill self">Self-developed</span>
                      <span className="brain-mono">conf {Math.round(item.confidence * 100)}% · {item.evidenceCount} evidence</span>
                    </div>
                    <span>{item.text}</span>
                  </div>
                )) : <p className="brain-empty">No self-developed entries in this category yet.</p>}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. MEMORIES & SLEEP CONSOLIDATION LOG */}
      <section className="brain-card">
        <h2>
          <span>Memories</span>
          <span className="brain-pill">{consolidatedMemories.length} stored</span>
        </h2>
        {consolidatedMemories.length ? (
          <div className="brain-list">
            {consolidatedMemories.slice(0, 8).map(m => (
              <div className="brain-item" key={m.id}>
                <div className="brain-item-head">
                  <span className="brain-pill">{m.memoryType} · {m.tier}</span>
                  <span className="brain-mono">salience {m.salience} · {m.halfLifeDays}d half-life</span>
                </div>
                <span>{m.text}</span>
              </div>
            ))}
          </div>
        ) : <p className="brain-empty">No consolidated cognitive memories stored yet.</p>}
      </section>

      <section className="brain-card">
        <h2>
          <span>Sleep &amp; reflection log</span>
          <span className="brain-pill">{sleepLog.length} runs</span>
        </h2>
        {sleepLog.length ? (
          <div className="brain-list">
            {sleepLog.map(run => (
              <div className="brain-item" key={run.slot}>
                <div className="brain-item-head">
                  <strong>Slot {run.slot}</strong>
                  <span className="brain-pill">{run.tier} · {run.neuronsUsed}n</span>
                </div>
                <p className="brain-muted">{run.summary}</p>
                <p className="brain-mono">
                  promoted {run.memoriesPromoted} · merged {run.memoriesMerged} · decayed {run.memoriesDecayed} · traits +{run.traitsApplied.length} / rejected {run.traitsRejected.length}
                </p>
              </div>
            ))}
          </div>
        ) : <p className="brain-empty">No sleep consolidations recorded yet.</p>}
      </section>

      {/* 5. RESEARCH, SKILLS, PROJECTS & VERIFIED GITHUB DEPLOYMENTS */}
      <section className="brain-card brain-card-wide">
        <h2>
          <span>Research, skills, tools &amp; verified GitHub deployments</span>
          <span className="brain-mono">{skills.length} skills · {creativeProjects.length} projects · {deployments.length} live</span>
        </h2>
        {unapplied?.triggered && (
          <div className="brain-item">
            <div className="brain-item-head">
              <strong>Unapplied research signal</strong>
              <span className="brain-pill warn">{unapplied.unappliedCount} topics unapplied</span>
            </div>
            <p className="brain-muted">{unapplied.message}</p>
          </div>
        )}
        <div className="brain-sheet-cols">
          <div className="brain-list">
            <h3>Demonstrated skills</h3>
            {skills.length ? skills.map(s => (
              <div className="brain-item" key={s.id}>
                <div className="brain-item-head">
                  <strong>{s.skillName}</strong>
                  <span className="brain-pill self">Lv {s.proficiency}/5 {s.verified ? '· verified' : ''}</span>
                </div>
                <p className="brain-mono">{s.domain} · {s.evidenceCount} evidence{s.artifactCommit ? ` · ${s.artifactCommit.slice(0, 7)}` : ''}</p>
              </div>
            )) : <p className="brain-empty">No demonstrated skills recorded yet.</p>}
          </div>

          <div className="brain-list">
            <h3>Multi-session projects &amp; tools</h3>
            {creativeProjects.length ? creativeProjects.map(p => (
              <div className="brain-item" key={p.id}>
                <div className="brain-item-head">
                  <strong>{p.title}</strong>
                  <span className="brain-pill">{p.status}</span>
                </div>
                {p.goal && <p className="brain-muted">{p.goal}</p>}
              </div>
            )) : <p className="brain-empty">No multi-session creative projects yet.</p>}
            {tools.map(tool => (
              <div className="brain-item" key={tool.id}>
                <div className="brain-item-head">
                  <strong>Tool: {tool.name}</strong>
                  <span className="brain-pill self">v{tool.version} · CI {tool.ciStatus}</span>
                </div>
                <p className="brain-mono">{tool.entrypoint} · commit {tool.repoCommit.slice(0, 7)}</p>
              </div>
            ))}
          </div>

          <div className="brain-list">
            <h3>Verified sandboxed deployments</h3>
            {deployments.length ? deployments.map(d => (
              <div className="brain-item" key={d.id}>
                <div className="brain-item-head">
                  <strong>{d.projectId}</strong>
                  <span className="brain-pill self">v{d.version} · {d.kind}</span>
                </div>
                <p className="brain-mono">commit {d.repoCommit.slice(0, 7)} · sandbox=&quot;{d.sandboxPolicy}&quot;</p>
              </div>
            )) : <p className="brain-empty">No verified GitHub deployments yet.</p>}
          </div>
        </div>
      </section>
    </div>
  );

  if (!standalone) return <div className="phone-page">{content}</div>;

  return (
    <div className="brain-shell">
      <div className="brain-container">
        <header className="brain-header">
          <div>
            <h1>Rocky’s Brain</h1>
            <p className="brain-subtitle">Live read-only view of Rocky’s persistent cognitive state, evolving character sheet, and verified creations. Zero AI inference on read.</p>
          </div>
          <a className="brain-back" href="/">← Back to Rocky Land</a>
        </header>
        {content}
      </div>
    </div>
  );
}
