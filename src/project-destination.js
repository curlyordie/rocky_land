import { placeOf } from './world-config.js';

export const buildingVisit = building => building?.id!=null ? {location:'rocky-'+building.id} : null;
export const fieldVisit = item => item?.point ? {point:item.point,location:item.location} : null;
export const workshopVisit = project => project && project.type!=='zine'
  ? {location:'relay',room:'relay',slot:project.slot,title:project.title} : null;
export const tuneVisit = tune => tune?.title ? {location:'pub',room:'pub',title:tune.title,tuneId:tune.id} : null;
export const drawingVisit = drawing => drawing?.id!=null
  ? {location:'home',room:'home',drawingId:drawing.id,title:drawing.topic} : {location:'wall'};

export function wardVisit(item) {
  if(!item) return null;
  if(item.kind==='ship') return {location:'lake'};
  const place=placeOf(item.target);
  if(!place) return null;
  const offset=item.kind==='banner' ? .3*(item.side ?? -1) : item.kind==='stencil' ? -.35 :
    item.kind==='graffiti' ? .33 : item.kind==='paint' ? .37 : 0;
  const [fx,fz]=place.front;
  const [width,depth]=fx ? [place.size[1],place.size[0]] : place.size;
  const sign=fz || fx;
  return {location:item.target,look:[
    place.center[0]+fx*depth/2+fz*sign*width*offset,
    place.center[1]+fz*depth/2-fx*sign*width*offset
  ]};
}
