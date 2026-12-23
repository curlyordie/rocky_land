import { BrainView } from './brain-view.jsx';
import { cafeProfiles, cafeRelationship, cafeThreads } from './after-hours.js';
import cafePortraits from './assets/after-hours-portraits.webp';
import { ProjectVisit } from './project-visit.jsx';
import { currentWardSlot, mothPrint, wardRecap } from './ward-life.js';
import { venueResources } from './venue-resources.js';
import { celebrations } from './seasons.js';
import { wishbookNote } from './wishbook-note.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight, BatteryMedium, Bone, ChevronLeft, ChevronRight, Droplet, Frown, Heart, Lightbulb, Meh, MessageSquare, MessagesSquare,
  GraduationCap, Moon, Smile, Sparkles, Hammer, Utensils, X, Zap
} from 'lucide-react';
import { InterestsView } from './interests-view.jsx';
import { StudioView } from './studio-view.jsx';
import { OwnerView } from './owner-view.jsx';
import { CityPlanView } from './city-plan-view.jsx';
import { JournalView } from './journal-view.jsx';
import { LearningView } from './learning-view.jsx';
import { RockyChat } from './rocky-chat.jsx';
import { StatusBubble } from './bubble.jsx';
import { pressingNeeds } from './status.js';
import { pet, placeOf, rocky } from './world-config.js';
import rockyPortrait from './assets/rocky-portrait.webp';

// The phone is only ever a window onto Rocky's life. Nothing on it can tell him or Ricky what to do.
export const apps = [
  { id:'learning', label:'Learning', icon:GraduationCap, tint:'#ffd08a', detail:'Research, takeaways and how he’s changed' },
  { id:'in-progress', label:'What’s Next', icon:Hammer, tint:'#ffbf85', detail:'Ideas, current work and where to see it' },
  { id:'wishlist', label:'Wishlist', icon:Heart, tint:'#f4b8a6', detail:'Things Rocky wants to add' },
  { id:'after-hours', label:'After Hours', icon:MessagesSquare, tint:'#a5edd3', detail:'His chats at Relay Net Café' }
];
const titles = { 'in-progress': 'What’s Next', brain: 'Rocky’s mind', mood: 'Mood', thoughts: 'Thoughts', learning: 'Learning', interests: 'Interests', hobbies: 'Hobbies', ricky: pet.name, talk: 'Talk', studio: 'Studio', city: 'City', journal: 'Journal', 'after-hours': 'After Hours', wishlist: 'Wishlist', owner: 'Owner controls' };
// Old page addresses still open the right page of the phone.
export const pageFromPath = pathname => {
  const key = pathname.replace(/\/$/, '').slice(1);
  if (Object.hasOwn(titles,key)) return key;
  const aliases={activity:'in-progress',diary:'journal',research:'learning',gallery:'studio'};
  return Object.hasOwn(aliases,key) ? aliases[key] : null;
};

const moodIcons = { Happy: Smile, Proud: Smile, Motivated: Zap, Curious: Lightbulb, Sad: Frown, Uneasy: Meh, Settled: Smile, Exhausted: BatteryMedium, Tired: BatteryMedium, Thirsty: Droplet, Hungry: Utensils, Lonely: Heart, Asleep: Moon };
const moodWords = { Happy: 'Happy', Proud: 'Proud', Motivated: 'Fired up', Curious: 'Curious', Sad: 'Low', Uneasy: 'Uneasy', Settled: 'Settled' };
const needWords = { water: 'Thirsty', food: 'Hungry', sleep: 'Exhausted', company: 'Lonely' };

// The chip: asleep first, then whatever need is nagging him most (from the simulation's own needs), then his mood.
// "Settled" only shows when nothing is low and nothing is felt strongly.
export function moodChip(state) {
  if (!state) return 'Settled';
  if (state.asleep) return 'Asleep';
  const need = pressingNeeds(state).rocky;
  if (need) return needWords[need.kind] ?? 'Settled';
  const mood = state.life?.mood;
  if (mood?.strength > 0 && mood.kind !== 'Settled') return moodWords[mood.kind] ?? mood.kind;
  if (state.energy < 50) return 'Tired';
  return 'Settled';
}

// A single line about how he is, from his real mood (and what is behind it).
export function feeling(state) {
  if (!state) return 'Rocky is getting his day started.';
  if (state.asleep) return 'Asleep. Mumbles if you poke him.';
  const mood = state.life?.mood;
  if (mood?.strength > 0 && mood.reason) return mood.reason;
  return state.disposition;
}

const clockText = value => new Date(value).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const agoText = value => {
  const seconds = Math.max(0, (Date.now() - Date.parse(value)) / 1000);
  if (seconds < 90) return 'just now';
  if (seconds < 3600) return Math.round(seconds / 60) + ' min ago';
  if (seconds < 86400) return Math.round(seconds / 3600) + ' h ago';
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

function Meter({ icon: Icon, label, value, tone }) {
  const level = Math.max(0, Math.min(100, Math.round(value ?? 0)));
  const state = level < 33 ? 'low' : level < 60 ? 'mid' : 'good';
  return <div className={`meter-row ${state}`} style={tone ? { '--tone': tone } : undefined}>
    <span className="meter-icon"><Icon size={16}/></span>
    <div className="meter-body"><span>{label}</span><div className="meter-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={level}><i style={{ width: level + '%' }}/></div></div>
    <b>{level}%</b>
  </div>;
}

function MoodPage({ state, rockyNow, rickyNow, activity }) {
  if (!state) return <p className="phone-empty">Rocky is waiting for his next visit.</p>;
  const kind = moodChip(state);
  const MoodIcon = moodIcons[kind] ?? Smile;
  return <div className="phone-page mood-page">
    <section className="mood-hero">
      <img src={rockyPortrait} alt="" width="64" height="64"/>
      <div>
        <span className="mood-chip"><MoodIcon size={14}/> {kind}</span>
        <p>{feeling(state)}</p>
      </div>
    </section>
    <section className="now-card" aria-label="What they are doing">
      <div><StatusBubble status={rockyNow} who="rocky"/><span><b>{rocky.name}</b>{rockyNow?.label}</span></div>
      <div><StatusBubble status={rickyNow} who="ricky"/><span><b>{pet.name}</b>{rickyNow?.label}</span></div>
    </section>
    {activity && <p className="mood-activity">{activity}</p>}
    <section className="meters" aria-label="Needs">
      <h3>Rocky</h3>
      <Meter icon={Droplet} label="Water" value={state.hydration}/>
      <Meter icon={Utensils} label="Food" value={state.fullness}/>
      <Meter icon={BatteryMedium} label="Energy" value={state.energy}/>
      {state.buzz >= 18 && <Meter icon={Sparkles} label="Buzzed" value={state.buzz} tone="#ffc36b"/>}
      <h3>{pet.name}</h3>
      <Meter icon={Bone} label="Food" value={state.ricky?.fullness}/>
      <Meter icon={Droplet} label="Water" value={state.ricky?.water}/>
      {state.pantry && <p className="pantry">{state.pantry.dogFood} scoops of kibble and {state.pantry.treats} treats in the cupboard.</p>}
    </section>
    {state.want && <p className="want"><Heart size={14}/> {state.want}</p>}
  </div>;
}

function ThoughtsPage({ state, reading, thought }) {
  const now = thought ?? state?.life?.thought;
  const life = state?.life;
  const changed = life?.turningPoints?.[0];
  if (!state) return <p className="phone-empty">Rocky is waiting for his next visit.</p>;
  return <div className="phone-page thoughts-page">
    {now ? <section className="thought-card">
      <span className="thought-where">{life.mood?.kind ?? 'Settled'}{now.where && ` · ${now.where}`}{life.thought?.at && now === life.thought && <time> · {agoText(life.thought.at)}</time>}</span>
      <blockquote>{now.text}</blockquote>
      <p>{now.activity}</p>
      {life.mood?.strength > 0 && life.mood.reason !== now.text && <p className="because">{life.mood.reason}</p>}
      {life.mood.source && <a href={life.mood.source} target="_blank" rel="noopener noreferrer">What he read <ArrowUpRight size={12}/></a>}
    </section> : <section className="thought-card"><blockquote>{state.view}</blockquote></section>}
    {!now && state.want && <p className="want"><Heart size={14}/> {state.want}</p>}
    {reading?.item && <section className="thought-card soft">
      <span className="thought-where">Reading</span>
      <p>{reading.item.title ?? reading.item.source?.split(' · ')[0]}</p>
      {reading.item.url && <a href={reading.item.url} target="_blank" rel="noopener noreferrer">{reading.item.fixture ? 'Library note' : reading.item.provider ?? 'Source'} <ArrowUpRight size={12}/></a>}
    </section>}
    {life?.opinions?.length>0 && life.opinions[0].text!==now?.text && <section className="thought-card soft">
      <span className="thought-where">What stuck with him</span>
      <p>{life.opinions[0].text}</p>
      <a href={life.opinions[0].url} target="_blank" rel="noopener noreferrer">{life.opinions[0].title} <ArrowUpRight size={12}/></a>
    </section>}
    {changed && <section className="thought-card soft">
        <span className="thought-where">What changed after talking with Ricky</span>
        <h3>{changed.title}</h3>
        <p>{changed.previous}</p>
        <blockquote>{changed.text}</blockquote>
    </section>}
    {life?.pursuits?.map(item => <section className="thought-card soft" key={item.at}>
      <span className="thought-where">{item.where}</span>
      <h3>{item.title}</h3>
      <blockquote>{item.result}</blockquote>
      <p>{item.reason}</p>
      {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">{item.subject} <ArrowUpRight size={12}/></a>}
    </section>)}
    {(Number.isFinite(life?.rockBookSeenAt) || Number.isFinite(life?.wishlist?.noteReadAt) || life?.seasonNotices?.length>0 || life?.weatherNotices?.length>0 || life?.ward?.editing) && <section className="thought-card soft">
      <span className="thought-where">Things Rocky noticed</span>
      {life.seasonNotices?.filter(item=>celebrations[item.id]).slice(0,2).map(item=><p key={item.at}>{celebrations[item.id].observation}</p>)}
      {life.weatherNotices?.slice(0,2).map(item=><p key={'weather'+item.at}>{item.observation}</p>)}
      {life.ward?.editing && <p>{life.ward.editing.text}</p>}
      {Number.isFinite(life.rockBookSeenAt) && <p>RockBook flyer outside Relay Net Café · {agoText(new Date(life.rockBookSeenAt*600000).toISOString())}</p>}
      {Number.isFinite(life.wishlist?.noteReadAt) && <p>Euan’s note inside the Wishbook · {agoText(new Date(life.wishlist.noteReadAt*600000).toISOString())}</p>}
    </section>}
    {life?.encounter && <section className="thought-card soft"><span className="thought-where">A familiar face</span><p>{life.encounter.text}</p></section>}
    {life?.favorite && <section className="thought-card soft"><span className="thought-where">Can’t stop thinking about</span><p>{life.favorite.title}</p></section>}
    {life?.traits && <section className="thought-card soft">
      <span className="thought-where">Personality</span>
      <dl className="life-traits">{Object.entries(life.traits).map(([trait, score]) => <div key={trait}><dt>{trait}</dt><dd><meter min={0} max={100} value={score} aria-label={trait}/></dd></div>)}</dl>
    </section>}
  </div>;
}

function WishReview({ wish }) {
  const [key,setKey]=useState('');
  const [notice,setNotice]=useState('');
  const [pending,setPending]=useState(false);
  const [saved,setSaved]=useState(false);
  async function review(choice) {
    setPending(true);
    setNotice('');
    try {
      const response=await fetch('/api/rocky/wishlist/decision',{method:'POST',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+key.trim()},
        body:JSON.stringify({id:wish.id,choice})});
      const data=await response.json();
      setNotice(response.ok ? 'Decision saved. Rocky will see it on his next visit.' : data.error);
      if (response.ok) { setKey(''); setSaved(true); }
    } catch {
      setNotice('The decision could not be saved. Try again.');
    } finally { setPending(false); }
  }
  return <section className="wish-review">
    {!saved && <>
      <label>Owner key<input type="password" value={key} onChange={event=>setKey(event.target.value)} autoComplete="off"/></label>
      <div><button type="button" disabled={pending || !key.trim()} onClick={()=>review('approve')}>Approve</button>
        <button type="button" disabled={pending || !key.trim()} onClick={()=>review('decline')}>Decline</button></div>
    </>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
const wishStatuses={exploring:'Thinking it through',ready:'Ready for your decision',accepted:'Approved · waiting to start',building:'Building',added:'Added to the ward',declined:'Declined',parked:'Set aside'};
function WishlistPage({ list, lake }) {
  if (!list) return <p className="phone-empty">Rocky hasn’t found the Wishbook at home yet.</p>;
  const wish=list.active?.craft.kind==='graffiti' ? null : list.active;
  const sketches=list.sketches.filter(item=>item.craft.kind!=='graffiti');
  return <div className="phone-page thoughts-page">
    <details className="thought-card soft" open={!wish}>
      <summary>Note inside the cover</summary>
      {wishbookNote.map(line => <p key={line}>{line}</p>)}
    </details>
    {wish ? <section className="thought-card">
      <span className="thought-where">{wishStatuses[wish.status]}</span>
      <h3>{wish.title}</h3>
      <p>{wish.craft.reason}</p>
      <p><strong>Task</strong> · Bring back one useful finding for the plan.</p>
      <blockquote>{wish.question}</blockquote>
      <p><strong>Reward</strong> · If you approve it, Rocky can add “{wish.title}” to the ward.</p>
      {wish.evidence && <p>{wish.evidence.text}{wish.evidence.place && <> · {wish.evidence.place}</>}</p>}
      {wish.evidence?.url && <a href={wish.evidence.url} target="_blank" rel="noopener noreferrer">What he read <ArrowUpRight size={12}/></a>}
      {wish.change && wish.evidence?.text!==wish.change && <p>{wish.change}</p>}
      {wish.status==='accepted' && <p>Rocky will pick this up on his next available visit.</p>}
      {wish.status==='building' && <p>{lake?.wishId===wish.id ? lake.result : 'Rocky is working through the build in stages.'}</p>}
      {wish.status==='ready' && <WishReview key={wish.id} wish={wish}/>}
    </section> : <p className="phone-empty">Rocky has room on his desk for his next idea.</p>}
    {sketches.length>0 && <section className="thought-card soft">
      <span className="thought-where">Sketches he’s set aside</span>
      <ul>{sketches.map(item=><li key={item.id}>{item.title}</li>)}</ul>
    </section>}
    {list.archive.length>0 && <section className="thought-card soft">
      <span className="thought-where">Past wishes</span>
      <ul>{list.archive.map(item=><li key={item.id}>{item.title} · {wishStatuses[item.status]}</li>)}</ul>
    </section>}
  </div>;
}

function CafeAvatar({name}) {
  if (name==='Rocky') return <img className="cafe-avatar" alt="" src={rockyPortrait}/>;
  return <span className={'cafe-avatar cafe-portrait '+cafeProfiles[name].portrait} aria-hidden="true"
    style={{backgroundImage:`url(${cafePortraits})`}}/>;
}

function CafeMessages({chat,name}) {
  return <div className="cafe-chat-lines">
    {chat.lines.map((line,i)=><div className={'cafe-message '+(line.who==='Rocky' ? 'outgoing' : '')} key={i}>
      <CafeAvatar name={line.who==='Rocky' ? 'Rocky' : name}/>
      <p className={'duo-line '+(line.who==='Rocky' ? 'rocky' : 'ricky')}><strong>{line.who}</strong> {line.text}</p>
    </div>)}
  </div>;
}

function CafeChatsPage({ room }) {
  const [selected,setSelected]=useState(null);
  if (!room) return <p className="phone-empty">Rocky hasn’t found After Hours at Relay Net Café yet.</p>;
  const contacts=cafeThreads(room);
  const threads=Object.entries(contacts).sort((a,b)=>b[1].exchanges[0].slot-a[1].exchanges[0].slot);
  const print=mothPrint(currentWardSlot());
  const profile=cafeProfiles[selected];
  const thread=contacts[selected];
  return <div className="phone-page cafe-page">
    {profile && thread ? <>
      <button type="button" className="phone-text-link cafe-back" onClick={()=>setSelected(null)}><ChevronLeft size={15}/> All messages</button>
      <header className="cafe-profile">
        <CafeAvatar name={selected}/>
        <div><h3>{selected}</h3><span>@{profile.handle}</span><p>{profile.bio}</p>
          <small>{cafeRelationship(thread.visits)}</small></div>
      </header>
      <div className="cafe-chat-lines" aria-label={`Conversation with ${selected}`}>
        {thread.exchanges.length>1 && <details className="cafe-session">
          <summary>Earlier messages</summary>
          {thread.exchanges.slice(1).reverse().map(chat=><div key={chat.slot}>
            <p className="cafe-message-date">{agoText(new Date(chat.slot*600000).toISOString())}</p>
            <CafeMessages chat={chat} name={selected}/>
          </div>)}
        </details>}
        <p className="cafe-message-date">{agoText(new Date(thread.exchanges[0].slot*600000).toISOString())}</p>
        <CafeMessages chat={thread.exchanges[0]} name={selected}/>
      </div>
    </> : <>
      <header className="cafe-inbox"><span>RockBook · Relay Net Café</span><h3>Messages</h3></header>
      {threads.length ? <ul className="cafe-contacts">
        {threads.map(([name,contact])=>{
          const latest=contact.exchanges[0];
          return <li key={name}><button type="button" onClick={()=>setSelected(name)}>
            <CafeAvatar name={name}/>
            <span className="cafe-contact-copy"><strong>{name}</strong><small>@{cafeProfiles[name].handle}</small>
              <span>{latest.lines.at(-1)?.text}</span></span>
            <ChevronRight size={15}/>
          </button></li>;
        })}
      </ul> : <p className="phone-empty">Rocky found the room. His first chat will appear here.</p>}
      <details className="thought-card soft phone-more">
        <summary>Noticeboard · Moth’s print</summary>
        <div className={'moth-proof proof-'+print.index} aria-hidden="true"><i/><i/><i/></div>
        <h3>{print.title}</h3><p>{print.detail}</p>
      </details>
    </>}
  </div>;
}

function RickyPage({ chats, fallback, dog, status, threads=[] }) {
  const items = chats?.length ? chats : fallback ? [{ id: 'now', at: fallback.at, place: fallback.where, lines: fallback.lines ?? [
    { who: 'rocky', text: fallback.rocky }, { who: 'ricky', text: fallback.ricky }, ...(fallback.after ? [{ who: 'rocky', text: fallback.after }] : [])] }] : [];
  const day = value => {
    const d = new Date(value), now = new Date();
    if (d.toDateString() === now.toDateString()) return 'Today';
    if (new Date(now - 86400000).toDateString() === d.toDateString()) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  };
  let last = '';
  return <div className="phone-page ricky-page">
    <section className="thought-card soft">
      <span className="thought-where">Right now</span><p>{status?.label ?? 'Getting started'}</p>
    </section>
    {dog?.archaeology?.digs?.length>0 && <section className="thought-card soft">
      <span className="thought-where">Ricky’s Finds</span>
      {dog.archaeology.digs.slice(-8).reverse().map(dig=><p key={dig.at}>
        <strong>{dig.relic?.title ?? 'Empty dig'}</strong> · {placeOf(dig.location)?.name ?? 'Out in the ward'}
      </p>)}
    </section>}
    {threads.filter(item=>!item.discussedAt).map(item=><section className="thought-card soft" key={item.id}>
      <span className="thought-where">{item.owner==='ricky' ? 'Ricky brought it up' : 'Rocky brought it up'}</span>
      <h3>{item.topic}</h3><p>{item.result?.text ?? item.reason}</p>
    </section>)}
    {dog?.project && <section className="thought-card soft">
      <span className="thought-where">What Ricky wants to find out</span><p>{dog.project.title}</p>
    </section>}
    {dog?.completed?.slice(0,3).map(item => <section className="thought-card soft" key={item.at}>
      <span className="thought-where">{item.title}</span><blockquote>{item.result}</blockquote>
    </section>)}
    {dog?.learned?.length > 0 && !dog?.completed?.length && <section className="thought-card soft">
      <span className="thought-where">What Ricky found</span><p>{dog.learned.at(-1).text}</p>
    </section>}
    {items.map(chat => {
      const heading = day(chat.at);
      const showDay = heading !== last;
      last = heading;
      return <React.Fragment key={chat.id}>
        {showDay && <h3 className="chat-day">{heading}</h3>}
        <article className="duo-chat">
          <header>{clockText(chat.at)}{chat.place && <> · {chat.place}</>}</header>
          {chat.lines.map((line, i) => <p key={i} className={'duo-line ' + line.who}>
            <strong>{line.who === 'ricky' ? pet.name : 'Rocky'}</strong> {line.text}
          </p>)}
        </article>
      </React.Fragment>;
    })}
  </div>;
}

function ProjectDetails({ project,onVisit }) {
  const {reason,inspiration,url,destination}=project;
  return <>
    <p><strong>Why</strong> · {reason || 'Rocky hasn’t recorded a reason yet.'}</p>
    {inspiration && <p><strong>Inspiration</strong> · {inspiration}</p>}
    <p><strong>Where it’s going</strong> · {destination || 'Rocky hasn’t picked a site yet.'}</p>
    <ProjectVisit visit={project.visit} onVisit={onVisit}/>
    {project.read && <a href={project.read} target="_blank" rel="noopener noreferrer">Read zine <ArrowUpRight size={12}/></a>}
    {url && <a href={url} target="_blank" rel="noopener noreferrer">Source <ArrowUpRight size={12}/></a>}
  </>;
}

function InProgressPage({ report,onVisit,state,recent,recap,returning,open }) {
  const { now, creation, walking, finished, projects=[] }=report ?? {};
  const authored=state?.life?.direction;
  const fieldwork=state?.life?.fieldwork;
  const fieldAt=fieldwork?.results.at(-1)?.at ?? -Infinity;
  const authoredAt=authored?.results.at(-1)?.at ?? -Infinity;
  const direction=authored?.next ? authored : fieldwork && (fieldwork.active || fieldAt>authoredAt) ? fieldwork : authored ?? fieldwork;
  const selfDirected=state?.life?.selfDirected;
  const intentions=state?.life?.intentions ?? [];
  const idea=state?.life?.idea;
  const wish=state?.life?.wishlist?.active;
  const plan=projects.find(item=>item.kind==='Planned');
  return <div className="phone-page thoughts-page">
    <section className="thought-card" aria-label="Plans and ideas">
      <span className="thought-where">What he’s thinking of doing</span>
      {selfDirected && direction && (direction.next || direction===fieldwork || !intentions.length) ? <>
        <h3>{direction.want}</h3>
        <p>{direction.why}</p>
        {direction.review && <p>{direction.review}</p>}
        {direction.next && <p>{direction.next}</p>}
        {direction.results.map(result=><div key={result.at}>
          <p>{result.text}</p>
          {result.link && <a href={result.link} target="_blank" rel="noopener noreferrer">Open work <ArrowUpRight size={12}/></a>}
          <ProjectVisit visit={result.visit} onVisit={onVisit}/>
        </div>)}
      </> : intentions.length ? intentions.map(item=><article key={item.id}>
        <h3>{item.subject}</h3>
        <p>{item.reason}</p>
        {item.next && <p>{item.next}</p>}
        {item.results.map(result=><div key={result.at}>
          <p>{result.text}</p>
          {result.link && <a href={result.link} target="_blank" rel="noopener noreferrer">Open prototype <ArrowUpRight size={12}/></a>}
          {result.destination && <ProjectVisit visit={{location:result.destination}} onVisit={onVisit}/>}
        </div>)}
        {item.status==='faded' && <p>Rocky let this idea go.</p>}
      </article>) : idea?.title ? <><h3>{idea.title}</h3>{idea.design && <p>{idea.design}</p>}</>
        : plan ? <><h3>{plan.title}</h3><ProjectDetails project={plan} onVisit={onVisit}/></>
        : <p>{state?.want ?? 'He hasn’t settled on anything yet.'}</p>}
      {wish && wish.craft.kind!=='graffiti' && <button type="button" className="phone-text-link" onClick={()=>open('wishlist')}>{wish.title} · {wishStatuses[wish.status]} <ChevronRight size={13}/></button>}
    </section>
    {state?.life?.personalProjects?.length>0 && <details className="thought-card soft phone-more">
      <summary>Project history</summary>
      {state.life.personalProjects.map(project=><article key={project.id}>
        <h3>{project.title}</h3>
        <p>{{active:'Ongoing',parked:'On hold',completed:'Completed',abandoned:'Set aside'}[project.status]} · {project.horizon}</p>
        <p>{project.why}</p>
        {project.steps.length>0 && <p>Next up · {project.steps[0]}</p>}
        {project.milestones.slice(-3).map(item=><p key={item.at}>
          {item.status==='failed' && <strong>Attempt failed · </strong>}{item.text}
          {item.link && <> <a href={item.link} target="_blank" rel="noopener noreferrer">Play it</a></>}
          {item.source && <> <a href={item.source} target="_blank" rel="noopener noreferrer">Source</a></>}
        </p>)}
      </article>)}
    </details>}
    <section className="thought-card" aria-label="Rocky right now" aria-live="polite">
      <span className="thought-where">Right now</span>
      <h3>{now?.label ?? 'Waiting for the next world update'}</h3>
      {now?.place && <p>{now.place}</p>}
      {creation ? <>
        {(walking || finished || !now?.label.includes(creation.title)) && <p><strong>{finished ? 'Worked on this visit' : walking ? 'On this visit' : creation.kind}</strong> · {creation.title}</p>}
        <ProjectDetails project={creation} onVisit={onVisit}/>
      </> : <>
        {now?.detail && <p>{now.detail}</p>}
        {now?.source && <a href={now.source} target="_blank" rel="noopener noreferrer">{now.sourceName ?? 'Source'} <ArrowUpRight size={12}/></a>}
      </>}
    </section>
    {recent && recent.title!==creation?.title && <article className="thought-card soft">
      <span className="thought-where">Last thing he made</span>
      <h3>{recent.title}</h3>{recent.place && <p>{recent.place}</p>}
      <ProjectVisit visit={recent.visit} onVisit={onVisit}/>
    </article>}
    {projects.filter(project=>idea?.title || project!==plan).map(project => <article className="thought-card soft" key={project.kind+project.title}>
      <span className="thought-where">{project.kind}</span>
      <h3>{project.title}</h3>
      <ProjectDetails project={project} onVisit={onVisit}/>
    </article>)}
    {(state?.life?.fieldworkReuse || state?.life?.fieldworkHistory?.length>0) && <details className="thought-card soft phone-more">
      <summary>What he found around the ward</summary>
      {state.life.fieldworkReuse && <div>
        <p>{state.life.fieldworkReuse.text}</p>
        <ProjectVisit visit={state.life.fieldworkReuse.visit} onVisit={onVisit}/>
      </div>}
      {state.life.fieldworkHistory?.map(project=>{
        const result=project.results.at(-1);
        return <div key={result?.at ?? project.want}>
          <h3>{project.want}</h3>
          {result && <><p>{result.text}</p><ProjectVisit visit={result.visit} onVisit={onVisit}/></>}
        </div>;
      })}
    </details>}
    <details className="thought-card soft phone-more">
      <summary>More from the ward</summary>
      {recap.length>0 && <div>
        <span className="thought-where">{returning ? 'Since you last visited' : 'Around the ward'}</span>
        {recap.map(item=><p key={item.at+item.text}>{item.text}</p>)}
      </div>}
      <div className="phone-extra-links">
        {[['brain','Rocky’s mind'],['studio','Studio'],['city','City and builds'],['ricky','Ricky’s finds and chats'],['journal','Journal'],['thoughts','Rocky’s thoughts'],['mood','Mood and needs'],['owner','Owner controls']].map(([id,label])=>
          <button key={id} type="button" className="phone-text-link" onClick={()=>open(id)}>{label} <ChevronRight size={13}/></button>)}
      </div>
    </details>
  </div>;
}

function Home({ state, rockyNow, open }) {
  return <div className="phone-home">
    {rockyNow && <section className="home-widget phone-at-home" aria-label="Right now">
      <StatusBubble status={rockyNow} who="rocky"/>
      <div><span>Right now</span><strong>{rockyNow.label}</strong></div>
    </section>}
    <ul className="phone-sections">{apps.map(({ id,label,icon:Icon,tint,detail })=>{
      const hint=id==='after-hours' && !state?.life?.cafeChat ? 'Rocky hasn’t discovered it yet'
        : id==='wishlist' && state?.life?.wishlist?.active?.status==='ready' && state.life.wishlist.active.craft.kind!=='graffiti' ? 'A wish is ready for your decision' : detail;
      return <li key={id}><button type="button" onClick={()=>open(id)} style={{'--tint':tint}}>
        <span className="phone-section-icon"><Icon size={20}/></span>
        <span><strong>{label}</strong><small>{hint}</small></span><ChevronRight size={15}/>
      </button></li>;
    })}</ul>
    <button type="button" className="phone-text-link phone-talk-link" onClick={()=>open('talk')}><MessageSquare size={15}/> Talk to Rocky</button>
  </div>;
}

// The phone: a popup over the game. page is null when closed, 'home' for the section list, otherwise an app id.
export function Phone({ page, setPage, onClose, snapshot, status, rockyNow, rickyNow, activity, reading, thought, progress, recent, onVisit, visitError }) {
  const ref = useRef(null);
  const state = snapshot?.resident;
  const [talked, setTalked] = useState(false);
  const [previousVisit]=useState(()=>{
    try {
      const saved=localStorage.getItem('rocky:ward:last-visit');
      return saved==null ? null : Number(saved);
    } catch { return null; }
  });
  const latestSlot=snapshot?.world?.slot;
  useEffect(()=>{
    if (!Number.isFinite(latestSlot)) return;
    function save() {
      try {
        const last=Number(localStorage.getItem('rocky:ward:last-visit')) || 0;
        if (latestSlot>last) localStorage.setItem('rocky:ward:last-visit',String(latestSlot));
      } catch { /* Works as a recent history when storage is unavailable. */ }
    }
    if(document.visibilityState==='visible') save();
    document.addEventListener('visibilitychange',save);
    return ()=>document.removeEventListener('visibilitychange',save);
  },[latestSlot]);
  const recap=page==='in-progress' ? wardRecap({snapshot,slot:latestSlot,since:previousVisit ?? latestSlot-144,
    featured:venueResources({theme:'gallery'},latestSlot).featured}) : [];
  const [time, setTime] = useState(() => new Date());
  const isOpen = page !== null;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);
  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => setTime(new Date()), 20000);
    return () => clearInterval(timer);
  }, [isOpen]);
  useEffect(() => { if (page === 'talk') setTalked(true); }, [page]);
  useEffect(() => { ref.current?.querySelector('.phone-body')?.scrollTo(0, 0); }, [page]);
  const title = page && page !== 'home' ? titles[page] : null;
  const connection = status === 'connected' ? (snapshot?.world ? 'online' : 'waiting') : 'connecting';

  const body = useMemo(() => {
    switch (page) {
      case 'mood': return <MoodPage state={state} rockyNow={rockyNow} rickyNow={rickyNow} activity={activity}/>;
      case 'thoughts': return <ThoughtsPage state={state} reading={reading} thought={thought}/>;
      case 'learning': return <LearningView artefacts={state?.life?.artefacts} life={state?.life} onDetails={setPage}/>;
      case 'interests': return <InterestsView section="interests" habits={state?.life?.habits}/>;
      case 'hobbies': return <InterestsView section="hobbies" habits={state?.life?.habits}/>;
      case 'wishlist': return <WishlistPage list={state?.life?.wishlist} lake={state?.life?.ward?.lake}/>;
      case 'after-hours': return <CafeChatsPage room={state?.life?.cafeChat}/>;
      case 'ricky': return <RickyPage chats={snapshot?.rickyChats} fallback={state?.life?.exchange} dog={state?.life?.dog} status={rickyNow} threads={state?.life?.companionThreads}/>;
      case 'in-progress': return <InProgressPage report={progress} onVisit={onVisit} state={state} recent={recent} recap={recap}
        returning={previousVisit!=null} open={setPage}/>;
      case 'studio': return <StudioView projects={snapshot?.workshop} releases={snapshot?.releases} installations={snapshot?.installations} onVisit={onVisit}/>;
      case 'owner': return <OwnerView/>;
      case 'brain': return <BrainView open={setPage}/>;
      case 'city': return <CityPlanView fieldBuilds={state?.life?.fieldBuilds} editing={state?.life?.ward?.editing} onVisit={onVisit}/>;
      case 'journal': return <JournalView snapshot={snapshot} status={status}/>;
      default: return null;
    }
  }, [page, state, snapshot, status, rockyNow, rickyNow, activity, reading, thought, progress, onVisit, recent, recap, previousVisit, setPage]);

  return <dialog ref={ref} className="phone-dialog" aria-label="Rocky’s phone"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === ref.current) onClose(); }}>
    {isOpen && <div className="phone">
      <div className="phone-status"><time>{time.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>
        <span className="phone-notch" aria-hidden="true"/>
        <span className={`phone-signal ${connection}`} title={`World ${connection}`}><i/><i/><i/></span></div>
      <header className="phone-bar">
        {title ? <button type="button" className="phone-back" onClick={() => setPage('home')} aria-label="Back to home screen"><ChevronLeft size={20}/></button> : <span className="phone-bar-gap"/>}
        <h2>{title ?? 'Rocky’s phone'}</h2>
        <button type="button" className="phone-close" onClick={onClose} aria-label="Close phone"><X size={18}/></button>
      </header>
      <div className="phone-body">
        {visitError && <p className="phone-empty" role="status">{visitError}</p>}
        {page === 'home' && <Home state={state} rockyNow={rockyNow} open={setPage}/>}
        {body}
        {talked && <div className="talk-page" hidden={page !== 'talk'}><RockyChat open={isOpen && page === 'talk'} embedded onClose={onClose}/></div>}
      </div>
      <button type="button" className="phone-home-bar" onClick={() => page === 'home' ? onClose() : setPage('home')} aria-label={page === 'home' ? 'Close phone' : 'Home'}><i/></button>
    </div>}
  </dialog>;
}
