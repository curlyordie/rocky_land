const holeLifetime=2;
const plantingLifetime=72;

export function openDigs(digs, builds, slot) {
  return digs.filter(dig=>dig.at<=slot && slot-dig.at<holeLifetime && !builds.some(item=>
    item.point[0]===dig.point[0] && item.point[1]===dig.point[1]));
}

export function plantingDigs(digs, slot) {
  return digs.filter(dig=>slot-dig.at>=1 && slot-dig.at<plantingLifetime).reverse();
}
