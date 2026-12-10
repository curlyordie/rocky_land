import { currentWardSlot, galleryRotation } from './ward-life.js';
const commons = file => {
  const name=encodeURIComponent(file.replaceAll(' ','_'));
  return {image:'https://commons.wikimedia.org/wiki/Special:FilePath/'+name+'?width=640',url:'https://commons.wikimedia.org/wiki/File:'+name};
};

const art = [
  {id:'wave', title:'Under the Wave off Kanagawa', credit:'Katsushika Hokusai · woodblock print', style:'ukiyo',
    detail:'The wave takes up the foreground and Mount Fuji is tiny. Overlap and scale make the distance clear without shading the whole sea.',
    ...commons('Great Wave off Kanagawa2.jpg')},
  {id:'seurat', title:'A Sunday on La Grande Jatte', credit:'Georges Seurat · pointillist oil painting', style:'pointillism',
    detail:'Separate flecks of warm and cool pigment blend at a distance. Up close the shadows still contain patches of orange and green.',
    ...commons('Georges Seurat - A Sunday on La Grande Jatte -- 1884 - Google Art Project.jpg')},
  {id:'caravaggio',title:'The Calling of Saint Matthew',credit:'Caravaggio · oil painting',style:'chiaroscuro',
    detail:'A single diagonal strip of light crosses a dark room. The strongest highlights lead through the faces and hands.',
    ...commons('Michelangelo Caravaggio 040.jpg')},
  {id:'turner',title:'The Blue Rigi, Sunrise',credit:'J. M. W. Turner · watercolour',style:'watercolor',
    detail:'The lightest parts let the paper show through. Soft edges and thin washes let the mountain recede behind the foreground.',
    ...commons('Joseph Mallord William Turner - The Blue Rigi, Sunrise - Google Art Project.jpg')},
  {id:'night',title:'The Starry Night',credit:'Vincent van Gogh · impasto oil painting',style:'impasto',
    detail:'Thick, directional strokes give the sky visible movement. The dark cypress stands apart in a single tall silhouette.',
    ...commons('Van Gogh - Starry Night - Google Art Project.jpg')},
  {id:'mondrian',title:'Composition with Red, Blue and Yellow',credit:'Piet Mondrian · geometric abstraction',style:'bauhaus',
    detail:'A few black lines and asymmetrical blocks hold the composition together. A small patch of colour balances a much larger empty area.',
    ...commons('Piet Mondriaan, 1930 - Mondrian Composition II in Red, Blue, and Yellow.jpg')},
  {id:'thinker',title:'The Thinker',credit:'Auguste Rodin · bronze sculpture',style:'charcoal',
    detail:'With the torso folded forward, the silhouette reads differently from the side. The strongest shadows sit beneath the elbow and knee.',
    ...commons('Rodin-The Thinker-Detail.jpg')}
];

const food = [
  {id:'ramen',title:'Miso ramen',credit:'Dish photograph · broth, noodles and toppings',
    topic:'Ramen',question:'How do cooks keep ramen toppings crisp over hot broth?',
    detail:'The noodles sit below the surface while the scallions and toppings stay visible. A wide bowl leaves room to arrange them separately.',
    ...commons('Miso ramen.jpg')},
  {id:'kimchi',title:'Baechu kimchi',credit:'Dish photograph · fermented cabbage',
    topic:'Kimchi',question:'How does salt change the texture of cabbage during fermentation?',
    detail:'Chilli paste sits between separate cabbage leaves. Cutting across the head keeps layers of the stalk and leaf together in a bite.',
    ...commons('Kimchi.jpg')},
  {id:'eggs',title:'How to Make Scrambled Eggs',credit:'Gordon Ramsay · cooking demonstration',video:'PUP7U5vTMM0',
    topic:'Scrambled eggs',question:'How does taking eggs off the heat change the texture of the curds?',
    detail:'Taking the pan off the heat while stirring slows the setting, which helps make softer curds.',
    url:'https://www.youtube.com/watch?v=PUP7U5vTMM0'}
];

const science = [
  {id:'pillars',title:'Pillars of Creation',credit:'NASA · James Webb Space Telescope',
    detail:'Infrared light reveals stars that are harder to see in visible-light images through the thick dust.',
    topic:'Infrared astronomy',question:'Why does infrared light show stars behind dust?',
    ...commons('Pillars of Creation (NIRCam Image).png')}
];
const music = [
  {id:'theremin',title:'Playing a theremin',credit:'Instrument study · electronic music',
    detail:'Moving a hand relative to the vertical antenna changes the pitch. The other hand controls loudness without touching the instrument.',
    topic:'Theremin',question:'How can moving a hand in the air control pitch?',
    ...commons('Theremin.jpg')}
];

export function venueResources(place, slot=currentWardSlot()) {
  if (['gallery','halloffame','lighthouse','museum'].includes(place?.theme)) {
    const index=galleryRotation(slot)%art.length;
    const items=[...art.slice(index),...art.slice(0,index)];
    return {title:'Art reference collection',items,featured:items[0],catalog:'https://www.metmuseum.org/art/collection'};
  }
  if (place?.theme==='home') return {title:'Rocky’s wall',items:[]};
  if (['food','foodhall','coffee','market','teahouse'].includes(place?.theme)) return {title:'Food counter',items:food};
  if (['science','observatory','lab'].includes(place?.theme)) return {title:'Observation desk',items:science};
  if (['music','musichall'].includes(place?.theme)) return {title:'Listening booth',items:music};
  if (['network','workshop'].includes(place?.theme)) return {title:'Relay Arcade',items:[],game:true};
  return null;
}

export const linePatterns=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
export function lineWinner(board) {
  const line=linePatterns.find(([a,b,c])=>board[a] && board[a]===board[b] && board[b]===board[c]);
  return line ? board[line[0]] : null;
}
export function arcadeMove(board, side, offset=0) {
  const empty=board.map((cell,i)=>cell ? -1 : i).filter(i=>i>=0);
  if (!empty.length || lineWinner(board)) return null;
  for (const player of [side,side==='X' ? 'O' : 'X']) {
    const forced=empty.find(i=>{
      const next=board.slice();
      next[i]=player;
      return lineWinner(next)===player;
    });
    if(forced!=null) return forced;
  }
  return !board[4] && offset%3!==1 ? 4 : empty[offset%empty.length];
}

// A press flips the selected light and its orthogonal neighbours.
export function pressLight(board, cell) {
  const row=Math.floor(cell/3), column=cell%3;
  return board.map((lit,i)=>Math.abs(Math.floor(i/3)-row)+Math.abs(i%3-column)<=1 ? !lit : lit);
}

export function lightPuzzle(seed) {
  return [seed%9,(seed*5+2)%9,(seed*7+3)%9].reduce(pressLight,Array(9).fill(false));
}

export function solveLights(board) {
  let best=null;
  for(let mask=1;mask<512;mask++) {
    const moves=board.flatMap((_,i)=>(mask & (1<<i)) ? [i] : []);
    if((!best || moves.length<best.length) && !moves.reduce(pressLight,board).some(Boolean)) best=moves;
  }
  return best ?? [];
}
