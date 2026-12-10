import { artStyles } from '../src/art-studies.js';
import { arcadeMove, lightPuzzle, lineWinner, solveLights, venueResources } from '../src/venue-resources.js';
import { landmarks } from '../src/world-config.js';

export function venueOptions(state, roll) {
  const {slot,life}=state;
  const recent=life.venueVisits ?? [];
  const routes=[['gallery','art'],['kitchen','cooking'],['relay','popculture'],['university','science'],['pub','music']];
  return routes.flatMap(([location,interest],i)=>{
    if (recent.some(item=>item.location===location && slot-item.at<18)) return [];
    const collection=venueResources(landmarks[location],slot);
    const fresh=collection.items.filter(item=>!recent.slice(0,6).some(visit=>visit.id===item.id));
    const items=fresh.length ? fresh : collection.items;
    const weights=items.map(item=>1+(item===collection.featured ? 1.1 : 0)+(item.style && state.art?.[item.style] ? 1.8 : 0)+
      (life.lesson?.topic && item.title.toLowerCase().includes(life.lesson.topic.toLowerCase()) ? 2 : 0));
    let selector=roll(slot,790+i)*weights.reduce((total,value)=>total+value,0);
    const item=items.find((_,index)=>(selector-=weights[index])<0);
    const game=collection.game && (recent.find(item=>item.location===location)?.id==='three' ? 'lights' : 'three');
    const action=collection.game ? 'arcade' : 'venueMedia';
    const activity=item ? (item.video ? 'Watching '+item.title : 'Looking at '+item.title) : game==='lights' ? 'Playing Lights Out at Relay Arcade' : 'Playing Three in a Row at Relay Arcade';
    return [[{action,location,interest,activity,venueItem:item,game}, .8+Math.max(0,state.interests?.[interest] ?? 0)/22]];
  });
}

export function recordVenueVisit(life, plan, slot, roll) {
  const {location,free}=plan;
  let visit=free?.venueItem;
  if (plan.action==='arcade' && free?.game==='lights') {
    const board=lightPuzzle(slot);
    const moves=solveLights(board);
    visit={id:'lights',title:'Lights Out',credit:'Relay Arcade',board,moves,
      detail:`I cleared the board in ${moves.length} presses. Pressing one light flips its neighbours too.`};
  } else if (plan.action==='arcade') {
    const board=Array(9).fill(null);
    const moves=[];
    for(let i=0;i<board.length;i++) {
      const side=i%2===0 ? 'X' : 'O';
      const cell=arcadeMove(board,side,Math.floor(roll(slot,795+i)*100));
      if(cell==null) break;
      board[cell]=side;
      moves.push(cell);
    }
    const winner=lineWinner(board);
    const detail=winner==='X' ? 'I got three in a row.' : winner==='O' ? 'The terminal got three in a row.' : 'We filled the board. It was a draw.';
    visit={id:'three',title:'Three in a Row',credit:'Relay Arcade',moves,detail};
  }
  if (!visit) return null;
  const technique=artStyles[visit.style];
  const followUp=technique ? {topic:technique.name,question:technique.question} : {};
  const record={...visit,...followUp,location,area:plan.interest,at:slot};
  life.venueVisits=[record,...(life.venueVisits ?? [])].slice(0,16);
  return record;
}
