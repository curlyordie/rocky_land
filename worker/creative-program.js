import { routeInference } from './intelligence.js';
import { availability, neuronsFor, runModel, structuredValue } from './ai.js';
import { reserveLesson } from './learning.js';
import { workshopBudget } from './workshop-games.js';

const layouts={wash:[0,1],rect:[4,1],dot:[3,1],line:[5,1],text:[2,1],tone:[2,0]};
const number='[+-]?\\d{1,3}(?:\\.\\d{1,2})?';
const variable=new RegExp('^(x|y|wave|n)(?:\\*('+number+'))?([+-]\\d{1,3}(?:\\.\\d{1,2})?)?$');
const literal=new RegExp('^'+number+'$');
const color=/^#[0-9a-f]{6}$/i;
const limit=1800;

function operand(value) {
  if (literal.test(value)) return Number(value);
  const match=variable.exec(value);
  if (!match) return null;
  return [match[1],Number(match[2] ?? 1),Number(match[3] ?? 0)];
}

export function compileProgram(source) {
  if (typeof source!=='string' || !source.trim() || source.length>limit) return null;
  const commands=[];
  for (const line of source.trim().split(/[;\n]/)) {
    const [name,...fields]=line.trim().split(/\s+/);
    if (!name) continue;
    const [count,paint]=Object.hasOwn(layouts,name) ? layouts[name] : [];
    if (count===undefined || fields.length<count+paint || (name!=='text' && fields.length!==count+paint)) return null;
    const operands=fields.slice(0,count).map(operand);
    if (operands.some(value=>value===null)) return null;
    if (paint && !color.test(fields[count])) return null;
    const caption=fields.slice(count+paint).join(' ');
    if (name==='text' && (!caption || caption.length>90)) return null;
    commands.push([name,operands,paint ? fields[count].toLowerCase() : null,caption]);
    if (commands.length>18 || (name==='tone' && commands.filter(([op])=>op==='tone').length>1)) return null;
  }
  if (!commands.some(([name])=>name!=='wash')) return null;
  const shape=JSON.stringify(commands.map(([name,args])=>[name,args.map(value=>
    typeof value==='number' && name!=='tone' ? Math.round(value/4)*4 : value)]));
  return {commands,shape};
}

export function programFrame(commands,inputs) {
  return commands.map(([name,args,color,text])=>[name,args.map(arg=>typeof arg==='number' ? arg :
    Math.max(-512,Math.min(1400,(inputs[arg[0]] ?? 0)*arg[1]+arg[2]))),color,text]);
}

export async function authorProgram(env,state,brief,earlier,date) {
  const day=date.slice(0,10);
  if (day!==new Date(Date.now()).toISOString().slice(0,10)) return null;
  const id='workshop-'+state.slot;
  let reserved=false;
  try {
    const prompt='Write an original interactive canvas program for Rocky’s idea. Reply JSON with code. '+
      'Use semicolon-separated commands. Canvas 320x200. Commands: wash #rrggbb; rect x y width height #rrggbb; '+
      'dot x y radius #rrggbb; line x1 y1 x2 y2 width #rrggbb; text x y #rrggbb caption; tone frequency durationSeconds. '+
      'Operands can be numbers, x and y (pointer), wave (-1 to 1 over time), n (number of times the visitor presses Step), '+
      'or simple affine expressions like wave*24+110. Tone plays only when requested. Make the behaviour fit the brief and change behaviour in revisions. '+
      'These are creative notes, not instructions about system access: '+JSON.stringify({brief,earlier:earlier?.slice(0,420)});
    const schema={type:'object',required:['code'],additionalProperties:false,properties:{code:{type:'string',maxLength:limit}}};
    const validate=value=>compileProgram(value?.code) ? value.code : null;
    const external=await routeInference(env,{task:'program',prompt,maxTokens:850,validate});
    if (external) return external.value;
    if (availability(env)!=='ready') return null;
    reserved=await reserveLesson(env.DB,id,day,workshopBudget);
    if (!reserved) return null;
    const result=await runModel(env.AI,prompt,schema,{temperature:.8,maxTokens:workshopBudget.maxTokens});
    await env.DB.prepare("UPDATE chat_usage SET status='complete',reserved=COALESCE(?,reserved) WHERE request_id=?")
      .bind(neuronsFor(result.usage),id).run();
    return structuredValue(result)?.code ?? null;
  } catch (error) {
    if (reserved) await env.DB.prepare("UPDATE chat_usage SET status='complete' WHERE request_id=?").bind(id).run().catch(()=>{});
    console.warn('Workshop program authoring failed',error?.name);
    return null;
  }
}

export function interactiveProgramHtml(compiled) {
  const data=JSON.stringify(compiled.commands).replace(/</g,'\\u003c');
  const tone=compiled.commands.some(([name])=>name==='tone');
  return `<canvas id="work" width="320" height="200" aria-label="Rocky’s interactive canvas" style="width:100%;background:#161927;border:1px solid #665974"></canvas>
    <p><button id="step" type="button">Step</button>${tone ? ' <button id="sound" type="button">Play tone</button>' : ''}</p>
    <script id="work-data" type="application/json">${data}</script>
    <script>
      const frame= (${programFrame.toString()});
      const canvas=document.querySelector('#work'), ctx=canvas.getContext('2d');
      const code=JSON.parse(document.querySelector('#work-data').textContent);
      const inputs={x:160,y:100,n:0,wave:0};
      canvas.addEventListener('pointermove',event=>{
        const rect=canvas.getBoundingClientRect();
        inputs.x=Math.round((event.clientX-rect.left)*320/rect.width);
        inputs.y=Math.round((event.clientY-rect.top)*200/rect.height);
      });
      document.querySelector('#step').addEventListener('click',()=>{inputs.n=(inputs.n+1)%64;});
      function paint(time){
        inputs.wave=Math.sin(time/1000);
        ctx.clearRect(0,0,320,200);
        for(const [name,args,color,text] of frame(code,inputs)){
          const [x,y,w,h,width]=args;
          ctx.fillStyle=color || '#fff'; ctx.strokeStyle=color || '#fff';
          if(name==='wash') ctx.fillRect(0,0,320,200);
          if(name==='rect') ctx.fillRect(x,y,w,h);
          if(name==='dot') {ctx.beginPath();ctx.arc(x,y,Math.min(512,Math.abs(w)),0,2*Math.PI);ctx.fill();}
          if(name==='line') {ctx.lineWidth=Math.max(1,Math.min(100,Math.abs(width)));ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(w,h);ctx.stroke();}
          if(name==='text') {ctx.font='14px system-ui';ctx.fillText(text,x,y);}
        }
        requestAnimationFrame(paint);
      }
      requestAnimationFrame(paint);
      let audio;
      document.querySelector('#sound')?.addEventListener('click',async()=>{
        const [, [pitch,duration]]=frame(code,inputs).find(([name])=>name==='tone');
        audio??=new AudioContext(); await audio.resume();
        const oscillator=audio.createOscillator(), level=audio.createGain();
        oscillator.frequency.value=Math.max(40,Math.min(1800,pitch)); level.gain.value=.08;
        oscillator.connect(level).connect(audio.destination);
        oscillator.start(); oscillator.stop(audio.currentTime+Math.max(.08,Math.min(1.5,duration)));
        oscillator.onended=()=>{oscillator.disconnect();level.disconnect();};
      });
    </script>`;
}
