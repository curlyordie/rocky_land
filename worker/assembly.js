export function assemblyParts(parts) {
  if (!Array.isArray(parts) || !parts.length || parts.length>6) return null;
  for (const part of parts) {
    if (!Array.isArray(part) || part.length!==8) return null;
    const [shape,x,y,z,w,h,d,color]=part;
    if (!['box','sphere','cylinder'].includes(shape) || ![x,y,z,w,h,d].every(Number.isFinite) || typeof color!=='string' ||
        !/^#[a-f0-9]{6}$/i.test(color) || Math.min(w,h,d)<.08 || Math.max(w,d)>2.6 || h>4 ||
        Math.abs(x)+w/2>1.3 || Math.abs(z)+d/2>1.3 || y<0 || y+h>4) return null;
  }
  return parts;
}
