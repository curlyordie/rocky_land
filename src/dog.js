import * as THREE from 'three';
import { pet } from './world-config.js';

// Ricky follows Rocky along the exact path Rocky walked, so he never cuts through a building.
// He mirrors Rocky's pace: trots while Rocky walks, sits when Rocky stops, and lies down when Rocky lingers.
const gap = .82;
const gapWide = 1.15; // the storybook Rocky is a chunky boulder, so Ricky trails a little further back
const lerp = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const pick = list => list[Math.floor(Math.random() * list.length)];

const lines = {
  pet: [
    `${pet.name} melts into a sausage-shaped puddle.`,
    `Tail’s going like a windscreen wiper.`,
    `Rocky: “Careful. He’ll expect that every time now.”`,
    `${pet.name} leans the full weight of his tiny body into your hand.`,
    `Rocky: “He’s never been petted in his life. Look how tragic he is.”`
  ],
  feed: [
    `${pet.name} hoovers the bowl like it owes him money.`,
    `Rocky: “He’ll tell you he hasn’t eaten in years. He had breakfast.”`,
    `Crunch, crunch, crunch. Bowl licked clean.`,
    `Rocky: “Dinner and a show. He’s a noisy eater.”`
  ],
  full: [
    `Rocky: “He’s already had dinner. Don’t believe the eyes.”`,
    `${pet.name} sniffs the bowl and gives you a look. Still full.`
  ],
  treat: [
    `Caught it mid-air. Very proud of himself.`,
    `${pet.name} does a wee victory spin.`,
    `Rocky: “Good boy. Mostly.”`,
    `Rocky: “That’s his favourite. He says that about all of them.”`
  ],
  empty: [
    `Rocky: “Kibble’s run out. That’s on me. Shop run.”`,
    `Rocky: “Bag’s empty. I’ll grab more at Night Owl Market.”`
  ],
  emptyTreat: [
    `Rocky: “Out of treats. I’ll pick some up at the shop.”`,
    `${pet.name} checks the treat tin. Empty. He looks at Rocky. Rocky looks away.`
  ],
  asleep: [
    `${pet.name}’s fast asleep in his kennel. Let him be.`,
    `A tiny snore comes out of the kennel. Best not.`
  ],
  rocky: [
    `Rocky fills ${pet.name}’s bowl. He’s eating before it touches the ground.`,
    `Rocky: “Dinner, mate.” ${pet.name} does not need telling twice.`,
    `Rocky tops up the bowl and the water. ${pet.name}’s tail goes into overdrive.`
  ],
  refuse: [
    `Rocky: “Nah. That’s enough treats. He’s a sausage, not a bin.”`,
    `Rocky: “Vet says he’s ‘a solid unit’. Let’s not make it worse.”`
  ]
};

export function createDog(art, reduced, { onReaction } = {}) {
  const zzz = Array.from({ length: 3 }, () => art.reactionSprite('z'));
  let bed = null;
  let sleepClock = 0;
  const dog = art.dog();
  const bowl = art.dogBowl();
  const treat = art.dogTreat();
  const sprites = Array.from({ length: 10 }, (_, i) => art.reactionSprite(i < 7 ? 'heart' : 'star'));
  const live = [];
  const trail = [];
  const look = new THREE.Vector3();
  let parent = null;
  let leader = null;
  let idle = 0;
  let action = null;
  let wag = 0;
  let wagSpeed = 6;
  let excitement = 0;
  let meals = [];
  let treats = [];
  let clock = 0;
  const pose = { lift: 0, tilt: 0, headX: 0, headY: 0, fold: 0, sprawl: 0, ears: 0 };

  function attach(scene, actor) {
    if (parent !== scene) {
      parent?.remove(dog.group, bowl.group, treat, ...sprites, ...zzz);
      scene.add(dog.group, bowl.group, treat, ...sprites, ...zzz);
      parent = scene;
    }
    if (leader !== actor) {
      leader = actor;
      const { x, z } = actor.group.position;
      // Street stops and Rocky's indoor spots all face open floor toward +z, so start him there.
      dog.group.position.set(x + (dog.ricky ? .9 : .4), 0, z + (dog.ricky ? 1.0 : .5));
      dog.group.rotation.y = actor.group.rotation.y;
      trail.length = 0;
      trail.push([dog.group.position.x, dog.group.position.z], [x, z]);
      stop();
    }
  }

  function trailTarget() {
    const { x, z } = leader.group.position;
    const tail = trail[trail.length - 1];
    if (!tail || Math.hypot(tail[0] - x, tail[1] - z) > .06) trail.push([x, z]);
    if (trail.length > 90) trail.splice(0, trail.length - 90);
    let left = dog.ricky ? gapWide : gap;
    let [ax, az] = trail[trail.length - 1];
    for (let i = trail.length - 2; i >= 0; i--) {
      const [bx, bz] = trail[i];
      const len = Math.hypot(bx - ax, bz - az);
      if (len >= left) return [ax + (bx - ax) * left / len, az + (bz - az) * left / len];
      left -= len;
      ax = bx; az = bz;
    }
    return [ax, az];
  }

  function burst(kind, count) {
    const { x, z } = dog.group.position;
    let made = 0;
    for (const sprite of sprites) {
      if (made >= count) break;
      const isHeart = sprites.indexOf(sprite) < 7;
      if (sprite.visible || isHeart !== (kind === 'heart')) continue;
      sprite.visible = true;
      sprite.position.set(x + (Math.random() - .5) * .3, .5 + Math.random() * .12, z + (Math.random() - .5) * .3);
      sprite.material.opacity = 1;
      live.push({ sprite, age: -made * .18, life: 1.4, drift: (Math.random() - .5) * .25 });
      made++;
    }
  }

  function stop() {
    action = null;
    bowl.group.visible = false;
    treat.visible = false;
    dog.tongue.visible = false;
  }

  function faceToward(target, dt, rate = 7) {
    const { x, z } = dog.group.position;
    const heading = Math.atan2(target[0] - x, target[1] - z);
    dog.group.rotation.y += turn(dog.group.rotation.y, heading) * (1 - Math.exp(-rate * dt));
  }

  function settle(spot) {
    dog.group.position.set(spot.bed[0], 0, spot.bed[1]);
    dog.group.rotation.y = Math.atan2(spot.door[0] - spot.bed[0], spot.door[1] - spot.bed[1]);
  }
  // Bedtime: walk to the kennel door, go in, curl up and snore until Rocky wakes up.
  function sleep(spot, { already = false } = {}) {
    if (bed) {
      if (already && !bed.inside) { bed.inside = true; settle(spot); }
      return;
    }
    stop();
    bed = { door: spot.door, bed: spot.bed, inside: already };
    if (already) settle(spot);
  }
  function wake() {
    if (!bed) return;
    const { door } = bed;
    bed = null;
    for (const z of zzz) z.visible = false;
    dog.group.position.set(door[0], 0, door[1]);
    trail.length = 0;
    trail.push([door[0], door[1]]);
    excitement = 1;
  }
  // Rocky feeds Ricky from the stock he bought. Same bowl and animation as a visitor's feed.
  function fed(from, { quiet = false, elapsed=0 } = {}) {
    if (!leader || !parent || bed || action) return false;
    const { x, z } = dog.group.position;
    const heading = Math.atan2(from[0] - x, from[1] - z);
    bowl.group.position.set(x + Math.sin(heading) * .42, 0, z + Math.cos(heading) * .42);
    bowl.kibble.scale.set(1, 1, 1);
    bowl.group.visible = true;
    if (!quiet) onReaction?.(pick(lines.rocky));
    action = { kind:'feed',time:Math.min(3.9,elapsed),length:4,visitor:from };
    excitement = 1;
    return true;
  }
  function refuse(reason, visitor) {
    if (!leader || !parent) return false;
    onReaction?.(pick(lines[reason] ?? lines.full));
    if (bed) return true;
    action = { kind: reason === 'full' ? 'sniff' : 'sulk', time: 0, length: 1.8, visitor };
    return true;
  }
  function react(kind, visitor, { quiet = false, elapsed=0 } = {}) {
    if (!leader || !parent) return false;
    if (bed) {
      onReaction?.(pick(lines.asleep));
      return 'asleep';
    }
    clock = performance.now() / 1000;
    meals = meals.filter(time => clock - time < 120);
    treats = treats.filter(time => clock - time < 90);
    const say = text => { if(!quiet) onReaction?.(text); };
    if (kind === 'feed' && meals.length >= 1) {
      say(pick(lines.full));
      action = { kind: 'sniff', time: 0, length: 1.6, visitor };
      return 'full';
    }
    if (kind === 'treat' && treats.length >= 3) {
      say(pick(lines.refuse));
      action = { kind: 'sulk', time: 0, length: 2.2, visitor };
      return 'refuse';
    }
    if (kind === 'feed') {
      meals.push(clock);
      const { x, z } = dog.group.position;
      const heading = Math.atan2(visitor[0] - x, visitor[1] - z);
      bowl.group.position.set(x + Math.sin(heading) * .42, 0, z + Math.cos(heading) * .42);
      bowl.kibble.scale.set(1, 1, 1);
      bowl.group.visible = true;
    }
    if (kind === 'treat') {
      treats.push(clock);
      treat.visible = true;
    }
    say(pick(lines[kind]));
    const length=kind==='feed' ? 4 : kind==='treat' ? 2.4 : 2.6;
    action={kind,time:Math.min(length-.05,elapsed),length,visitor};
    excitement = 1;
    if (kind === 'pet') burst('heart', 4);
    return kind;
  }
  function updateSleep(dt) {
    const { position } = dog.group;
    const still = reduced.matches;
    sleepClock += dt;
    if (!bed.inside) {
      const [tx, tz] = bed.door;
      const away = Math.hypot(tx - position.x, tz - position.z);
      if (away > .08 && !still) {
        const step = Math.min(away, 3.2 * dt);
        position.x += (tx - position.x) / away * step;
        position.z += (tz - position.z) / away * step;
        faceToward([tx, tz], dt, 9);
        return true;
      }
      bed.inside = true;
      position.set(bed.bed[0], 0, bed.bed[1]);
      // Nose pointing out of the doorway.
      dog.group.rotation.y = Math.atan2(bed.door[0] - bed.bed[0], bed.door[1] - bed.bed[1]);
    }
    // Curled up just inside the doorway, nose out, with a slow Zzz drifting over the kennel roof.
    for (const [i, z] of zzz.entries()) {
      const t = (sleepClock * .45 + i / zzz.length) % 1;
      z.visible = true;
      z.position.set(bed.bed[0] + .15 + t * .3, .95 + t * .75, bed.bed[1] + (bed.door[1] - bed.bed[1]) * .3);
      z.material.opacity = still ? .8 : Math.sin(t * Math.PI);
      z.scale.setScalar(.12 + t * .1);
    }
    return false;
  }

  function update(dt, elapsed, leaderMoving, visitor, scheduled=null, ownActivity, ground=()=>0, floorOffset=0) {
    if (!leader) return;
    const still = reduced.matches;
    if (bed) {
      const walking = updateSleep(dt);
      const target = walking ? { lift: 0, tilt: 0, headX: 0, headY: 0, fold: 0, sprawl: 0, ears: 0 }
        : { lift: 0, tilt: 0, headX: .42, headY: 0, fold: 1, sprawl: 1, ears: -.3 };
      for (const key of Object.keys(pose)) pose[key] = lerp(pose[key], target[key], still ? 30 : 5, dt);
      const gait = walking && !still ? Math.sin(elapsed * 14) : 0;
      dog.body.position.y = Math.abs(gait) * .025 - pose.sprawl * .1 + (walking ? 0 : Math.sin(elapsed * 1.6) * .006);
      dog.body.rotation.x = pose.tilt * (1 - pose.sprawl);
      dog.head.rotation.set(pose.headX, 0, 0);
      for (const [i, leg] of dog.legs.entries()) {
        const front = i < 2;
        leg.rotation.x = gait * (i % 2 === (front ? 0 : 1) ? 1 : -1) * .6 + (front ? -pose.sprawl * 1.25 : pose.sprawl * 1.35);
        leg.rotation.z = (i % 2 ? 1 : -1) * pose.sprawl * .25;
      }
      dog.tail.rotation.y = 0;
      dog.tail.rotation.x = pose.sprawl * .6;
      dog.ricky?.update(dt, null, ground, bed.inside ? .04 : 0);
      return;
    }
    const [tx,tz]=scheduled?.point ?? trailTarget();
    if(scheduled) {
      dog.group.position.set(tx,0,tz);
      if(scheduled.heading!==null && !action) dog.group.rotation.y=scheduled.heading;
    }
    const { position } = dog.group;
    const away = Math.hypot(tx - position.x, tz - position.z);
    const leaderGap = Math.hypot(leader.group.position.x - position.x, leader.group.position.z - position.z);
    if (action && !scheduled && leaderGap > 4.5) stop();

    idle = leaderMoving ? 0 : idle + dt;
    let moving=scheduled?.moving ?? false;
    let speed=moving ? 2.05 : 0;
    if (!scheduled && !action && away > .06) {
      speed = Math.min(4.2, .6 + away * 2.4);
      const step = Math.min(away, speed * dt);
      position.x += (tx - position.x) / away * step;
      position.z += (tz - position.z) / away * step;
      faceToward([tx, tz], dt, 9);
      moving = away > .1;
    }

    const watching = visitor && Math.hypot(visitor[0] - position.x, visitor[1] - position.z) < 1.8;
    let target = { lift: 0, tilt: 0, headX: 0, headY: 0, fold: 0, sprawl: 0, ears: 0 };
    wagSpeed = lerp(wagSpeed, moving ? 9 : 3.5 + excitement * 13, 4, dt);
    let wagSize = moving ? .32 : .16 + excitement * .55;
    excitement = Math.max(0, excitement - dt * .25);

    if (action) {
      action.time += dt;
      const t = action.time;
      faceToward(action.visitor, dt, 6);
      if (action.kind === 'pet') {
        target = { ...target, tilt: -.28, fold: 1, headX: -.25, headY: Math.sin(t * 2.6) * .32, ears: .5 };
        if (Math.floor(t / .55) !== Math.floor((t - dt) / .55)) burst('heart', 1);
      } else if (action.kind === 'feed') {
        const eating = t > .45 && t < 3.4;
        target = { ...target, headX: eating ? .62 + (still ? 0 : Math.sin(t * 16) * .1) : .15, ears: eating ? .4 : 0 };
        if (bowl.group.visible) {
          faceToward([bowl.group.position.x, bowl.group.position.z], dt, 8);
          if (eating) bowl.kibble.scale.setScalar(Math.max(.02, 1 - (t - .45) / 2.9));
        }
        dog.tongue.visible = t > 3.3 && t < 3.9;
        if (t > 3.5 && t - dt <= 3.5) burst('star', 2);
        if (t > 3.9) bowl.group.visible = false;
      } else if (action.kind === 'treat') {
        const flight = Math.min(1, t / .6);
        const [vx, vz] = action.visitor;
        const mouth = [position.x + Math.sin(dog.group.rotation.y) * .5, position.z + Math.cos(dog.group.rotation.y) * .5];
        if (flight < 1) {
          treat.position.set(vx + (mouth[0] - vx) * flight, .95 * (1 - flight) + .45 * flight + Math.sin(flight * Math.PI) * .5, vz + (mouth[1] - vz) * flight);
          treat.rotation.z += dt * 12;
          target = { ...target, headX: -.35, lift: 0 };
        } else {
          treat.visible = false;
          if (t - dt < .6) burst('star', 3);
          const hop = still ? 0 : Math.max(0, Math.sin((t - .6) * 6)) * (t < 1.15 ? .14 : 0);
          target = { ...target, lift: hop, fold: t > 1.4 ? 1 : 0, tilt: t > 1.4 ? -.28 : 0, headX: t > 1.4 ? -.2 : 0 };
          if (!still && t > .65 && t < 1.4) dog.group.rotation.y += dt * 8.4;
        }
      } else if (action.kind === 'sniff') {
        target = { ...target, headX: .45, headY: Math.sin(t * 7) * .18 };
        wagSize = .08;
      } else if (action.kind === 'sulk') {
        target = { ...target, fold: 1, sprawl: 1, tilt: -.05, headX: .38, ears: -.4 };
        wagSize = .03;
      }
      if (action.time >= action.length) stop();
    } else if (ownActivity==='dig' && !moving) {
      target={...target,headX:.58,tilt:.16,lift:still ? 0 : Math.abs(Math.sin(elapsed*13))*.052};
      wagSize=.43;
    } else if (ownActivity==='fetch') {
      target={...target,headX:moving ? .08 : .16,ears:.15};
      wagSize=.55;
    } else if (ownActivity==='play') {
      target={...target,lift:still ? 0 : Math.max(0,Math.sin(elapsed*6.9))*.068,ears:.2};
      wagSize=.51;
    } else if (ownActivity==='watch' && !moving) {
      target={...target,fold:1,tilt:-.23,headY:still ? 0 : Math.sin(elapsed*1.5)*.48};
      wagSize=.17;
    } else if (ownActivity==='sniff' && !moving) {
      target={...target,headX:.51,headY:still ? 0 : Math.sin(elapsed*1.7)*.38};
    } else if (!moving) {
      if (ownActivity==='nap') idle=15;
      if (idle > 14) target = { ...target, fold: 1, sprawl: 1, headX: .3, ears: -.15 };
      else if (idle > 1.2) target = { ...target, fold: 1, tilt: -.28, headX: -.12 };
      if (watching && idle <= 14) {
        const [vx, vz] = visitor;
        look.set(vx - position.x, 0, vz - position.z);
        const wanted = turn(dog.group.rotation.y, Math.atan2(look.x, look.z));
        target.headY = Math.max(-.7, Math.min(.7, wanted));
        target.headX -= .12;
        wagSize = Math.max(wagSize, .3);
        wagSpeed = Math.max(wagSpeed, 8);
      } else if (idle > 1.2 && idle <= 14) {
        const leaderHeading = Math.atan2(leader.group.position.x - position.x, leader.group.position.z - position.z);
        faceToward([position.x + Math.sin(leaderHeading), position.z + Math.cos(leaderHeading)], dt, 1.5);
      }
      if (idle > 14) wagSize = .04;
    }

    for (const key of Object.keys(pose)) pose[key] = lerp(pose[key], target[key], still ? 30 : 7, dt);
    const gait = moving && !still ? Math.sin(elapsed * (6 + speed * 3.4)) : 0;
    dog.body.position.y = pose.lift + Math.abs(gait) * .025 - pose.sprawl * .1;
    dog.body.rotation.x = pose.tilt * (1 - pose.sprawl);
    dog.head.rotation.x = pose.headX;
    dog.head.rotation.y = pose.headY;
    for (const [i, leg] of dog.legs.entries()) {
      const front = i < 2;
      const swing = front && ownActivity==='dig' && !moving && !still ? Math.sin(elapsed*13+i*Math.PI)*.75 : gait * (i % 2 === (front ? 0 : 1) ? 1 : -1) * .6;
      leg.rotation.x = swing + (front ? -pose.sprawl * 1.25 : pose.fold * 1.1 * (1 - pose.sprawl) + pose.sprawl * 1.35);
      leg.rotation.z = (i % 2 ? 1 : -1) * pose.sprawl * .25;
    }
    for (const [i, ear] of dog.ears.entries()) {
      const side = i ? 1 : -1;
      ear.rotation.z = side * (.12 + pose.ears * .35 + (moving && !still ? Math.abs(gait) * .25 : 0));
      ear.rotation.x = -pose.ears * .3;
    }
    wag += dt * wagSpeed;
    dog.tail.rotation.y = still ? 0 : Math.sin(wag) * wagSize;
    dog.tail.rotation.x = pose.sprawl * .6 - excitement * .15;
    dog.ricky?.update(dt,scheduled && ownActivity ? null : leader.group.position,ground,pose.lift+floorOffset);

    for (let i = live.length - 1; i >= 0; i--) {
      const bit = live[i];
      bit.age += dt;
      if (bit.age < 0) continue;
      const p = bit.age / bit.life;
      bit.sprite.position.y += dt * (still ? .1 : .38);
      bit.sprite.position.x += dt * bit.drift;
      bit.sprite.material.opacity = Math.max(0, 1 - p * p);
      bit.sprite.scale.setScalar(.12 + Math.min(1, p * 4) * .06);
      if (p >= 1) {
        bit.sprite.visible = false;
        live.splice(i, 1);
      }
    }
  }

  function ride(position, rotation) {
    stop();
    dog.group.position.copy(position);
    dog.group.rotation.y=rotation;
    dog.body.position.y=0;
    dog.body.rotation.x=0;
    dog.head.rotation.set(0,0,0);
    dog.tail.rotation.y=0;
    for(const leg of dog.legs) leg.rotation.set(0,0,0);
    trail.length=0;
    trail.push([position.x,position.z]);
  }

  return {
    group: dog.group, movers: [dog.group, bowl.group, treat, ...sprites, ...zzz], ride, pickables: dog.pickables, attach, react, update, sleep, wake, fed, refuse,
    mouthPoint(target) {
      if (dog.ricky?.mouthPoint(target)) return target;
      return dog.head.localToWorld(target.set(0,-.04,.22));
    },
    point: () => [dog.group.position.x, dog.group.position.z],
    get busy() { return !!action; },
    get asleep() { return !!bed; },
    get settled() { return !!bed?.inside; }
  };
}
