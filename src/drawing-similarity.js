// Compare locations and shape, independently of palette and title.
function outline(strokes) {
  return strokes.flatMap(({p,f,w})=>{
    const xs=p.map(([x])=>x),ys=p.map(([,y])=>y);
    const box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
    if (f && box[2]-box[0]>=95 && box[3]-box[1]>=59) return [];
    const span=Math.hypot(box[2]-box[0],box[3]-box[1]);
    return [{f:!!f,w,box,span,p:[p[0],p[Math.floor(p.length/2)],p.at(-1)].flat()}];
  });
}

export function repeatsDrawing(strokes,recent) {
  const mainForms=items=>{
    const marks=outline(items);
    const large=marks.filter(mark=>mark.span>=12);
    return large.length>=3 ? large : marks;
  };
  const marks=mainForms(strokes);
  if (!marks.length) return true;
  return recent.some(item=>{
    const older=mainForms(item.strokes);
    const total=Math.max(marks.length,older.length);
    if (Math.min(marks.length,older.length)<total*.8) return false;
    let matches=0;
    for (const mark of marks) {
      const index=older.findIndex(candidate=>mark.f===candidate.f && Math.abs(mark.w-candidate.w)<=2 &&
        mark.box.every((value,i)=>Math.abs(value-candidate.box[i])<=5) &&
        mark.p.every((value,i)=>Math.abs(value-candidate.p[i])<=8));
      if (index!==-1) { matches++; older.splice(index,1); }
    }
    return matches>=total*.8;
  });
}
