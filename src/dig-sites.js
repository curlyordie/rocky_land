const holeLifetime=2;
const plantingLifetime=72;

export function openDigs(digs, builds, slot) {
  return digs.filter(dig=>dig.at<=slot && slot-dig.at<holeLifetime && !builds.some(item=>
    item.point[0]===dig.point[0] && item.point[1]===dig.point[1]));
}

export function plantingDigs(digs, slot) {
  return digs.filter(dig=>slot-dig.at>=1 && slot-dig.at<plantingLifetime).reverse();
}

export function excavationDepth(dig, x, z) {
  const distance = Math.hypot(x - dig.point[0], z - dig.point[1]);
  return dig.depth * Math.max(0, 1 - (distance / dig.radius) ** 2);
}
