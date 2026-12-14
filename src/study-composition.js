import { hashText } from './drawings.js';

export const studySubjects=['street','sculpture','waterfront','still life','abstract'];

const subjectPatterns=[
  ['sculpture',/sculpt|statue|installation|topiary|garden|plinth|ceramic/i],
  ['street',/perspectiv|architect|street|alley|arcade|station|roof|window|building|corridor|city|crossing/i],
  ['waterfront',/lake|shore|pier|boat|river|water|sea|harbou?r|reflections|sky over/i],
  ['still life',/cup|coffee|lamp|fruit|tea\b|book|notebook|desk|vase|instrument|ink\b/i]
];

export function studySubject(title,choice,prior) {
  return studySubjects.includes(choice) ? choice : prior ?? subjectPatterns.find(([,pattern])=>pattern.test(title))?.[0] ?? 'abstract';
}

const natural={
  street:['#20333c','#344753','#607d83','#eecb98','#c97652','#17212a','#9bb8ab','#f5dfa9'],
  sculpture:['#d4c7a3','#99a088','#536d56','#eee0bd','#c47a54','#273d38','#a7b18d','#f3d691'],
  waterfront:['#e0b69b','#a79aa4','#67658b','#fad697','#b46772','#273948','#8fadb0','#fff0be'],
  'still life':['#5b5754','#796a58','#a69478','#f0cd9f','#bd6552','#29252a','#9caa91','#fff1c8'],
  abstract:['#e4d4b0','#8d9c96','#32636c','#ecd79c','#b94c39','#252932','#9bb2a5','#f6e5bf']
};
const stylePalettes={
  bauhaus:['#e7d4ae','#c7b18d','#304b61','#e6ad53','#ba4d37','#262a32','#648781','#f6e9c9'],
  chiaroscuro:['#201a20','#34272b','#544039','#e0ac68','#89503b','#141419','#655855','#fbe2a8'],
  charcoal:['#ded7c8','#b8b0a4','#847e76','#eae3d5','#696560','#302f2e','#969087','#f7f1e4'],
  watercolor:['#eadcc5','#c5b9a5','#7f9392','#efd2a2','#b87d72','#435c61','#a5b4a4','#f8efd6'],
  ukiyo:['#efddbd','#c5ada4','#628897','#f1cc86','#bb5f4b','#253942','#91a991','#fff0c7']
};

const shape=(hex,...p)=>({c:0,hex,w:0,f:true,p});
const stroke=(hex,w,...p)=>({c:0,hex,w,p});
const box=(hex,x,y,w,h)=>shape(hex,[x,y],[x+w,y],[x+w,y+h],[x,y+h]);
const ellipse=(hex,x,y,rx,ry)=>shape(hex,...Array.from({length:24},(_,i)=>{
  const a=i*Math.PI/12;
  return [x+rx*Math.cos(a),y+ry*Math.sin(a)];
}));
const mix=(a,b,t)=>a+(b-a)*t;
const shade=(a,b,weight)=>{
  const rgb=[];
  for(let i=1;i<6;i+=2) rgb.push(Math.round(mix(parseInt(a.slice(i,i+2),16),parseInt(b.slice(i,i+2),16),weight)).toString(16).padStart(2,'0'));
  return '#'+rgb.join('');
};

function street(p,x,y,wide) {
  const [sky,wall,blue,glow,brick,dark,green,paper]=p;
  const q=(x0,y0,t)=>[mix(x0,x,t),mix(y0,y,t)];
  const forms=[
    box(sky,0,0,100,64),
    shape(shade(sky,paper,.44),[0,17],[16,18],[44,24],[71,21],[100,19],[100,40],[0,39]),
    shape(shade(sky,glow,.28),[30,11],[51,13],[59,16],[35,15]),
    shape(wall,[0,64],[100,64],q(100,64,.88),q(0,64,.88)),
    shape(blue,[0,3],q(0,3,.86),q(0,61,.86),[0,61]),
    shape(dark,[100,0],q(100,0,.88),q(100,63,.88),[100,63]),
    shape(brick,[0,9],q(0,9,.73),q(0,14,.73),[0,19]),
    shape(glow,[100,22],q(100,22,.67),q(100,28,.67),[100,33]),
    stroke(green,.45,[12,64],[x,y]),stroke(paper,.55,[82,64],[x,y])
  ];
  for(let i=0;i<6;i++){
    const t=i*.13;
    forms.push(shape(i%2 ? wall : dark,q(0,16,t),q(0,16,t+.04),q(0,61,t+.04),q(0,61,t)),
      shape(i%2 ? paper : glow,q(100,34,t),q(100,35,t+.055),q(100,50,t+.055),q(100,52,t)),
      shape(shade(blue,dark,.35),q(0,24,t+.045),q(0,24,t+.095),q(0,41,t+.095),q(0,42,t+.045)));
  }
  for(const offset of [-18,14,32]) forms.push(stroke(shade(wall,sky,.35),.26,[x+offset,64],[x,y]));
  const scale=wide ? .75 : 1.14;
  const head=ellipse(dark,x-4,y-6*scale,1.45*scale,1.5*scale);
  forms.push(head,shape(dark,[x-5.5,y-4*scale],[x-2.5,y-4*scale],[x-2,y+2*scale],[x-6,y+2*scale]),
    stroke(dark,.85,[x-5,y+scale],[x-5.8,y+5*scale]),stroke(dark,.85,[x-3,y+scale],[x-2.5,y+5*scale]));
  return forms;
}

function sculpture(p,x,y,wide) {
  const [sky,earth,leaf,sun,clay,dark,moss,cream]=p;
  const size=wide ? .78 : 1.13;
  const point=(dx,dy)=>[x+dx*size,y+dy*size];
  return [
    box(sky,0,0,100,64),
    shape(moss,[0,28],[13,23],[27,30],[41,22],[60,27],[78,22],[100,28],[100,64],[0,64]),
    shape(leaf,[0,37],[22,36],[45,41],[68,34],[100,36],[100,64],[0,64]),
    shape(earth,[0,64],[25,49],[48,44],[79,53],[100,64]),
    ellipse(shade(leaf,dark,.5),x+7,y+13,20*size,3.5),
    shape(dark,point(-15,10),point(8,9),point(14,6),point(14,11),point(7,15),point(-15,15)),
    shape(cream,point(-15,10),point(-8,6),point(14,6),point(8,10)),
    shape(shade(clay,dark,.48),point(-11,7),point(-12,-2),point(-7,-13),point(2,-18),point(8,-17),point(14,-10),
      point(14,-1),point(11,7),point(4,7),point(7,-2),point(5,-8),point(1,-10),point(-3,-7),point(-5,-1),point(-4,7)),
    shape(clay,point(-14,7),point(-15,-2),point(-10,-13),point(-1,-18),point(5,-17),point(11,-10),
      point(11,-1),point(8,7),point(1,7),point(4,-2),point(2,-8),point(-2,-10),point(-6,-7),point(-8,-1),point(-7,7)),
    shape(sun,point(5,6),point(5,-1),point(12,-7),point(16,-5),point(13,3),point(11,6)),
    shape(cream,point(5,-1),point(12,-7),point(16,-5),point(10,-1)),
    ...[9,15,22,81,89,94].flatMap((px,i)=>[
      stroke(leaf,.65,[px,63],[px+2,55-i%3],[px+1,49-i%2]),
      shape(i%2 ? moss : dark,[px+1,54],[px-2,49],[px-3,46],[px,47],[px+3,51])
    ])
  ];
}

function waterfront(p,x,y,wide,overcast) {
  const [sky,rose,ridge,light,ember,dark,water,paper]=p;
  const horizon=wide ? 32 : 26;
  const forms=[
    box(sky,0,0,100,64),
    ...(overcast ? [
      shape(shade(sky,paper,.45),[0,8],[16,7],[30,10],[51,9],[69,12],[100,10],[100,15],[68,17],[40,15],[19,16],[0,13]),
      shape(shade(sky,ridge,.23),[13,18],[33,16],[57,19],[83,15],[96,17],[100,21],[85,22],[47,22],[26,23]),
      shape(shade(sky,paper,.23),[0,26],[25,23],[41,25],[69,22],[100,24],[100,27],[64,26],[35,29],[0,29])
    ] : [ellipse(light,x,y-17,wide ? 4.5 : 6,wide ? 4.5 : 6)]),
    shape(rose,[0,horizon],[13,horizon-12],[31,horizon-6],[48,horizon-15],[64,horizon-4],[88,horizon-10],[100,horizon-6],[100,64],[0,64]),
    shape(ridge,[0,horizon+3],[21,horizon-4],[38,horizon+1],[55,horizon-5],[73,horizon+1],[88,horizon-3],[100,horizon+1],[100,64],[0,64]),
    box(water,0,horizon+4,100,60-horizon),
    shape(dark,[0,54],[13,55],[32,61],[41,64],[0,64]),
    shape(dark,[0,50],[14,49],[36,45],[39,46],[15,52],[0,54])
  ];
  for(let i=0;i<13;i++){
    const yy=horizon+5+i*(57-horizon)/13, offset=(i%2 ? -1 : 1)*(1+i*.42);
    const glint=overcast ? shade(water,paper,i%3===0 ? .35 : .22) : i%3 ? light : ember;
    const center=overcast ? x+(i%4-2)*8 : x;
    forms.push(stroke(glint,.45,[center+offset-i*.32,yy],[center+offset+1+i*.6,yy+.15]));
  }
  for(const px of [9,20,32]) forms.push(stroke(dark,.75,[px,53-px*.15],[px,57-px*.13]));
  forms.push(shape(ridge,[x-13,46],[x+4,46],[x+1,49],[x-9,49]),stroke(paper,.4,[x-11,46],[x+3,46]));
  return forms;
}

function stillLife(p,x,y,wide) {
  const [wall,table,bowl,glow,rust,dark,green,paper]=p;
  const scale=wide ? .78 : 1.1;
  const point=(dx,dy)=>[x+dx*scale,y+dy*scale];
  return [
    box(wall,0,0,100,64),shape(shade(wall,glow,.28),[0,0],[45,0],[100,53],[100,64],[0,64]),
    box(table,0,38,100,26),
    ellipse(shade(table,dark,.45),x+4,y+13,27*scale,4.3),
    shape(dark,point(-31,10),point(-15,7),point(-7,9),point(-18,14),point(-31,13)),
    shape(paper,point(-31,9),point(-15,6),point(-7,8),point(-18,12),point(-31,12)),
    ellipse(bowl,x+9*scale,y+2,10*scale,7*scale),
    ellipse(table,x+10*scale,y+2,6*scale,4*scale),
    shape(bowl,point(-13,-6),point(10,-6),point(8,9),point(3,12),point(-7,12),point(-11,9)),
    ellipse(glow,x-1.5*scale,y-6*scale,11.5*scale,3.9*scale),
    ellipse(dark,x-1.5*scale,y-6*scale,8*scale,2.2*scale),
    stroke(paper,.75,point(-10,-2),point(-8,8),point(-5,9)),
    ellipse(dark,x+24*scale,y+10*scale,7*scale,2),
    stroke(green,.8,point(24,9),point(24,-11)),
    shape(rust,point(17,-11),point(20,-22),point(28,-22),point(32,-11)),
    ellipse(glow,x+24.5*scale,y-11*scale,7.5*scale,1.2)
  ];
}

function abstract(p,x,y,wide) {
  const [paper,plane,blue,light,rust,dark,green,cream]=p;
  const size=wide ? 17 : 22;
  return [
    box(paper,0,0,100,64),
    shape(plane,[0,40],[100,13],[100,64],[0,64]),
    shape(dark,[17,56],[x-8,12],[x-4,14],[24,57]),
    shape(blue,[x-size,y+15],[x+7,y-size],[x+size,y+6],[x+2,y+20]),
    ellipse(light,x+5,y-4,size*.59,size*.59),
    shape(rust,[x-15,y+6],[x+21,y-5],[x+22,y+1],[x-9,y+14]),
    shape(green,[x+13,y+11],[x+35,y+2],[x+35,y+10],[x+13,y+18]),
    stroke(cream,.75,[x-4,y-9],[x+2,y-11],[x+10,y-5]),
    stroke(dark,1.1,[13,53],[40,53]), stroke(dark,.65,[20,56],[46,56])
  ];
}

const scenes={street,sculpture,waterfront,'still life':stillLife,abstract};
const framing={close:[49,34,false],open:[54,34,true],'off-center':[63,34,true]};

export const studyDetails={
  street:'The pavement edges and receding windows meet at a single point.',
  sculpture:'The space between the two forms is part of the sculpture.',
  waterfront:'The bright marks in the water sit under the light they reflect.',
  'still life':'The rim, handle and cast shadow describe the object from the same angle.',
  abstract:'The smaller forms counterbalance the central shape and leave part of the sheet open.'
};
const traits={
  bauhaus:'I built it out of flat, interlocking shapes.',
  chiaroscuro:'I saved the strongest light for one small area.',
  pointillism:'I used neighbouring colours to build up the lit edges.',
  charcoal:'I let fine hatching carry the dark edges.',
  watercolor:'I kept the brightest paper clear and layered pale washes around it.',
  ukiyo:'Overlapping flat shapes carry the depth.',
  impasto:'I worked thicker marks along the lit edges.'
};

function inside(mark,x,y) {
  let odd=false;
  const points=mark.p;
  for (let i=0,j=points.length-1;i<points.length;j=i++){
    const [ax,ay]=points[i],[bx,by]=points[j];
    if ((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax) odd=!odd;
  }
  return odd;
}

function surfaceMarks(marks,style,seed) {
  if (!['pointillism','impasto','charcoal'].includes(style)) return marks;
  let state=seed>>>0;
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const regions=marks.filter(mark=>mark.f).slice(1);
  const details=[];
  // Put the texture on visible foreground surfaces. A dab in the lake should never end up on the boat.
  for (let i=regions.length-1;i>=0 && details.length<68;i--) {
    const mark=regions[i], above=regions.slice(i+1);
    const xs=mark.p.map(([x])=>x),ys=mark.p.map(([,y])=>y);
    const [left,right,top,bottom]=[Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)];
    const samples=Math.min(42,Math.ceil((right-left)*(bottom-top)/30));
    const warm=shade(mark.hex,'#ffe7b3',.38),cool=shade(mark.hex,style==='charcoal' ? '#322e28' : '#6665a2',.4);
    for (let n=0;n<samples && details.length<68;n++) {
      const x=mix(left,right,random()),y=mix(top,bottom,random());
      if (!inside(mark,x,y) || above.some(other=>inside(other,x,y))) continue;
      const hex=n%3===0 ? warm : cool;
      const width=style==='pointillism' ? .52+random()*.65 : style==='impasto' ? .85 : .23;
      const dx=style==='pointillism' ? .14 : 1.2+random()*1.4;
      details.push(stroke(hex,width,[x,y],[x+dx,y+(style==='charcoal' ? -1 : .12)]));
    }
  }
  return [...marks,...details.slice(0,140-marks.length)];
}

export function composeStudy({title,scene,style,composition,seed}) {
  const hash=hashText(title+'|'+seed);
  const base=natural[scene];
  const overcast=/cloud|fog|rain|haze|overcast|storm/i.test(title);
  const chosen=stylePalettes[style]?.map((ink,i)=>shade(base[i],ink,style==='chiaroscuro' || style==='charcoal' ? .88 : .69)) ?? base;
  const palette=scene==='waterfront' && overcast ? chosen.map(ink=>shade(ink,'#8e9caa',.36)) : chosen;
  const [x,y,wide]=framing[composition] ?? framing.close;
  const marks=scenes[scene](palette,x+(hash%9-4)*.55,y+(hash%7-3)*.4,wide,overcast);
  const detail=scene==='waterfront' && overcast ? 'The cloud cover spreads the light across the water.' : studyDetails[scene];
  return {strokes:surfaceMarks(marks,style,hash),detail,method:traits[style]};
}
