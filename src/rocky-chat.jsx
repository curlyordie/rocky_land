import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, BookOpen, MessageSquare, Mic, Send, Volume2, X } from 'lucide-react';
import { chooseVoice, saveVoice, savedVoice, speak as speakAloud, voiceOptions } from './voice.js';

const modes = {
  disabled: 'Notebook mode · Live AI is off',
  policy_required: 'Notebook mode · AI account setup incomplete',
  binding_missing: 'Notebook mode · Workers AI binding missing',
  setup_required: 'Notebook mode · AI storage setup incomplete',
  initializing: 'Live AI starts with your first message',
  paused: 'Notebook mode · Live AI temporarily paused',
  ready: 'Live AI available',
  unavailable: 'Notebook status unavailable'
};
const whyNotLive = {
  visitor_limit: 'Live AI skipped: you’ve used today’s live chats. Notebook answer instead.',
  cooldown: 'Live AI skipped: that was too soon after the last message. Try again in a few seconds.',
  budget: 'Live AI skipped: today’s free AI budget is used up. Notebook answer instead.',
  error: 'Live AI hiccuped on that one, so this is a notebook answer. Try again.'
};
const suggestions = ['What did you learn today?', 'What are you thinking about?', 'How’s the dog?'];

// embedded: the chat lives inside the phone as a page instead of a dialog of its own.
export function RockyChat({ open, onClose, embedded = false }) {
  const dialog=useRef(null);
  const log=useRef(null);
  const input=useRef(null);
  const microphone=useRef(null);
  const pending=useRef(null);
  const [messages,setMessages]=useState([]);
  const [draft,setDraft]=useState('');
  const [status,setStatus]=useState(null);
  const [busy,setBusy]=useState(false);
  const [usedBrave,setUsedBrave]=useState(false);
  const [error,setError]=useState('');
  const [listening,setListening]=useState(false);
  const SpeechInput=window.SpeechRecognition || window.webkitSpeechRecognition;
  const speaker=window.speechSynthesis;
  const [voices,setVoices]=useState([]);
  const [voiceName,setVoiceName]=useState(savedVoice);

  useEffect(()=>{
    if(!speaker) return;
    const load=()=>setVoices(voiceOptions(speaker));
    load();
    speaker.addEventListener?.('voiceschanged',load);
    return ()=>speaker.removeEventListener?.('voiceschanged',load);
  },[speaker]);

  useEffect(()=>{
    if(!open) return;
    const sheet=dialog.current;
    if(!embedded) sheet.showModal();
    const controller=new AbortController();
    fetch('/api/chat',{signal:controller.signal,cache:'no-store'})
      .then(response=>{if(!response.ok) throw new Error(); return response.json();})
      .then(data=>setStatus(data.state))
      .catch(()=>{if(!controller.signal.aborted) setStatus('unavailable');});
    fetch('/api/chat?history=1',{signal:controller.signal,cache:'no-store'})
      .then(response=>response.ok ? response.json() : null)
      .then(data=>{
        if (controller.signal.aborted || !data?.turns?.length) return;
        setMessages(rows=>rows.length ? rows : data.turns.flatMap(turn=>[
          {role:'visitor',text:turn.message},
          {role:'rocky',text:turn.reply,mode:'memory'}
        ]));
      })
      .catch(()=>{});
    return ()=>{
      controller.abort();
      microphone.current?.abort();
      if(!embedded && sheet.open) sheet.close();
    };
  },[open,embedded]);
  useEffect(()=>()=>{ pending.current?.abort(); speaker?.cancel(); },[]);
  useEffect(()=>{
    if(open && log.current) log.current.scrollTop=log.current.scrollHeight;
  },[open,messages,busy]);

  async function send(message) {
    const clean=message.trim();
    if(!clean || pending.current) return;
    microphone.current?.stop();
    // The last few turns go with every message so Rocky answers what was just said in context.
    const history=messages.slice(-6).map(item=>({role:item.role,text:item.text.slice(0,220)}));
    const previous=[...messages].reverse().find(item=>item.role==='visitor')?.text ?? '';
    const controller=new AbortController();
    pending.current=controller;
    setMessages(rows=>[...rows.slice(-19),{role:'visitor',text:clean}]);
    setDraft('');
    setBusy(true);
    setError('');
    try {
      const response=await fetch('/api/chat',{
        method:'POST', headers:{'Content-Type':'application/json'}, signal:controller.signal,
        body:JSON.stringify({message:clean, context:previous.slice(0,160), history})
      });
      if(!response.ok) throw new Error();
      const result=await response.json();
      setMessages(rows=>[...rows,{role:'rocky',text:result.reply,source:result.source,sources:result.sources,mode:result.mode,searched:result.searched||result.mode==='web',steering:result.steering,why:result.why,saved:result.saved}]);
      if(result.providers?.includes('Brave Search')) setUsedBrave(true);
      if(result.mode==='live') setStatus('ready');
    } catch {
      if(!controller.signal.aborted) {
        setDraft(clean);
        setError('Rocky didn’t get that message. Try sending it again.');
      }
    } finally {
      if(!controller.signal.aborted) setBusy(false);
      pending.current=null;
    }
  }
  function listen() {
    if(!SpeechInput) return;
    if(listening) {
      microphone.current?.stop();
      return;
    }
    const inputVoice=new SpeechInput();
    microphone.current=inputVoice;
    inputVoice.lang=navigator.language || 'en';
    inputVoice.interimResults=false;
    inputVoice.onresult=event=>setDraft(event.results[0][0].transcript.slice(0,400));
    inputVoice.onerror=event=>{
      if(event.error!=='aborted') setError('Voice input didn’t work. You can type your question below.');
    };
    inputVoice.onend=()=>{
      microphone.current=null;
      setListening(false);
      input.current?.focus();
    };
    try {
      setError('');
      inputVoice.start();
      setListening(true);
    } catch {
      setError('Voice input didn’t start. You can type your question below.');
    }
  }
  function speak(text) {
    speakAloud(speaker,text,voiceName);
  }
  const autoVoice=voices.length ? chooseVoice(speaker,'')?.name : null;

  const Sheet=embedded ? 'section' : 'dialog';
  return <Sheet className={embedded ? 'chat-embedded' : 'chat-dialog'} ref={dialog} aria-labelledby="chat-title"
    {...(embedded ? {} : { onCancel:event=>{ event.preventDefault(); onClose(); } })}>
    <header className="chat-head">
      <div className="chat-symbol"><MessageSquare size={22}/></div>
      <div><h2 id="chat-title">Talk to Rocky</h2><p className={status==='ready' ? 'live-mode' : ''}>{status ? modes[status] : 'Checking connection…'}</p></div>
      {!embedded && <button type="button" className="icon-button" onClick={onClose} aria-label="Close chat"><X size={19}/></button>}
    </header>
    <div className="chat-log" role="log" aria-label="Conversation with Rocky" ref={log}>
      {!messages.length ? <div className="chat-intro">
        <p>Ask me what I’ve been reading around the ward.</p>
        <div>{suggestions.map(question=><button key={question} type="button" onClick={()=>send(question)}>{question}</button>)}</div>
      </div> : messages.map(({role,text,source,sources,mode,searched,steering,why,saved},i)=><div className={`chat-message ${role}`} key={i}>
        <span>{role==='visitor' ? 'You' : (mode==='memory' ? 'Rocky · Earlier chat' : mode==='live' ? 'Rocky · Live AI' : mode==='web' ? 'Rocky · Web search' : 'Rocky · Notebook')+(searched && mode==='live' ? ' + web' : '')}</span>
        <p>{text}</p>
        {saved && i===messages.length-1 && <p className="chat-steer">Saved to Rocky’s memory</p>}
        {(Array.isArray(steering)?steering:steering?[steering]:[]).map(item=><p className="chat-steer" key={item.kind+item.topic}>{item.kind==='avoid' ? 'Steering clear of ' : 'Will look into '}<strong>{item.topic}</strong>{item.reason ? ' · ' + item.reason : ''} · <a href="/interests">see Interests</a></p>)}
        {role==='rocky' && mode!=='live' && whyNotLive[why] && <p className="chat-steer chat-why">{whyNotLive[why]}</p>}
        {(source || (role==='rocky' && speaker)) && <div className="chat-source">
          {(sources?.length ? sources : source ? [source] : []).map(item=><a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer"><BookOpen size={13}/>{item.title}<ArrowUpRight size={12}/></a>)}
          {role==='rocky' && speaker && <button type="button" aria-label="Read reply aloud" onClick={()=>speak(text)}><Volume2 size={15}/></button>}
        </div>}
      </div>)}
      {busy && <p className="chat-pending">Rocky is looking through his notes…</p>}
    </div>
    {error && <p className="chat-error" role="alert">{error}</p>}
    {speaker && voices.length>1 && <label className="chat-voice"><Volume2 size={13}/>Rocky’s voice
      <select value={voices.some(voice=>voice.name===voiceName) ? voiceName : ''} onChange={event=>{
        setVoiceName(event.target.value);
        saveVoice(event.target.value);
        speakAloud(speaker,'Right. This is me now, is it? Fine. I can work with this.',event.target.value);
      }}>
        <option value="">Best available{autoVoice ? ` (${autoVoice})` : ''}</option>
        {voices.map(voice=><option key={voice.voiceURI || voice.name} value={voice.name}>{voice.name} · {voice.lang}</option>)}
      </select>
    </label>}
    <p className="chat-attribution">Web lookups: <a href="https://www.wikipedia.org/" target="_blank" rel="noopener noreferrer">Wikipedia</a> (CC BY-SA 4.0) and <a href="https://news.ycombinator.com/" target="_blank" rel="noopener noreferrer">Hacker News</a>{usedBrave && <> · <a href="https://brave.com/search/api/" target="_blank" rel="noopener noreferrer">Brave Search API</a></>}</p>
    <form className="chat-form" onSubmit={event=>{event.preventDefault(); send(draft);}}>
      {SpeechInput && <button type="button" className="chat-mic" aria-label={listening ? 'Stop listening' : 'Dictate message'}
        aria-pressed={listening} onClick={listen}><Mic size={18}/></button>}
      <input ref={input} maxLength={400} value={draft} onChange={event=>setDraft(event.target.value)}
        aria-label="Message Rocky" placeholder={listening ? 'Listening…' : 'Ask Rocky a question'} autoComplete="off"/>
      <button type="submit" aria-label="Send message" disabled={!draft.trim() || busy}><Send size={17}/></button>
    </form>
  </Sheet>;
}
