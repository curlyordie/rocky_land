// Ordered paths for a single mark. All renderers use the same spacing in sheet units.
export function brushPaths(stroke) {
  if (stroke.brush !== 'dry' && stroke.brush !== 'stipple') return [stroke.p];
  const paths = [];
  const spacing = Math.max(.8, stroke.w * (stroke.brush === 'dry' ? 1.9 : 1.4));
  let next = 0;
  for (let i = 1; i < stroke.p.length && paths.length < 160; i++) {
    const [x, y] = stroke.p[i - 1];
    const [endX, endY] = stroke.p[i];
    const dx = endX - x, dy = endY - y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    for (; next <= length && paths.length < 160; next += spacing) {
      const end = Math.min(length, next + (stroke.brush === 'dry' ? spacing * .42 : 0));
      paths.push([[x + dx * next / length, y + dy * next / length],
        [x + dx * end / length, y + dy * end / length]]);
    }
    next -= length;
  }
  return paths.length ? paths : [[stroke.p[0], stroke.p[0]]];
}

export const brushTypes = ['ink', 'dry', 'stipple', 'wash'];
export const brushOpacity = stroke => stroke.opacity ?? (stroke.brush === 'wash' ? .3 : 1);
