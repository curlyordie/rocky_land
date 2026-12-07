import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pet, rocky } from './world-config.js';

// Rocky is a cute, low-poly Eridian: a rounded pentagonal carapace, five stubby
// jointed legs that also work as hands, and no face. Expressiveness comes from
// bounce, tilts and leg gestures. Ricky is a smoother, more lifelike black and
// tan dachshund who still lives under the same neon lights.

function coatReflections() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 128 });
  const c = canvas.getContext('2d');
  const sky = c.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, '#3a4468');
  sky.addColorStop(.5, '#2a2640');
  sky.addColorStop(1, '#141320');
  c.fillStyle = sky;
  c.fillRect(0, 0, 256, 128);
  c.filter = 'blur(6px)';
  c.globalAlpha = .7;
  c.fillStyle = '#64e8fc'; c.fillRect(90, 44, 28, 16);
  c.fillStyle = '#f697aa'; c.fillRect(150, 42, 32, 14);
  c.fillStyle = '#ffcba4'; c.fillRect(200, 48, 20, 12);
  c.globalAlpha = 1;
  c.filter = 'none';
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function characterKit({ customGeo, own, useTexture, glowTexture }) {
  let env;
  const shared = new Map();
  const track = texture => {
    const t = useTexture(texture.image);
    t.mapping = texture.mapping;
    t.colorSpace = texture.colorSpace;
    t.wrapS = texture.wrapS;
    t.wrapT = texture.wrapT;
    texture.dispose();
    return t;
  };
  const envMap = () => (env ??= track(coatReflections()));
  function mat(key, props) {
    if (!shared.has(key)) shared.set(key, own(new THREE.MeshStandardMaterial(props)));
    return shared.get(key);
  }
  const stone = color => mat('stone' + color, { color, roughness: .72, metalness: .16, flatShading: true });
  const band = color => mat('band' + color, { color, roughness: .55, metalness: .08, flatShading: true });
  const fur = (key, color, roughness, metalness = .04) =>
    mat(key, { color, roughness, metalness, envMap: envMap(), envMapIntensity: .45, flatShading: false });
  const glowing = color => own(new THREE.MeshBasicMaterial({ color, toneMapped: false }));

  const geos = new Map();
  const cached = (key, make) => { if (!geos.has(key)) geos.set(key, customGeo(make())); return geos.get(key); };
  const tube = (r, h, top = r, n = 8) => cached(`c${r},${h},${top},${n}`, () => new THREE.CylinderGeometry(top, r, h, n));
  const ball = (r, d = 1) => cached(`s${r},${d}`, () => new THREE.IcosahedronGeometry(r, d));
  const smoothBall = (r, s = 16) => cached(`sb${r},${s}`, () => new THREE.SphereGeometry(r, s, s));
  const cap = (r, l, c = 4, s = 10) => cached(`p${r},${l},${c},${s}`, () => new THREE.CapsuleGeometry(r, l, c, s));
  const cone = (r, h, n = 5) => cached(`n${r},${h},${n}`, () => new THREE.ConeGeometry(r, h, n));
  const pent = (rTop, rBot, h) => cached(`g${rTop},${rBot},${h}`, () => new THREE.CylinderGeometry(rTop, rBot, h, 5));

  function part(parent, geo, material, [x, y, z], rot, scale) {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    if (rot) mesh.rotation.set(...rot);
    if (scale) mesh.scale.set(...scale);
    parent.add(mesh);
    return mesh;
  }
  function halo(parent, color, [x, y, z], size, opacity = .55) {
    const sprite = new THREE.Sprite(own(new THREE.SpriteMaterial({
      map: glowTexture(), color, transparent: true, opacity,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
    })));
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(size);
    sprite.userData.opacity = opacity;
    parent.add(sprite);
    return sprite;
  }
  function softShadow(parent, w, d, opacity) {
    const m = own(new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#000000', transparent: true, opacity, depthWrite: false }));
    const mesh = part(parent, cached('plane', () => new THREE.PlaneGeometry(1, 1)), m, [0, .022, 0], [-Math.PI / 2, 0, 0], [w, d, 1]);
    mesh.renderOrder = -1;
    return mesh;
  }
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

  // Five stubby legs around a rounded pentagonal shell. One slightly lead-facing pair
  // gives him a front, even though the body itself has no face.
  function eridian(player = false) {
    const shell = stone(player ? '#9aaec0' : rocky.stone);
    const dark = stone(rocky.shade);
    const trim = band(player ? '#64ecf5' : rocky.scarf);
    const ventColor = player ? '#b9fbff' : rocky.vent;
    const ventMat = glowing(ventColor);
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    group.scale.setScalar(rocky.scale);
    softShadow(group, 1.15, 1.15, .58);

    // Main shell, a slightly rounded pentagon, with a smaller cap and a glowing voice vent.
    part(body, pent(.5, .56, .34), shell, [0, .6, 0]);
    part(body, pent(.56, .58, .1), shell, [0, .42, 0]);
    part(body, pent(.36, .44, .16), shell, [0, .82, 0]);
    part(body, pent(.22, .3, .08), dark, [0, .92, 0]);
    part(body, pent(.58, .6, .14), trim, [0, .56, 0]);
    // A little scarf tail hanging off the band, so he still feels like Rocky.
    part(body, tube(.035, .18, .022, 5), trim, [.2, .48, -.5], [.95, .35, 0]);
    part(body, ball(.05, 1), trim, [.22, .4, -.58]);
    // Craggy knobs on the pentagon's corners.
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + i * Math.PI * 2 / 5;
      part(body, ball(.055, 0), dark, [Math.sin(a) * .5, .74, Math.cos(a) * .5]);
    }
    const head = new THREE.Group();
    head.position.set(0, .98, 0);
    body.add(head);
    part(head, pent(.14, .2, .06), dark, [0, 0, 0]);
    const vent = part(head, tube(.08, .06, .055, 5), ventMat, [0, .04, 0]);
    vent.userData.keep = true;
    const glow = halo(head, ventColor, [0, .1, 0], .55, .7);

    // Legs sit between the pentagon's faces, two slightly forward so he has a facing.
    const feet = [];
    const hands = [];
    const legAngles = [-36, 36, 108, 180, -108].map(d => d * Math.PI / 180);
    for (const [i, angle] of legAngles.entries()) {
      const leg = new THREE.Group();
      leg.position.set(Math.sin(angle) * .4, .46, Math.cos(angle) * .4);
      leg.rotation.y = angle;
      body.add(leg);
      part(leg, ball(.1, 1), dark, [0, 0, 0]);
      part(leg, tube(.07, .28, .09, 6), shell, [0, -.14, .01], [.25, 0, 0]);
      const elbow = new THREE.Group();
      elbow.position.set(0, -.28, .05);
      elbow.rotation.x = .35;
      leg.add(elbow);
      part(elbow, ball(.08, 1), dark, [0, 0, 0]);
      part(elbow, tube(.06, .26, .07, 6), shell, [0, -.14, 0]);
      const hand = new THREE.Group();
      hand.position.set(0, -.28, 0);
      elbow.add(hand);
      part(hand, ball(.055, 1), dark, [0, 0, 0]);
      for (const spread of [-.45, 0, .45]) {
        const finger = part(hand, cone(.028, .11, 3), dark, [Math.sin(spread) * .05, -.08, Math.cos(spread) * .02], [Math.PI, 0, spread]);
        finger.userData.keep = true;
      }
      feet.push(leg);
      hands.push(hand);
      fuse(leg);
    }

    const drink = part(body, tube(.09, .26, .11, 8), band('#bc8769'), [.42, .42, .42], [0, 0, -.19]);
    const food = part(body, tube(.16, .11, .17, 8), band('#cd965c'), [.4, .38, .4]);
    const bag = new THREE.Group();
    hands[4].add(bag);
    bag.position.set(0, -.08, .06);
    bag.rotation.set(.2, 0, .15);
    part(bag, tube(.09, .2, .1, 6), band('#9dff6a'), [0, 0, 0]);
    part(bag, tube(.02, .04, .02, 6), band('#2d3c3a'), [0, .12, 0]);
    part(bag, ball(.05, 1), fur('kibble', pet.tan, .6), [.03, .12, .02]);
    const chalk = new THREE.Group();
    hands[1].add(chalk);
    chalk.position.set(0, -.08, .05);
    part(chalk, tube(.02, .16, .016, 6), glowing('#fff6cf'), [0, 0, 0], [Math.PI / 2, 0, 0]);
    const guitar = new THREE.Group();
    hands[1].add(guitar);
    guitar.position.set(.04, -.08, .14);
    guitar.rotation.set(1.0, .35, .15);
    const wood = band('#c9783f');
    part(guitar, tube(.13, .08, .13, 6), wood, [0, 0, 0], [Math.PI / 2, 0, 0], [1, .55, 1.15]);
    part(guitar, tube(.09, .06, .09, 6), wood, [0, .18, 0], [Math.PI / 2, 0, 0], [1, .5, 1]);
    part(guitar, tube(.02, .42, .02, 5), band('#4a3426'), [0, .46, 0]);
    part(guitar, tube(.04, .06, .04, 5), band('#4a3426'), [0, .7, 0]);
    drink.visible = food.visible = bag.visible = chalk.visible = guitar.visible = false;
    for (const mesh of [drink, food]) mesh.userData.keep = true;
    fuse(body);

    const restLift = 0;
    const restTilt = .35;
    function setLeg(leg, lift, reach = 0) {
      leg.rotation.x = lift;
      leg.children.forEach(child => { if (child.isGroup) child.rotation.x = restTilt + reach; });
    }

    function animate({ moving = false, pace = 9, elapsed = 0, still = false, hold = null, asleep = false, scribble = 0 } = {}) {
      if (asleep) {
        body.position.y = -.16;
        body.rotation.set(.15, 0, .04);
        head.rotation.set(.18, 0, 0);
        for (const [i, leg] of feet.entries()) {
          setLeg(leg, 1.35, .55);
          leg.rotation.z = (i === 0 || i === 4 ? -1 : i === 1 || i === 2 ? 1 : 0) * .35;
        }
        return;
      }
      body.rotation.z = 0;
      const swing = moving && !still ? Math.sin(elapsed * pace) : 0;
      const bob = still ? 0 : moving ? Math.abs(swing) * .05 : Math.sin(elapsed * 1.7) * .02;
      body.position.y = restLift + bob;
      body.rotation.x = still ? 0 : moving ? swing * .05 : Math.sin(elapsed * .8) * .04;
      body.rotation.y = still ? 0 : Math.sin(elapsed * .5) * .05;
      head.rotation.set(still ? 0 : Math.sin(elapsed * .9) * .06, 0, 0);
      for (const [i, leg] of feet.entries()) {
        const phase = elapsed * pace + i * Math.PI * 2 / 2.5;
        const step = moving && !still ? Math.sin(phase) : 0;
        let lift = (moving ? .15 : 0) + step * (moving ? .45 : 0) + (still || !moving ? Math.sin(elapsed * 1.4 + i) * .025 : 0);
        let reach = step * .2;
        const isBag = hold === 'bag' && i === 4;
        const isRight = (hold === 'chalk' || hold === 'guitar' || hold === 'drink' || hold === 'food') && i === 1;
        if (isBag) { lift = .85; reach = .15; }
        if (isRight) {
          lift = hold === 'chalk' ? 1.05 + scribble * .2 : hold === 'guitar' ? .9 : .95;
          reach = hold === 'chalk' ? scribble * .35 : .2;
        }
        if (hold === 'drink' && i === 1) {
          const sip = elapsed % 8;
          lift += sip < 1.8 && !still ? Math.sin(sip / 1.8 * Math.PI) * .35 : 0;
        }
        setLeg(leg, lift, reach);
        leg.rotation.z = 0;
      }
    }

    const ventBright = new THREE.Color(ventColor);
    const ventDim = ventBright.clone().multiplyScalar(.22);
    function rest(asleep) {
      ventMat.color.copy(asleep ? ventDim : ventBright);
      glow.material.opacity = asleep ? .1 : glow.userData.opacity;
    }

    // Dummy hooks so older pose code can be swapped gradually: two "arms" are
    // just the front legs, "antenna" is the vent, "feet" are all five legs.
    return {
      group, body, head, feet, arms: [feet[4], feet[1]], antenna: head,
      drink, food, bag, chalk, guitar, animate, rest
    };
  }

  // A smoother black and tan miniature dachshund. Same rig as before (body, head,
  // floppy ears, four short legs, wagging tail, tongue) so every reaction still works.
  function dachshund() {
    const black = fur('coat', pet.coat, .38, .06);
    const tan = fur('tan', pet.tan, .5, .03);
    const leather = fur('nose', pet.nose, .28, .15);
    const eyeWhite = fur('sclera', '#f3ebe0', .45, 0);
    const iris = fur('iris', '#4a2c18', .4, .08);
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    group.scale.setScalar(pet.scale);
    softShadow(group, .42, .9, .55);

    part(body, cap(.13, .42, 6, 14), black, [0, .28, -.02], [Math.PI / 2, 0, 0], [1, 1, .92]);
    part(body, cap(.09, .3, 5, 12), tan, [0, .2, .02], [Math.PI / 2, 0, 0], [1.15, 1, .55]);
    part(body, smoothBall(.1, 14), tan, [0, .24, .26], null, [1.05, .9, .7]);
    part(body, smoothBall(.07, 12), tan, [0, .24, -.28], null, [1.1, .75, .7]);
    part(body, tube(.09, .05, .09, 16), band(rocky.scarf), [0, .34, .24], [-.7, 0, 0]);
    part(body, tube(.02, .03, .02, 8), glowing('#78edf5'), [0, .3, .34], [.4, 0, 0]);

    const head = new THREE.Group();
    head.position.set(0, .42, .36);
    body.add(head);
    part(head, smoothBall(.11, 16), black, [0, .01, -.02], null, [1.05, .95, 1]);
    part(head, cap(.055, .1, 5, 12), tan, [0, -.025, .1], [Math.PI / 2, 0, 0], [1.05, 1, .95]);
    part(head, cap(.038, .08, 4, 10), black, [0, .008, .08], [Math.PI / 2, 0, 0]);
    part(head, smoothBall(.03, 12), leather, [0, -.01, .18], null, [1.15, .9, 1]);
    for (const x of [-.048, .048]) part(head, smoothBall(.018, 8), tan, [x, .075, .03]);
    const eyes = new THREE.Group();
    eyes.position.set(0, .035, .08);
    head.add(eyes);
    const lids = [];
    for (const x of [-.045, .045]) {
      part(eyes, smoothBall(.022, 10), eyeWhite, [x, 0, 0]);
      part(eyes, smoothBall(.014, 8), iris, [x, 0, .012]);
      part(eyes, smoothBall(.007, 6), leather, [x, -.002, .02]);
      part(eyes, smoothBall(.004, 6), glowing('#fff6e8'), [x + .005, .006, .024]);
      const lid = part(head, cap(.024, .01, 4, 8), black, [x, .045, .09], [1.1, 0, 0], [1.2, .6, 1]);
      lid.visible = false;
      lids.push(lid);
    }

    const ears = [-1, 1].map(side => {
      const ear = new THREE.Group();
      ear.position.set(side * .09, .06, -.02);
      head.add(ear);
      part(ear, cap(.045, .08, 4, 10), black, [side * .02, -.08, 0], [.25, 0, side * .15], [.55, 1, 1]);
      part(ear, cap(.028, .06, 3, 8), tan, [side * .01, -.08, .01], [.25, 0, side * .15], [.4, 1, .8]);
      ear.rotation.z = side * .18;
      return ear;
    });

    const legs = [[-.075, .2], [.075, .2], [-.075, -.2], [.075, -.2]].map(([x, z]) => {
      const leg = new THREE.Group();
      leg.position.set(x, .18, z);
      body.add(leg);
      part(leg, cap(.04, .05, 3, 8), black, [0, -.02, 0]);
      part(leg, cap(.038, .06, 3, 8), tan, [0, -.1, .008]);
      part(leg, smoothBall(.04, 10), tan, [0, -.15, .02], null, [1.15, .7, 1.25]);
      return leg;
    });

    const tail = new THREE.Group();
    tail.position.set(0, .32, -.32);
    body.add(tail);
    part(tail, cap(.025, .1, 3, 8), black, [0, .04, -.05], [-.8, 0, 0]);
    part(tail, cap(.018, .08, 3, 8), black, [0, .1, -.12], [-.35, 0, 0]);
    const tongue = part(head, cap(.012, .04, 3, 8), fur('tongue', '#ff8a9a', .55, 0), [0, -.07, .18], [Math.PI / 2, 0, 0]);
    tongue.visible = false;
    fuse(body);
    const pickables = [];
    group.traverse(obj => { if (obj.isMesh && !obj.material.transparent) pickables.push(obj); });

    function rest(asleep, open = 1) {
      eyes.visible = !asleep && open > .3;
      for (const lid of lids) lid.visible = asleep || open <= .3;
    }

    return { group, body, head, ears, legs, tail, tongue, pickables, rest };
  }

  return { eridian, dachshund };
}
