// The saved marks are rasterized by the same PNG renderer for each medium.
const box = (c,x,y,w,h) => ({c,w:0,f:true,p:[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]});
const stroke = (c,w,...p) => ({c,w,p});
const sheet = c => box(c,0,0,100,64);
const circle = (c,x,y,r) => ({c,w:0,f:true,p:Array.from({length:32},(_,i)=>[
  x+r*Math.cos(i*Math.PI/16),y+r*Math.sin(i*Math.PI/16)
])});
const inShape = (points,x,y) => {
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++) {
    const [ax,ay]=points[i], [bx,by]=points[j];
    if ((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside;
  }
  return inside;
};

export function renderMedium(style, strokes, { rand, start, x, y, side, horizon, sun, foreground }) {
  const fills=strokes.filter(mark=>mark.f);
  const tone=mark=>Math.min(6,Math.max(0,mark.c-start));
  const sample=(a,b)=>fills.findLast(mark=>inShape(mark.p,a,b)) ?? fills[0];

  if(style==='pointillism' || style==='charcoal' || style==='impasto') {
    const charcoal=style==='charcoal', oil=style==='impasto';
    const output=[sheet(charcoal || !oil ? 47 : start+1)];
    const featured=strokes.slice(foreground).filter(mark=>mark.f).slice(0,8);
    if (charcoal) {
      for (const mark of featured) {
        output.push({...mark,c:[50,50,49,48,49,47,48][tone(mark)]});
        if (tone(mark)<=1) output.push(stroke(51,.42,...mark.p,mark.p[0]));
      }
    } else if (oil) output.push(...fills.slice(1,6),...featured);
    for(let row=0;row<10;row++) for(let column=0;column<12;column++) {
      const a=column*8.35+3+(rand()-.5)*3.6, b=row*6.4+2.6+(rand()-.5)*3.2;
      const mark=sample(a,b), value=tone(mark);
      if(charcoal) {
        if(value===5 || value===3 && rand()<.62 || value===2 && rand()<.40) continue;
        const dark=[52,51,49,48,48,47,48][value];
        const drift=1+rand()*2;
        output.push(stroke(dark,.55+rand()*.9,[a-3,b+drift],[a+4,b-drift]));
      } else if(oil) {
        const edge=sample(Math.min(a+3,99),Math.min(b+2,63));
        const weight=2.4+rand()*4;
        const heading=b>horizon ? .25 : 2.6;
        output.push(stroke(rand()<.26 ? edge.c : mark.c,weight,[a-3,b+heading],[a+2+rand()*2,b-heading]));
      } else {
        const neighbor=sample(Math.min(a+4,99),b);
        const hue=rand()<.26 ? neighbor.c : mark.c;
        output.push(stroke(hue,3.5+rand()*2.7,[a,b],[a+.04,b+.03]));
      }
    }
    return output.slice(0,140);
  }
  if(style==='watercolor') {
    const wash=[57,58,53,54,55,56,49];
    const result=[sheet(47)];
    for(const mark of fills.slice(1)) {
      const cx=mark.p.reduce((total,[a])=>total+a,0)/mark.p.length;
      const cy=mark.p.reduce((total,[,b])=>total+b,0)/mark.p.length;
      result.push({...mark,c:59,p:mark.p.map(([a,b])=>[a+(a-cx)*.08,b+(b-cy)*.08])});
      result.push({...mark,c:wash[tone(mark)],p:mark.p.map(([a,b])=>[a+(rand()-.5)*.42,b+(rand()-.5)*.42])});
    }
    for(let i=0;i<21 && result.length<140;i++) {
      const a=rand()*100,b=rand()*64;
      result.push(stroke(wash[tone(sample(a,b))],.25+rand()*.34,[a,b],[a+rand()*3,b-.22]));
    }
    return result.slice(0,140);
  }
  if(style==='bauhaus') {
    const left=Math.max(4,Math.min(x-19,53));
    const geometry=strokes.slice(foreground).filter(mark=>mark.f).slice(0,6).map((mark,i)=>{
      const xs=mark.p.map(point=>point[0]), ys=mark.p.map(point=>point[1]);
      const x0=Math.min(...xs), y0=Math.min(...ys), width=Math.max(...xs)-x0, height=Math.max(...ys)-y0;
      const color=[60,52,47,62][i%4];
      return i%3===1 ? circle(color,x0+width/2,y0+height/2,Math.min(width+3,height+3)/2)
        : box(color,x0,y0,width,height);
    });
    return [sheet(47),box(61,0,horizon,100,64-horizon),circle(62,sun,17,11),
      ...geometry, stroke(60,4,[left+14,y+8],[left+47,y-21]),
      ...Array.from({length:5},(_,i)=>box(i%2 ? 62 : 47,left+i*6.6,58,4,6))];
  }
  if(style==='ukiyo') {
    const result=[];
    for(const [i,mark] of strokes.entries()) {
      if(i===0) result.push(sheet(47));
      else {
        result.push(mark);
        if(mark.f && mark.p.length<=20 && i>3) result.push(stroke(start,.34,...mark.p,mark.p[0]));
      }
    }
    return result.slice(0,140);
  }
  if(style==='chiaroscuro') {
    const mask=[sheet(start),circle(start+1,x,y-20,25),circle(start+2,x,y-20,19),circle(start+3,x+side*4,y-23,13)];
    return [...mask,...strokes.slice(foreground)].slice(0,140);
  }
  return strokes;
}
