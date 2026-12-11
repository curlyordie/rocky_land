import { renderMedium } from './paint-media.js';
// Shapes and marks share the Chalk Wall's coordinates so a painting can be replayed and saved as a PNG.
const palettes = { dusk:11, ember:18, reed:25, violet:32, silver:39 };
const [ink,shadow,middle,mist,warm,light,cool]=[0,1,2,3,4,5,6];
const toTenth=n=>Math.round(n*10)/10;
const ellipse=(x,y,rx,ry,n=26)=>Array.from({length:n+1},(_,i)=>{
  const a=i/n*Math.PI*2;
  return [x+Math.cos(a)*rx,y+Math.sin(a)*ry];
});

function lake({fill,line,oval,rand,horizon,sun}) {
  oval(warm,sun,horizon-11,9,9);
  oval(light,sun,horizon-11,6.7,6.7);
  fill(mist,[[0,horizon],[0,horizon-5],[13,horizon-11],[22,horizon-8],[35,horizon-16],[57,horizon-3],[70,horizon-9],[78,horizon-11],[100,horizon-4],[100,horizon+2]]);
  fill(shadow,[[0,horizon+1],[0,horizon-1],[15,horizon-5],[27,horizon-2],[41,horizon-5],[53,horizon],[65,horizon-3],[83,horizon-6],[100,horizon-1],[100,horizon+2]]);
  fill(middle,[[0,horizon+1],[100,horizon+1],[100,64],[0,64]]);
  fill(shadow,[[0,55],[22,52],[43,56],[57,62],[72,63],[83,57],[100,55],[100,64],[0,64]]);
  for(let i=0;i<32;i++) {
    const y=horizon+2+rand()*(60-horizon), spread=(y-horizon)*.74;
    const x=i%3===0 ? sun+(rand()-.5)*(10+spread) : rand()*96;
    const width=1+rand()*(2+spread*.55);
    line(i%3===0 ? (i%2 ? warm : light) : (i%2 ? mist : cool),.12+(y-horizon)*.011,
      [[x-width,y],[x+width,y+(rand()-.5)*.5]]);
  }
}

function street({fill,line,rand,horizon,sun}) {
  const vanishing=sun;
  fill(ink,[[0,horizon],[100,horizon],[100,64],[0,64]]);
  fill(middle,[[vanishing-5,horizon],[vanishing+7,horizon],[96,64],[7,64]]);
  fill(shadow,[[vanishing-4,horizon],[vanishing+2,horizon],[36,64],[13,64]]);
  fill(shadow,[[0,3],[vanishing-22,14],[vanishing-8,horizon],[0,horizon+14]]);
  fill(ink,[[100,0],[vanishing+18,13],[vanishing+6,horizon],[100,horizon+16]]);
  fill(mist,[[0,3],[vanishing-22,14],[vanishing-22,horizon+3],[0,horizon+11]]);
  fill(middle,[[100,4],[vanishing+18,13],[vanishing+18,horizon+6],[100,horizon+16]]);
  for(let i=0;i<10;i++) {
    const x=4+(i%5)*(vanishing-22)/5, y=12+Math.floor(i/5)*11+x*.21;
    fill(i%3===0 ? warm : shadow,[[x,y],[x+3.7,y+.8],[x+3.7,y+4],[x,y+3.2]]);
    const right=97-(i%5)*(83-vanishing)/5;
    line(i%3===0 ? light : mist,.8,[[right-2,y],[right,y-.38]]);
  }
  const bx=vanishing-14;
  fill(ink,[[bx-5,horizon-11],[bx+3,horizon-10],[bx+3,horizon+1],[bx-5,horizon+4]]);
  line(warm,1.25,[[bx-4,horizon-8],[bx+1,horizon-7],[bx+1,horizon-3]]);
  line(light,.6,[[bx-4,horizon-6],[bx-4,horizon-3]]);
  for(let i=0;i<25;i++) {
    const y=horizon+3+rand()*(60-horizon), k=(y-horizon)/(64-horizon);
    const x=vanishing+(rand()-.5)*85*k;
    line(i%3===0 ? warm : i%4===0 ? light : mist,.18+rand()*.38,[[x,y],[x+rand()*9*k,y+.2]]);
  }
}

function room({fill,line,oval,rand,horizon,sun}) {
  const left=sun<52 ? 9 : 53;
  fill(shadow,[[0,0],[100,0],[100,horizon+6],[0,horizon-2]]);
  fill(ink,[[left,4],[left+36,4],[left+36,horizon-6],[left,horizon-6]]);
  fill(mist,[[left+2,6],[left+34,6],[left+34,horizon-8],[left+2,horizon-8]]);
  oval(light,left+24,12,4,4);
  fill(middle,[[left+2,horizon-15],[left+10,horizon-20],[left+17,horizon-17],[left+24,horizon-21],
    [left+34,horizon-17],[left+34,horizon-8],[left+2,horizon-8]]);
  line(ink,1,[[left+18,6],[left+18,horizon-8]]);
  fill(middle,[[0,horizon-1],[100,horizon+7],[100,64],[0,64]]);
  fill(mist,[[left,horizon],[left+20,horizon+2],[left+38,64],[Math.max(0,left-12),64]]);
  for(let i=0;i<18;i++) {
    const x=rand()*97, y=horizon+8+rand()*(53-horizon);
    line(i%3===0 ? shadow : mist,.21,[[x,y],[x+rand()*16,y+.5]]);
  }
}

function dream({fill,line,oval,rand,horizon,sun}) {
  oval(warm,sun,horizon-12,13,13);
  oval(middle,sun+5,horizon-15,12,12);
  fill(mist,[[0,48],[15,horizon],[33,horizon+5],[49,horizon-9],[68,horizon+3],[89,horizon-11],[100,horizon-7],[100,64],[0,64]]);
  fill(shadow,[[0,52],[17,48],[35,54],[60,42],[68,43],[86,58],[100,47],[100,64],[0,64]]);
  fill(ink,[[0,58],[22,61],[40,55],[55,58],[74,54],[100,59],[100,64],[0,64]]);
  for(let i=0;i<24;i++) {
    const x=rand()*100, y=rand()*horizon;
    line(i%4===0 ? light : cool,.22,[[x,y],[x+.35+rand()*1.4,y+.15]]);
  }
}

function boat({fill,line,oval}) {
  oval(shadow,0,1,22,1.8);
  fill(ink,[[-22,-7],[-15,-9],[12,-9],[23,-12],[17,-3],[12,0],[-13,0],[-19,-3]]);
  fill(mist,[[-17,-7],[17,-8],[13,-4],[-11,-3]]);
  fill(ink,[[-14,-6],[-2,-6],[-7,-4],[-12,-4]]);
  line(warm,1,[[-21,-7],[-10,-7],[8,-8],[22,-11]]);
  line(light,.27,[[-12,-1],[3,-1],[14,-2]]);
  line(warm,.6,[[-2,-8],[-17,5]]);
  fill(middle,[[-15,3],[-19,8],[-23,8],[-18,5]]);
  line(ink,1.1,[[5,-7],[24,1]]);
  line(light,.38,[[12,-4],[24,1]]);
  fill(warm,[[22,0],[27,1],[30,4],[26,4],[23,2]]);
  line(cool,.52,[[-21,5],[-29,5]]);
  line(cool,.34,[[9,3],[16,3]]);
}

function dog({fill,line,oval}) {
  const tan=46;
  oval(shadow,-1,.5,24,2.2);
  fill(ink,[[-20,-8],[-23,-10],[-27,-15],[-28,-18],[-26,-17],[-23,-13],[-18,-11],[-11,-13],
    [5,-12],[11,-14],[12,-19],[15,-23],[21,-23],[24,-18],[29,-17],[29,-14],[25,-12],[19,-12],[15,-8],[15,-1],
    [11,0],[9,-2],[10,-7],[-7,-7],[-13,-8],[-14,-1],[-19,0],[-20,-1],[-18,-6]]);
  fill(shadow,[[-19,-10],[-10,-12],[4,-11],[10,-13],[12,-11],[8,-8],[-12,-8]]);
  fill(tan,[[19,-17],[25,-17],[28,-16],[26,-13],[20,-13],[17,-12],[17,-15]]);
  fill(shadow,[[14,-20],[18,-19],[19,-14],[16,-10],[13,-11],[13,-16]]);
  fill(tan,[[10,-4],[15,-5],[15,-1],[12,0],[9,-2]]);
  fill(tan,[[-18,-4],[-14,-4],[-14,-1],[-18,0],[-20,-1]]);
  line(warm,.7,[[11,-13],[14,-10],[16,-10]]);
  oval(light,21,-18,.65,.62,9);
  oval(0,22.5,-19.5,.9,.4,9);
  oval(ink,28.4,-16,.9,1,12);
}

function cup({fill,line,oval}) {
  oval(shadow,0,2,19,3.7);
  oval(light,-1,0,15,2.9);
  oval(shadow,0,-.3,10,1.7);
  line(light,2,ellipse(9,-8,4.5,4.1,17));
  fill(warm,[[-11,-13],[10,-14],[9,-4],[5,-1],[-5,-1],[-9,-5]]);
  fill(light,[[-11,-13],[-6,-13],[-5,-5],[-2,-1],[-6,-2],[-9,-6]]);
  oval(light,-.5,-13,10.7,3);
  oval(ink,-.5,-13,8.6,2);
  line(warm,.4,[[-7,-13],[-3,-14],[3,-13.6]]);
  line(cool,.5,[[-1,-18],[-2,-21],[0,-24],[1,-28],[-1,-31]]);
  line(cool,.35,[[3,-18],[5,-22],[4,-24],[4,-26]]);
}

function lantern({fill,line,oval}) {
  oval(mist,0,-16,11,11);
  oval(warm,0,-16,8,8);
  fill(ink,[[-4,-25],[4,-25],[8,-21],[-8,-21]]);
  fill(light,[[-6,-20],[6,-20],[5,-11],[-5,-11]]);
  fill(warm,[[2,-20],[6,-20],[5,-11],[2,-11]]);
  line(ink,.8,[[-6,-20],[-5,-11],[5,-11],[6,-20]]);
  line(shadow,1.9,[[0,-10],[0,-.4]]);
  line(ink,1.3,[[-2,0],[5,0]]);
}

function blooms({fill,line,oval,rand}) {
  oval(shadow,-1,1,18,4);
  fill(ink,[[-9,-10],[9,-10],[6,0],[-6,0]]);
  fill(warm,[[-8,-9],[-1,-8],[-2,0],[-6,0]]);
  oval(middle,0,-10,9,2.1);
  for(let i=0;i<6;i++) {
    const x=(i-2.5)*5, y=-19-rand()*10;
    line(mist,.64,[[i-2,-10],[x*.65,y+5],[x,y]]);
    fill(cool,[[x*.66,y+5],[x*.66+5,y+3],[x*.66+8,y+3],[x*.66+4,y+6]]);
    oval(i%2===0 ? warm : light,x,y,3,2.8,14);
    oval(i%2===0 ? light : warm,x+.4,y+.2,.85,.8,10);
  }
}

function stones({fill,line,oval}) {
  oval(shadow,0,0,24,3);
  fill(ink,[[-18,-1],[-20,-10],[-18,-16],[-13,-19],[-9,-16],[-8,-10],[-9,-2]]);
  fill(middle,[[-18,-16],[-13,-19],[-13,-10],[-15,-6],[-15,-1],[-18,-1]]);
  fill(ink,[[-8,0],[-7,-15],[-2,-27],[2,-29],[7,-24],[9,-14],[8,0]]);
  fill(middle,[[-7,-15],[-2,-27],[2,-29],[3,-20],[1,-14],[2,-10],[-2,-8],[-3,0],[-8,0]]);
  fill(shadow,[[12,-2],[13,-12],[18,-18],[22,-14],[23,-3]]);
  line(mist,.7,[[-4,-15],[1,-17],[4,-17]]);
  line(mist,.54,[[-16,-10],[-13,-12],[-10,-11]]);
}

function moth({fill,line,oval}) {
  fill(warm,[[0,-10],[-8,-23],[-18,-26],[-22,-20],[-17,-12],[-8,-7],[-13,-5],[-11,-1],[-4,-1],[0,-7]]);
  fill(light,[[0,-10],[8,-23],[18,-26],[22,-20],[17,-12],[8,-7],[13,-5],[11,-1],[4,-1],[0,-7]]);
  fill(shadow,[[-6,-10],[-12,-19],[-17,-23],[-19,-20],[-16,-14],[-13,-13]]);
  fill(warm,[[6,-10],[12,-19],[17,-23],[19,-20],[16,-14],[13,-13]]);
  oval(ink,-.2,-11,1.8,6,14);
  line(ink,.5,[[-.8,-16],[-3,-20],[-6,-21]]);
  line(ink,.5,[[.8,-16],[3,-20],[6,-21]]);
  oval(light,-13,-16,1.8,1.5,12);
  oval(warm,13,-16,1.8,1.5,12);
}

function study({ fill, oval, sun }) {
  // An open ground for a close study or a composition made from Rocky’s own shapes.
  oval(shadow,sun,36,29,24);
  fill(mist,[[0,63],[100,51],[100,64],[0,64]]);
}

function sail({ fill, line }) {
  fill(ink,[[-24,-5],[25,-6],[18,0],[-17,0]]);
  fill(light,[[-2,-35],[-2,-8],[-22,-8]]);
  fill(warm,[[1,-29],[19,-10],[1,-8]]);
  line(ink,.85,[[0,0],[0,-36]]);
  line(mist,.6,[[-23,3],[17,3],[27,1]]);
}

function fern({ fill, line, rand }) {
  line(warm,.7,[[-18,0],[-8,-10],[7,-19],[23,-31]]);
  for (let i=0;i<8;i++) {
    const x=-16+i*5,y=-3-i*3.7;
    const reach=7+rand()*5-i*.42;
    fill(cool,[[x,y],[x-8,y-reach],[x-3,y-reach-2],[x+3,y-3]]);
    fill(light,[[x,y],[x+8,y+reach*.55],[x+12,y+reach*.34],[x+5,y-1]]);
  }
}

function skyline({ fill, line, rand }) {
  let x=-35;
  while (x<30) {
    const width=4+rand()*7;
    const top=-8-rand()*27;
    fill(rand()<.5 ? shadow : ink,[[x,0],[x,top],[x+width,top-3],[x+width,0]]);
    for(let y=top+4;y<-3;y+=5) line(warm,.52,[[x+2,y],[x+width-1,y]]);
    x+=width+1.8;
  }
  line(mist,.7,[[-36,0],[35,0]]);
}

const scenes={lake,street,room,dream,study};
const subjects={boat,dog,cup,lantern,blooms,stones,moth,sail,fern,skyline};
export const paintingChoices={
  scene:Object.keys(scenes),subject:[...Object.keys(subjects),'custom'],palette:Object.keys(palettes),
  framing:['wide','close','off-center']
};

export const paintInks=['ink','shadow','middle','mist','warm','light','cool'];

export function paintComposition({scene,subject,palette,framing,style,revision,seed,marks=[]}) {
  let n=seed>>>0;
  const rand=()=>{
    n=(Math.imul(n,1664525)+1013904223)>>>0;
    return n/4294967296;
  };
  const strokes=[];
  const start=palettes[palette];
  const mark=(c,w,p,f)=>strokes.push({c:c>6 ? c : start+c,w,p:p.map(pair=>pair.map(toTenth)),...(f ? {f:true} : {})});
  const fill=(c,p)=>mark(c,0,p,true);
  const line=(c,w,p)=>mark(c,w,p,false);
  const oval=(c,x,y,rx,ry,points)=>fill(c,ellipse(x,y,rx,ry,points));
  const side=rand()>.5 ? 1 : -1;
  const sun=50+side*(15+rand()*11);
  const horizon=framing==='close' ? 29 : 34+Math.floor(rand()*4);
  fill(middle,[[0,0],[100,0],[100,64],[0,64]]);
  if (scene!=='study') {
    fill(shadow,[[0,0],[100,0],[100,12],[83,14],[46,11],[7,15],[0,13]]);
    fill(mist,[[0,horizon-6],[26,horizon-8],[44,horizon-5],[80,horizon-9],[100,horizon-7],[100,horizon+3],[0,horizon+3]]);
    for(let i=0;i<10;i++) {
      const x=rand()*100,y=5+rand()*(horizon-10);
      line(i%4===0 ? cool : middle,.17+rand()*.19,[[x,y],[x+1+rand()*8,y-.2]]);
    }
  }
  scenes[scene]({fill,line,oval,rand,horizon,sun});
  const x=50-side*(framing==='off-center' ? 20 : 10);
  const y=framing==='close' ? 54 : 47;
  const zoom=framing==='close' ? 1.22 : framing==='wide' ? .76 : .96;
  const place=p=>p.map(([a,b])=>[x+a*zoom,y+b*zoom]);
  const detail={
    fill:(c,p)=>fill(c,place(p)),
    line:(c,w,p)=>line(c,w*zoom,place(p)),
    oval:(c,a,b,rx,ry,points)=>fill(c,place(ellipse(a,b,rx,ry,points))),
    rand
  };
  const foreground=strokes.length;
  for (const {color,points} of marks) fill(paintInks.indexOf(color),points);
  subjects[subject]?.(detail);

  if(style==='ukiyo') {
    const edge=side>0 ? 0 : 100;
    for(let i=0;i<9;i++) {
      const a=edge-side*i*1.7;
      line(ink,.7,[[a,64],[a+side*(1+rand()*7),54],[a+side*(2+rand()*13),47-rand()*8]]);
    }
  }
  if(style==='bauhaus') {
    for(let i=0;i<4;i++) {
      const u=x+side*(22+i*3.2);
      fill(i%3===0 ? light : warm,[[u,57],[u+1.2,57],[u+1.2,60],[u,60]]);
    }
  }
  const flecks=style==='pointillism' ? 37 : 17;
  for(let i=0;i<flecks;i++) {
    const a=2+rand()*96,b=2+rand()*60;
    const colour=i%7===0 ? light : i%2===0 ? cool : mist;
    const weight=style==='pointillism' ? .3+(b/64)*(.32+Math.min(revision,4)*.06) : .2;
    line(colour,weight,[[a,b],[a+(style==='pointillism' ? .03 : rand()*1.3),b+.04]]);
  }
  return renderMedium(style,strokes,{rand,start,x,y,side,horizon,sun,foreground}).slice(0,140);
}
