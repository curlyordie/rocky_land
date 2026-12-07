import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pet, rocky } from './world-config.js';

// Rocky and Ricky as little robots. Everything is procedural: rounded painted panels, brushed gunmetal joints,
// a dark glass visor and glowing eyes, lit by the city's own lights plus a tiny painted neon reflection map so
// the metal picks up the ward's colours. Static parts are fused per material so each robot is a few dozen draw calls.

// A small painted night-city panorama, used only as the robots' reflection map (three turns it into a PMREM once).
function neonReflections() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 256 });
  const c = canvas.getContext('2d');
  const sky = c.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#3a4468');
  sky.addColorStop(.42, '#4a3f6e');
  sky.addColorStop(.52, '#2a2640');
  sky.addColorStop(1, '#141320');
  c.fillStyle = sky;
  c.fillRect(0, 0, 512, 256);
  c.filter = 'blur(7px)';
  const soft = (color, x, y, w, h, a = 1) => { c.globalAlpha = a; c.fillStyle = color; c.fillRect(x, y, w, h); };
  soft('#e2ebff', 60, 18, 120, 34, .75);
  soft('#64e8fc', 210, 96, 46, 30);
  soft('#f697aa', 300, 90, 60, 26);
  soft('#ffb070', 400, 102, 34, 22);
  soft('#9dff6a', 20, 104, 30, 16, .8);
  soft('#9285ff', 120, 86, 70, 22, .9);
  soft('#ffcba4', 460, 94, 40, 30, .8);
  soft('#5e4a63', 0, 170, 512, 86, .6);
  c.globalAlpha = 1;
  c.filter = 'none';
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Faint brushed streaks for the roughness of the metal, so highlights break up a little like real machined parts.
function brushed() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const c = canvas.getContext('2d');
  c.fillStyle = '#9a9a9a';
  c.fillRect(0, 0, 128, 128);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) {
    const v = 120 + rand() * 90 | 0;
    c.fillStyle = `rgba(${v},${v},${v},.35)`;
    c.fillRect(0, rand() * 128, 128, .6 + rand() * 1.2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function robotKit({ customGeo, own, useTexture, glowTexture }) {
  let env, grain;
  // Tracked through useTexture for disposal, but keeping each texture's own colour space and filtering.
  const track = texture => { const t = useTexture(texture.image); t.mapping = texture.mapping; t.colorSpace = texture.colorSpace;
    t.wrapS = texture.wrapS; t.wrapT = texture.wrapT; t.anisotropy = 1; texture.dispose(); return t; };
  const shared = new Map();
  function metal(key, color, metalness, roughness, extra = {}) {
    if (!shared.has(key)) {
      env ??= track(neonReflections());
      grain ??= track(brushed());
      shared.set(key, own(new THREE.MeshStandardMaterial({ color, metalness, roughness, envMap: env, envMapIntensity: 1.05,
        roughnessMap: extra.brushed ? grain : null, ...extra.props })));
    }
    return shared.get(key);
  }
  const paint = color => metal('paint' + color, color, .38, .4, { props: { envMapIntensity: .9 } });
  const gun = () => metal('gun', '#4b4962', .82, .42, { brushed: true });
  const steel = () => metal('steel', '#c3c6dc', .95, .3, { brushed: true });
  const seam = () => metal('seam', '#17161f', .4, .6);
  const glass = () => metal('glass', '#07070f', .7, .07, { props: { envMapIntensity: 1.7 } });
  const matte = color => metal('matte' + color, color, 0, .72, { props: { envMapIntensity: .5 } });
  const glowing = color => own(new THREE.MeshBasicMaterial({ color, toneMapped: false }));

  const geos = new Map();
  const cached = (key, make) => { if (!geos.has(key)) geos.set(key, customGeo(make())); return geos.get(key); };
  const box = (w, h, d, r, s = 2) => cached(`b${w},${h},${d},${r},${s}`, () => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - .001, h / 2 - .001, d / 2 - .001)));
  const ball = (r, d = 2) => cached(`s${r},${d}`, () => new THREE.IcosahedronGeometry(r, d));
  const tube = (r, h, top = r, n = 14) => cached(`c${r},${h},${top},${n}`, () => new THREE.CylinderGeometry(top, r, h, n));
  const ring = (r, t, arc = Math.PI * 2) => cached(`t${r},${t},${arc}`, () => new THREE.TorusGeometry(r, t, 8, 24, arc));
  const capsule = (r, l) => cached(`p${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 4, 10));

  function part(parent, geo, mat, [x, y, z], rot, scale) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.set(...rot);
    if (scale) mesh.scale.set(...scale);
    parent.add(mesh);
    return mesh;
  }
  function halo(parent, color, [x, y, z], size, opacity = .55) {
    const sprite = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(size);
    parent.add(sprite);
    return sprite;
  }
  function softShadow(parent, w, d, opacity) {
    const m = own(new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#000000', transparent: true, opacity, depthWrite: false }));
    const mesh = part(parent, cached('plane', () => new THREE.PlaneGeometry(1, 1)), m, [0, .022, 0], [-Math.PI / 2, 0, 0], [w, d, 1]);
    mesh.renderOrder = -1;
    return mesh;
  }
  // Merge the plain mesh children of every group that share a material, keeping animated groups separate.
  function fuse(group) {
    const byMaterial = new Map();
    for (const child of [...group.children]) {
      if (child.isGroup) { fuse(child); continue; }
      if (!child.isMesh || child.material.transparent || child.userData.keep) continue;
      child.updateMatrix();
      const geometry = (child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone()).applyMatrix4(child.matrix);
      if (!byMaterial.has(child.material)) byMaterial.set(child.material, []);
      byMaterial.get(child.material).push([child, geometry]);
    }
    for (const [material, entries] of byMaterial) {
      if (entries.length < 2) { entries[0][1].dispose(); continue; }
      const merged = mergeGeometries(entries.map(([, g]) => g));
      for (const [child, g] of entries) { g.dispose(); if (merged) child.removeFromParent(); }
      if (merged) group.add(new THREE.Mesh(customGeo(merged), material));
    }
  }
  // Eyes: bright when awake, narrowed and dim when asleep. Used by both robots.
  function eyesOf(group, material, halos, color) {
    const bright = new THREE.Color(color);
    const dim = bright.clone().multiplyScalar(.22);
    return (asleep, open = 1) => {
      group.scale.y = asleep ? .16 : open;
      material.color.copy(asleep ? dim : bright);
      for (const h of halos) h.material.opacity = asleep ? .08 : h.userData.opacity;
    };
  }

  function robot(player = false) {
    const accent = player ? '#64ecf5' : rocky.scarf;
    const shell = paint(player ? '#6b819b' : rocky.stone);
    const trim = paint(accent);
    const eyeColor = player ? '#b9fbff' : rocky.eyes;
    const eyeMat = glowing(eyeColor);
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    group.scale.setScalar(player ? .84 : rocky.scale);
    softShadow(group, .95, .8, .62);

    // Legs and boots. Each foot is its own group so the walk cycle can step and rock it.
    const feet = [-.15, .15].map(x => {
      const foot = new THREE.Group();
      foot.position.set(x, .175, .055);
      group.add(foot);
      part(foot, tube(.045, .2), steel(), [0, .07, -.04]);
      part(foot, ball(.062, 1), gun(), [0, -.03, -.03]);
      part(foot, box(.21, .12, .29, .05), gun(), [0, -.09, .02]);
      part(foot, box(.215, .035, .3, .015), seam(), [0, -.15, .02]);
      part(foot, box(.15, .03, .06, .012), trim, [0, -.06, .16]);
      return foot;
    });

    // Hips, a flexible waist and the main torso shell.
    part(body, box(.36, .09, .24, .04), gun(), [0, .34, -.01]);
    for (const y of [.39, .43]) part(body, ring(.13, .022), seam(), [0, y, -.01], [Math.PI / 2, 0, 0]);
    part(body, tube(.12, .1), gun(), [0, .41, -.01]);
    part(body, box(.6, .4, .44, .12), shell, [0, .62, 0]);
    part(body, box(.612, .018, .452, .012), seam(), [0, .5, 0]);
    // Chest panel with rivets and a little three-light power gauge.
    part(body, box(.36, .2, .04, .03), trim, [0, .65, .215]);
    part(body, box(.2, .055, .02, .015), glass(), [0, .67, .238]);
    const leds = glowing('#9dff6a');
    for (const [i, x] of [-.06, 0, .06].entries()) part(body, box(.04, .028, .012, .006), i === 2 ? glowing('#3c5a3a') : leds, [x, .67, .248]);
    for (const x of [-.155, .155]) for (const y of [.57, .73]) part(body, ball(.012, 0), steel(), [x, y, .236]);
    for (const x of [-.27, .27]) for (const y of [.55, .7]) part(body, ball(.011, 0), steel(), [x * 1.04, y, .17]);
    // Battery pack on his back.
    part(body, box(.34, .26, .1, .04), gun(), [0, .63, -.25]);
    for (const y of [.58, .63, .68]) part(body, box(.24, .016, .02, .006), seam(), [0, y, -.3]);
    // Neck and his trademark orange scarf, now a padded collar with a tail.
    part(body, tube(.075, .12), gun(), [0, .86, 0]);
    part(body, ring(.13, .045), trim, [0, .83, 0], [Math.PI / 2, 0, 0]);
    part(body, box(.1, .2, .035, .015), trim, [.11, .72, -.19], [.25, 0, -.18]);

    // Head: a rounded TV-style shell with a dark glass visor, two glowing eyes and a small smile.
    const head = new THREE.Group();
    head.position.set(0, 1.08, 0);
    body.add(head);
    part(head, box(.68, .46, .52, .15), shell, [0, 0, 0]);
    part(head, box(.56, .33, .05, .09), seam(), [0, -.015, .238]);
    part(head, box(.52, .29, .05, .075), glass(), [0, -.015, .25]);
    part(head, box(.3, .03, .02, .01), glass(), [0, .2, .2], [-.55, 0, 0]);
    for (const x of [-.37, .37]) {
      part(head, tube(.1, .07), gun(), [x * .95, -.01, -.01], [0, 0, Math.PI / 2]);
      part(head, tube(.06, .09), trim, [x, -.01, -.01], [0, 0, Math.PI / 2]);
      part(head, ball(.014, 0), steel(), [x * 1.07, -.01, -.01]);
    }
    for (const x of [-.08, 0, .08]) part(head, box(.05, .015, .14, .006), seam(), [x, .23, -.06]);
    const eyes = new THREE.Group();
    eyes.position.set(0, .01, .278);
    head.add(eyes);
    for (const x of [-.115, .115]) part(eyes, box(.085, .11, .02, .035), eyeMat, [x, 0, 0]);
    const smile = part(head, ring(.045, .009, Math.PI * .8), eyeMat, [0, -.08, .278], [0, 0, Math.PI * 1.1]);
    smile.userData.keep = true;
    const eyeGlow = [halo(head, eyeColor, [-.115, .01, .3], .26, .45), halo(head, eyeColor, [.115, .01, .3], .26, .45)];
    // Antenna with a light on top that bobs as he walks.
    const antenna = new THREE.Group();
    antenna.position.set(-.19, .22, -.06);
    head.add(antenna);
    part(antenna, tube(.035, .04), gun(), [0, .02, 0]);
    part(antenna, tube(.011, .26, .008, 8), steel(), [0, .16, 0]);
    part(antenna, ball(.042, 2), glowing(accent), [0, .3, 0]).userData.keep = true;
    eyeGlow.push(halo(antenna, accent, [0, .3, 0], .2, .5));
    for (const h of eyeGlow) h.userData.opacity = h.material.opacity;

    // Arms: ball shoulders, steel upper arms, painted forearms and gunmetal hands, bent forward to hold things.
    const arms = [-1, 1].map(side => {
      const arm = new THREE.Group();
      arm.position.set(side * .37, .74, 0);
      body.add(arm);
      part(arm, ball(.085, 2), gun(), [0, 0, 0]);
      part(arm, tube(.042, .17), steel(), [0, -.1, 0]);
      const elbow = new THREE.Group();
      elbow.position.set(0, -.2, 0);
      elbow.rotation.x = -1.05;
      arm.add(elbow);
      part(elbow, ball(.055, 1), gun(), [0, 0, 0]);
      part(elbow, box(.105, .17, .11, .04), shell, [0, -.1, 0]);
      part(elbow, box(.11, .03, .115, .012), trim, [0, -.04, 0]);
      part(elbow, box(.1, .08, .09, .035), gun(), [0, -.21, 0]);
      for (const x of [-.03, .03]) part(elbow, box(.025, .05, .04, .01), gun(), [x, -.26, .02]);
      arm.userData.hand = elbow;
      return arm;
    });

    // Drink and food stay on the torso; the bag, chalk and guitar sit in his hands so they follow the arms.
    const drink = part(body, tube(.09, .26, .11, 13), matte('#bc8769'), [.38, .62, .42], [0, 0, -.19]);
    const food = part(body, tube(.16, .11, .17, 12), matte('#cd965c'), [.37, .57, .38]);
    const bag = new THREE.Group();
    arms[0].userData.hand.add(bag);
    bag.position.set(0, -.3, .04);
    bag.rotation.set(.25, .1, .15);
    part(bag, box(.2, .24, .14, .02), matte('#9dff6a'), [0, 0, 0]);
    part(bag, box(.14, .04, .02, .008), matte('#2d3c3a'), [0, .15, 0]);
    part(bag, box(.1, .1, .06, .01), matte(pet.tan), [.03, .16, .02]);
    const chalk = new THREE.Group();
    arms[1].userData.hand.add(chalk);
    chalk.position.set(0, -.3, .08);
    chalk.rotation.set(.2, 0, .4);
    part(chalk, box(.05, .05, .24, .015), glowing('#fff6cf'), [0, 0, .08]);
    const guitar = new THREE.Group();
    arms[1].userData.hand.add(guitar);
    guitar.position.set(.04, -.26, .02);
    guitar.rotation.set(Math.PI / 2, .35, .2);
    const wood = metal('wood', '#c9783f', 0, .45, { props: { envMapIntensity: .8 } });
    part(guitar, box(.26, .3, .07, .03), wood, [0, 0, 0]);
    part(guitar, box(.18, .2, .07, .03), wood, [0, .24, 0]);
    part(guitar, tube(.035, .02), seam(), [0, .1, .04], [Math.PI / 2, 0, 0]);
    part(guitar, box(.05, .5, .05, .01), matte('#4a3426'), [0, .62, 0]);
    part(guitar, box(.09, .12, .05, .015), matte('#4a3426'), [0, .92, 0]);
    drink.visible = food.visible = bag.visible = chalk.visible = guitar.visible = false;
    for (const mesh of [drink, food]) mesh.userData.keep = true;
    fuse(body);
    for (const foot of feet) fuse(foot);
    const eyesTo = eyesOf(eyes, eyeMat, eyeGlow, eyeColor);
    return { group, body, feet, drink, food, bag, chalk, guitar, head, arms, antenna,
      rest: eyesTo };
  }

  // Ricky: a long, low black and tan robot dachshund. Three body segments on accordion joints, hinged floppy ears,
  // short tan legs, a segmented wagging tail and glowing eyes. Same rig as before, so all his reactions still work.
  function sausageDog() {
    const black = paint(pet.coat);
    const tan = paint(pet.tan);
    const eyeMat = glowing(pet.eyes);
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    group.scale.setScalar(pet.scale);
    softShadow(group, .42, .85, .6);
    // One long sausage of glossy black plating, banded into segments by gunmetal rings, with panel seams and rivets.
    part(body, capsule(.112, .4), black, [0, .265, -.01], [Math.PI / 2, 0, 0], [1.02, 1, .96]);
    for (const z of [.11, -.035, -.175]) part(body, tube(.117, .026, .117, 18), gun(), [0, .265, z], [Math.PI / 2, 0, 0]);
    for (const z of [.17, .05, -.1, -.23]) for (const x of [-.106, .106]) part(body, ball(.009, 0), steel(), [x, .3, z]);
    // Tan chest bib and a tan patch under the tail, the way a black and tan coat falls.
    part(body, ball(.09, 2), tan, [0, .235, .225], null, [1, 1, .62]);
    part(body, ball(.05, 1), tan, [0, .225, -.25], null, [1, .8, .7]);
    part(body, capsule(.085, .3), tan, [0, .2, -.01], [Math.PI / 2, 0, 0], [1.18, 1, .56]);
    // Collar in Rocky's orange with a glowing tag.
    part(body, tube(.06, .11), gun(), [0, .35, .3], [-.6, 0, 0]);
    part(body, ring(.064, .017), paint(rocky.scarf), [0, .352, .305], [-.6 + Math.PI / 2, 0, 0]);
    part(body, box(.032, .036, .012, .005), glowing('#78edf5'), [0, .3, .345], [.3, 0, 0]);
    // Head: black skull, long tan muzzle with a black top, glossy nose, tan eyebrow dots and glowing eyes.
    const head = new THREE.Group();
    head.position.set(0, .41, .33);
    body.add(head);
    part(head, box(.17, .15, .17, .06), black, [0, 0, 0]);
    part(head, box(.1, .075, .15, .03), tan, [0, -.03, .13]);
    part(head, box(.085, .04, .14, .018), black, [0, .006, .125]);
    part(head, box(.102, .008, .1, .004), seam(), [0, -.045, .15]);
    part(head, ball(.028, 2), glass(), [0, -.002, .205], null, [1.15, .9, 1]);
    for (const x of [-.04, .04]) part(head, ball(.013, 1), tan, [x, .062, .075]);
    const eyes = new THREE.Group();
    eyes.position.set(0, .03, .087);
    head.add(eyes);
    for (const x of [-.042, .042]) part(eyes, box(.034, .03, .01, .01), eyeMat, [x, 0, 0]);
    const eyeGlow = [-.042, .042].map(x => halo(head, pet.eyes, [x, .03, .1], .09, .5));
    for (const h of eyeGlow) h.userData.opacity = h.material.opacity;
    const ears = [-1, 1].map(side => {
      const ear = new THREE.Group();
      ear.position.set(side * .085, .035, -.01);
      head.add(ear);
      part(ear, tube(.024, .03), gun(), [side * .006, 0, 0], [0, 0, Math.PI / 2]);
      part(ear, capsule(.046, .06), black, [side * .022, -.07, -.005], [.12, 0, 0], [.32, 1, 1]);
      part(ear, capsule(.03, .05), tan, [side * .011, -.07, 0], [.12, 0, 0], [.2, 1, 1]);
      part(ear, ball(.007, 0), steel(), [side * .034, -.012, 0]);
      ear.rotation.z = side * .12;
      return ear;
    });
    const legs = [[-.07, .19], [.07, .19], [-.07, -.19], [.07, -.19]].map(([x, z]) => {
      const leg = new THREE.Group();
      leg.position.set(x, .17, z);
      body.add(leg);
      part(leg, ball(.042, 1), gun(), [0, 0, 0]);
      part(leg, box(.05, .07, .06, .02), black, [0, -.04, 0]);
      part(leg, box(.046, .07, .055, .018), tan, [0, -.1, .006]);
      part(leg, box(.062, .03, .082, .012), gun(), [0, -.148, .016]);
      return leg;
    });
    const tail = new THREE.Group();
    tail.position.set(0, .3, -.3);
    body.add(tail);
    part(tail, ball(.03, 1), gun(), [0, 0, 0]);
    part(tail, tube(.022, .1, .018, 8), black, [0, .035, -.04], [-.85, 0, 0]);
    part(tail, tube(.017, .09, .012, 8), black, [0, .1, -.08], [-.35, 0, 0]);
    part(tail, ball(.022, 1), glowing(pet.tail), [0, .15, -.095]).userData.keep = true;
    const tongue = part(head, box(.035, .012, .05, .005), matte('#ff8a9a'), [0, -.07, .19]);
    tongue.userData.keep = true;
    tongue.visible = false;
    fuse(body);
    const pickables = [];
    group.traverse(obj => { if (obj.isMesh && !obj.material.transparent) pickables.push(obj); });
    return { group, body, head, ears, legs, tail, tongue, pickables, rest: eyesOf(eyes, eyeMat, eyeGlow, pet.eyes) };
  }

  return { robot, sausageDog };
}
