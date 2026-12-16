import { landmarks, placeOf } from '../src/world-config.js';
import { cityLayout, pathBetween, walkable } from '../src/navigation.js';
import { surfaceKind } from '../src/world-map.js';

export const surveyCriteria=['cover','seating','access'];
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const fixture={cover:'shelter',seating:'bench'};
const descriptions={cover:'a shelter within six metres',seating:'a seat within six metres',access:'a walkable approach'};

export function surveyWard(life,{location,site,criterion}) {
  const point=site ?? placeOf(location)?.stop ?? landmarks.relay.stop;
  const place=placeOf(location)?.name ?? 'the ward';
  const surface=surfaceKind(point);
  const layout=cityLayout();
  const {bounds,blocks}=layout;
  const object=(life.fieldBuilds ?? []).filter(item=>item.kind===fixture[criterion] && gap(item.point,point)<=6)
    .sort((a,b)=>gap(a.point,point)-gap(b.point,point))
    .find(item=>pathBetween(point,item.point,layout).length>0);
  const found=criterion==='access' ? surface!=='water' && walkable(point,bounds,blocks) :
    Boolean(object ?? (criterion==='seating' && location==='lookout' && gap(point,landmarks.lookout.stop)<=6));
  return {criterion,found,location,point,...(object ? {objectId:object.id,objectPoint:object.point} : {}),
    text:found ? 'I found '+descriptions[criterion]+' at '+place+'.' :
      'I checked '+place+' and couldn’t find '+descriptions[criterion]+'.'};
}
