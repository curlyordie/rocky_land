const roundSeconds=19;
export const fetchFlightSeconds=1.25;

export function fetchRound(seconds, travel, target, targetCount) {
  const elapsed=seconds-travel-1.5;
  if(elapsed<0) return null;
  const round=Math.floor(elapsed/roundSeconds);
  return {round,time:elapsed%roundSeconds,target:(target+round)%targetCount};
}

export const fetchReturns = (firstReturn,round) => firstReturn || round%3===1;

export function fetchStage(time, chaseDuration, returnDuration) {
  const chaseStart=.38;
  const pickup=Math.max(fetchFlightSeconds+.38,chaseStart+chaseDuration);
  const carry=pickup+.65;
  const drop=carry+returnDuration;
  if(time<pickup) return {mode:'chase',seconds:time-chaseStart};
  if(time<carry) return {mode:'pickup',seconds:(time-pickup)/.65};
  if(time<drop) return {mode:'return',seconds:time-carry};
  return {mode:'drop',seconds:Math.min(1,(time-drop)/.55)};
}
