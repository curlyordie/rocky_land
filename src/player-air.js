const doubleTapMs = 300;
const gravity = 17;

export function playerAir() {
  return { flying: false, height: 0, velocity: 0, lastTap: null };
}

export function pressJump(air, time, outdoors) {
  const doubleTap = outdoors && air.lastTap !== null && time - air.lastTap <= doubleTapMs;
  air.lastTap = outdoors && !doubleTap ? time : null;
  if (doubleTap) {
    air.flying = !air.flying;
    air.velocity = air.flying ? 0 : -3;
    return true;
  }
  if (!air.flying && air.height === 0) air.velocity = 5.4;
  return false;
}

export function stepAir(air, dt, climb = 0) {
  if (dt <= 0) return;
  if (air.flying) {
    // Lift clear of street level before cruising. Flight can then hover or change altitude.
    const rise = air.height < 8 ? Math.min(8 - air.height, dt * 11) : climb * dt * 8;
    air.height = Math.min(65, Math.max(Math.min(8, air.height), air.height + rise));
  } else if (air.height > 0 || air.velocity > 0) {
    air.height = Math.max(0, air.height + air.velocity * dt - gravity * dt * dt / 2);
    air.velocity = air.height > 0 ? air.velocity - gravity * dt : 0;
  }
}
