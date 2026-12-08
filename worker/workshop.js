import { roll } from './life.js';

const schema=`CREATE TABLE IF NOT EXISTS rocky_workshop (
  slot INTEGER PRIMARY KEY REFERENCES ticks(slot), type TEXT NOT NULL,
  topic TEXT NOT NULL, title TEXT NOT NULL, note TEXT NOT NULL, source TEXT, created_at TEXT NOT NULL
)`;
const missing=error=>/no such table.*rocky_workshop/i.test(error?.message ?? '');
export const formats=['trail','memory','zine'];
const names={trail:'Trail game',memory:'Memory game',zine:'Zine'};
const suffix={trail:['An Evening Trail','Lantern Route','After the Last Light'],memory:['Fragments','A Bit of a Memory','Pocket Archive'],zine:['Field Notes','Things I Kept','Notes at Closing Time']};
const clean=(value,max)=>String(value ?? '').replace(/[\s\u0000-\u001f]+/g,' ').trim().slice(0,max);
const wiki=value=>{
  try { const url=new URL(value); return url.origin==='https://en.wikipedia.org' && url.pathname.startsWith('/wiki/') ? url.href : null; }
  catch { return null; }
};
const escape=value=>String(value ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

export async function workshopRows(db, slot=null) {
  try {
    if(slot!==null) return await db.prepare('SELECT * FROM rocky_workshop WHERE slot=?').bind(slot).first();
    return (await db.prepare('SELECT * FROM rocky_workshop ORDER BY slot DESC LIMIT 30').all()).results ?? [];
  } catch(error) {
    if(!missing(error)) throw error;
    return slot===null ? [] : null;
  }
}

export async function makeProject(db, state, profile, free, date, voice) {
  await db.prepare(schema).run();
  const recent=await workshopRows(db);
  if(recent[0] && state.slot-recent[0].slot<8) return null;
  const hobby=free?.hobby?.evidence;
  const remembered=state.life.favorite;
  const current=profile?.deepDive?.current;
  const fascination=current?.topic ? {title:current.topic,url:current.url} : null;
  const activity=state.life.journal.at(-1);
  const ward=activity ? {title:activity.where} : {title:'Neon Ward'};
  const candidates=[hobby,remembered,fascination,ward].filter(Boolean);
  const unused=candidates.filter(candidate=>!recent.slice(0,2).some(item=>item.topic===candidate.title));
  const choices=unused.length ? unused : candidates;
  const subject=choices[Math.floor(roll(state.slot,243)*choices.length)];
  const topic=clean(subject?.title,88) || 'Neon Ward';
  const oldIdea=state.life.idea;
  const idea=voice?.idea ? {type:voice.idea,title:voice.title,design:voice.design} :
    oldIdea && state.slot-oldIdea.at<14 ? oldIdea : null;
  const proposed=formats.includes(idea?.type) ? idea.type : null;
  const options=[proposed,...formats.filter(type=>type!==proposed)].filter(Boolean);
  const next=options.filter(type=>!recent.slice(0,3).some(item=>item.type===type && item.topic===topic));
  const type=next.includes(proposed) ? proposed : (next.length ? next : formats)[Math.floor(roll(state.slot,245)*(next.length||formats.length))];
  const proposal=type===proposed ? clean(idea.title,85) : '';
  const previous=recent.filter(item=>item.topic===topic && item.type===type).length;
  const title=proposal && !recent.some(item=>item.title===proposal) ? proposal :
    topic+' · '+suffix[type][previous%3]+(previous>2 ? ' '+(previous+1) : '');
  const detail=type==='trail' ? 'I wanted to make a place you could get lost in for a minute. I left lights where I’d want to find my way back.'
    : type==='memory' ? 'I tried making a game about noticing the little things before they disappear.'
    : 'I wanted to keep a bit of what caught my attention, right next to the things I’m still wondering about.';
  const project={slot:state.slot,type,title,topic,note:clean(type===proposed ? idea?.design : null,240) || detail,source:wiki(subject?.url),created_at:date};
  const statement=db.prepare('INSERT INTO rocky_workshop VALUES (?,?,?,?,?,?,?)').bind(project.slot,type,topic,title,project.note,project.source,date);
  return {project,statement};
}

export function publicProject(row) {
  const file='/media/workshop/'+row.slot+'.html';
  return {slot:row.slot,type:row.type,format:names[row.type],title:row.title,topic:row.topic,note:row.note,source:row.source,date:row.created_at,
    play:file,download:file+'?download=1',path:'projects/'+row.slot+'.html'};
}

// One self-contained file can run in a sandbox or be downloaded and opened directly. Only game rules are executed.
const css=`
  *{box-sizing:border-box}body{margin:0;background:#111221;color:#f5ede9;font:16px/1.55 system-ui}
  main{width:min(100% - 32px,650px);margin:7vh auto}small{color:#8ce4db;letter-spacing:.12em}
  h1{font-size:clamp(32px,8vw,64px);letter-spacing:-.07em;line-height:.98;margin:14px 0 20px}
  p{color:#d6c3da}button{font:inherit;background:#2a2540;color:#fff7ec;border:1px solid #6b597f;border-radius:8px;padding:8px;cursor:pointer}
  a{color:#93e3db}button:hover,button:focus-visible{border-color:#aef5e9}#board{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:18px 0}
  #board button{min-height:60px;font-size:clamp(17px,5vw,36px)}#board .lit{background:#255452;color:#c8fff3}#board .stone{background:#45405a}#board .quiet{color:#8c83aa}
  figure{margin:21px 0;background:#242340;border-radius:10px;overflow:hidden}svg{display:block;width:100%}
`;
const program=`
  const root=document.querySelector('main'), board=document.querySelector('#board'), status=document.querySelector('#status');
  const seed=Number(root.dataset.seed), type=root.dataset.type;
  const shuffle=(values,salt)=>values.map((v,i)=>[v,Math.sin((i+1)*91.131+seed*1.37+salt)]).sort((a,b)=>a[1]-b[1]).map(([v])=>v);
  let opened=[],matched=[],locked=false, moves=0;
  const cards=shuffle(['✹','◇','◐','▧','✹','◇','◐','▧','♧','✥','♧','✥'],1);
  const routes=[[0,1,5,6,10,11,15],[0,4,8,9,13,14,15],[0,1,2,6,10,14,15],[0,4,5,9,10,11,15]];
  const mirror=seed%2===0;
  const route=shuffle(routes,9)[0].map(i=>mirror ? 15-i : i);
  const stones=Array.from({length:16},(_,i)=>i).filter(i=>!route.includes(i));
  const rocks=new Set(shuffle(stones,2).slice(0,5));
  let point=route[0], found=0;
  const lights=[route[2],route[4],route[6]];
  function paint(){
    if(type==='memory'){
      [...board.children].forEach((b,i)=>{
        const shown=matched.includes(i)||opened.includes(i);
        b.textContent=shown?cards[i]:'·';
        b.className=matched.includes(i)?'lit':'';
        b.setAttribute('aria-label',shown?cards[i]:'Card '+(i+1));
      });
      status.textContent=matched.length===cards.length?'You kept every pair. '+moves+' tries.':(matched.length/2)+' of '+(cards.length/2)+' pairs';
      return;
    }
    [...board.children].forEach((b,i)=>{
      b.textContent=i===point?'●':rocks.has(i)?'▧':lights.includes(i)?'✹':'·';
      b.className=i===point?'lit':rocks.has(i)?'stone':'quiet';
      b.setAttribute('aria-label',(i===point?'You, ':rocks.has(i)?'Rock, ':lights.includes(i)?'Lantern, ':'Path, ')+'row '+(1+Math.floor(i/4))+', column '+(i%4+1));
    });
    status.textContent=found===lights.length?'You lit the whole trail.':found+' of '+lights.length+' lanterns lit';
  }
  function choose(i){
    if(type==='trail'){
      if(rocks.has(i)||Math.abs(i%4-point%4)+Math.abs(Math.floor(i/4)-Math.floor(point/4))!==1)return;
      point=i;
      if(i===lights[found])found++;
      paint();return;
    }
    if(locked||opened.includes(i)||matched.includes(i))return;
    opened.push(i);
    paint();
    if(opened.length<2)return;
    moves++;
    const [a,b]=opened;
    if(cards[a]===cards[b]){matched.push(a,b);opened=[];paint();}
    else {locked=true;setTimeout(()=>{opened=[];locked=false;paint();},780);}
  }
  for(let i=0;i<(type==='memory'?cards.length:16);i++){
    const button=document.createElement('button');
    button.type='button';
    button.addEventListener('click',()=>choose(i));
    board.append(button);
  }
  paint();
`;

export function projectHtml(item) {
  const {slot,type,topic,title,note,source}=item;
  const hue=195+Math.round(roll(slot,249)*105);
  const zine=`<figure><svg viewBox="0 0 600 270" role="img" aria-label="An abstract landscape at dusk">
    <rect width="600" height="270" fill="hsl(${hue} 37% 24%)"/><circle cx="${340+slot%147}" cy="72" r="38" fill="#f6b689"/>
    <path fill="hsl(${hue} 33% 14%)" d="M0 182l114-82 82 45 110-58 111 68 80-34 103 48v101H0z"/>
    ${Array.from({length:16},(_,i)=>`<path d="M${Math.floor(roll(slot,290+i)*510)} ${180+i*5}h${30+i*2}" stroke="#8bc6c8" opacity="${.12+(i%5)*.11}"/>`).join('')}
    </svg></figure><h2>In the margins</h2><p>I wonder which part of this I’d remember if I came back to it a year from now.</p>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escape(title)}</title><style>${css}</style>
    <main data-type="${type}" data-seed="${Number(slot)}"><small>ROCKY’S WORKSHOP · ${names[type].toUpperCase()}</small>
    <h1>${escape(title)}</h1><p>${escape(note)}</p><p>Inspired by ${escape(topic)}.${source ? ' <a href="'+escape(source)+'" target="_blank" rel="noopener noreferrer">What I read</a>' : ''}</p>
    ${type==='zine' ? zine : `<p>${type==='memory'?'Turn over the cards and match them in pairs.':'Move one square at a time. Find the three lanterns in order.'}</p><div id="board"></div><p id="status" aria-live="polite"></p><script>${program}</script>`}
    </main></html>`;
}
