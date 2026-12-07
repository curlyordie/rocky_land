import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pet, rocky, rockyStyle } from './world-config.js';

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

  // ---- Rocky, the cozy villager -------------------------------------------------------------
  // A chibi Animal Crossing-style character: big rounded head, small round body, stubby limbs,
  // dot eyes with a highlight, a tiny mouth and rosy cheeks. Two looks share one rig:
  //   'cozy-villager'  - an original honey-coloured bear cub in his orange scarf.
  //   'cozy-hailmary'  - a sandy pebble-skinned villager in an orange hoodie, with a pentagon shell
  //                      backpack and a little glowing sprout on his head (a nod to Rocky the Eridian).
  const RIM = '#a9c8ff';
  function soft(color, glow = .1, rim = .3) {
    const key = `soft${color}${glow}${rim}`;
    if (!shared.has(key)) {
      const m = new THREE.MeshStandardMaterial({ color, roughness: .82, metalness: 0, flatShading: true, emissive: color, emissiveIntensity: glow });
      // A soft cool rim light so he never goes murky against the dark street.
      m.onBeforeCompile = shader => {
        shader.uniforms.rimColor = { value: new THREE.Color(RIM) };
        shader.uniforms.rimPower = { value: rim };
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 rimColor;\nuniform float rimPower;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += rimColor * rimPower * pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.4);');
      };
      m.customProgramCacheKey = () => 'soft-rim';
      shared.set(key, own(m));
    }
    return shared.get(key);
  }
  const flat = color => own(new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  const blob = (r, d = 2) => ball(r, d);
  const box = (w, h, d) => cached(`bx${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
  const arcGeo = (r, t, arc = Math.PI) => cached(`ar${r},${t},${arc}`, () => new THREE.TorusGeometry(r, t, 4, 10, arc));
  const ringGeo = (r, t) => cached(`rg${r},${t}`, () => new THREE.TorusGeometry(r, t, 5, 12));

  function villager(player = false) {
    const A = rockyStyle === 'cozy-hailmary';
    const orange = rocky.scarf;
    const skinMat = soft(A ? '#cdb994' : '#eab67d');
    const specks = soft('#b8a587');
    const topMat = soft(A ? '#ff8a5c' : '#eab67d');
    const topDark = soft(A ? '#e9693f' : orange);
    const pantsMat = soft(A ? '#4a5594' : '#eab67d');
    const shoeMat = soft(A ? '#f6ead6' : '#bb7b4c');
    const creamMat = soft('#fff0d8', .3);
    const pinkMat = soft('#ff9fb0', .5, .2);
    const ink = flat('#2a1b26');
    const white = flat('#ffffff');
    const tint = player ? '#64ecf5' : orange;

    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    group.scale.setScalar(rocky.scale);
    softShadow(group, .85, .75, .55);

    // Stubby legs, pivoting at the hip, with round little shoes.
    const legs = [-1, 1].map(side => {
      const leg = new THREE.Group();
      leg.position.set(side * .11, .22, 0);
      body.add(leg);
      part(leg, cap(.075, .05, 3, 8), pantsMat, [0, -.07, 0]);
      part(leg, blob(.105), shoeMat, [0, -.16, .035], null, [1, .62, 1.38]);
      return leg;
    });

    // Small round body.
    part(body, blob(.27), topMat, [0, .43, 0], null, [1.02, 1, .9]);
    if (A) {
      part(body, blob(.12), topDark, [0, .3, .2], null, [1.5, .6, .45]);                       // hoodie pocket
      part(body, ringGeo(.2, .065), topDark, [0, .66, 0], [Math.PI / 2, 0, 0]);               // hood ring
      part(body, blob(.2), topDark, [0, .6, -.17], null, [1.2, .85, .6]);                      // hood resting behind
      for (const x of [-.045, .045]) part(body, tube(.012, .1, .012, 5), creamMat, [x, .54, .245]);
    } else {
      part(body, ball(.2, 2), creamMat, [0, .38, .1], null, [1.0, 1.08, .78]);                    // cream belly
      part(body, blob(.075), skinMat, [0, .26, -.26], null, [1, 1, 1]);                        // tail
    }

    // Scarf: his trademark orange, now a chunky cosy one (the bear wears it; the hoodie villager has a tail of it).
    if (!A) {
      part(body, ringGeo(.225, .095), topDark, [0, .66, 0], [Math.PI / 2, 0, 0]);
      part(body, cap(.065, .17, 3, 8), topDark, [.17, .5, .17], [-.2, 0, -.18], [1, 1, .65]);
      part(body, tube(.07, .04, .045, 8), creamMat, [.19, .37, .18], [-.2, 0, -.18]);
    } else {
      part(body, ringGeo(.215, .04), soft(orange), [0, .7, 0], [Math.PI / 2, 0, 0]);
    }

    // Arms: sleeves swing from the shoulder, with a hand group at the end for carrying things.
    const arms = [];
    const hands = [];
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * .27, .59, 0);
      body.add(arm);
      part(arm, cap(.07, .1, 3, 8), A ? topMat : skinMat, [0, -.11, 0]);
      const hand = new THREE.Group();
      hand.position.set(0, -.235, 0);
      arm.add(hand);
      part(hand, blob(.075, 1), A ? skinMat : creamMat, [0, 0, 0]);
      arms.push(arm);
      hands.push(hand);
    }

    // Head: big, round and gently faceted.
    const head = new THREE.Group();
    head.position.set(0, .91, 0);
    body.add(head);
    const HX = .36 * 1.1, HY = .36 * .96, HZ = .36;
    part(head, blob(.36), skinMat, [0, 0, 0], null, [1.1, .96, 1]);
    // Face: dot eyes with a highlight, a small smile, rosy cheeks.
    const eyes = new THREE.Group();
    eyes.position.set(0, A ? -.03 : .03, .345);
    head.add(eyes);
    for (const x of [-.15, .15]) {
      part(eyes, blob(.05, 1), ink, [x, 0, 0], null, [.85, 1.25, .45]);
      part(eyes, blob(.017, 0), white, [x + .014, .025, .02]);
    }
    const lids = new THREE.Group();
    lids.position.set(0, A ? -.03 : .03, .35);
    head.add(lids);
    for (const x of [-.15, .15]) part(lids, arcGeo(.04, .011), ink, [x, .0, 0], [0, 0, Math.PI]);
    lids.visible = false;
    for (const x of [-1, 1]) {
      const cheek = part(head, blob(.065, 1), pinkMat, [x * .235, A ? -.11 : -.08, .265], [0, x * .55, 0], [1.1, .68, .4]);
      cheek.userData.keep = false;
    }
    if (A) {
      part(head, arcGeo(.045, .011), ink, [0, -.155, .33], [0, 0, Math.PI]);
    } else {
      // Bear: round ears with pink insides, cream muzzle and a button nose.
      for (const x of [-1, 1]) {
        part(head, blob(.125), skinMat, [x * .27, .3, -.03], null, [1, 1, .6]);
        part(head, blob(.075), soft('#f6a0a8', .4), [x * .27, .3, .03], null, [1, 1, .5]);
      }
      part(head, blob(.13), creamMat, [0, -.1, .3], null, [1.25, .85, .8]);
      part(head, blob(.036, 1), soft('#4a3040', .1, .2), [0, -.045, .395], null, [1.3, .9, .9]);
      part(head, arcGeo(.04, .01), ink, [0, -.122, .402], [0, 0, Math.PI]);
    }

    // Sprout vent + shell backpack: the hail-mary nods.
    let ventGlow = null;
    const ventMat = flat(rocky.vent);
    const sprout = new THREE.Group();
    sprout.position.set(0, .3, 0);
    head.add(sprout);
    if (A) {
      let seed = 11;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 24; i++) {
        const th = rnd() * Math.PI * 2, ph = Math.acos(1 - rnd() * 1.5);
        const d = new THREE.Vector3(Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th));
        if (d.z > .25 && d.y < .6) continue;
        part(head, blob(.026 + rnd() * .014, 0), specks, [d.x * HX * .985, d.y * HY * .985, d.z * HZ * .985], null, [1, .7, 1]);
      }
      part(sprout, tube(.014, .13, .018, 5), skinMat, [0, .06, 0]);
      for (const x of [-1, 1]) part(sprout, blob(.032, 0), soft('#cdbb9d'), [x * .035, .12, 0], [0, 0, x * .6], [1.4, .7, .8]);
      const bulb = part(sprout, blob(.045, 1), ventMat, [0, .165, 0]);
      bulb.userData.keep = true;
      ventGlow = halo(sprout, rocky.vent, [0, .165, 0], .3, .6);
      // Pentagon carapace backpack.
      const shell = new THREE.Group();
      shell.position.set(0, .45, -.3);
      shell.rotation.x = -Math.PI / 2;
      body.add(shell);
      part(shell, pent(.11, .19, .15), soft('#b3a68e'), [0, 0, 0]);
      part(shell, pent(.125, .15, .045), soft(orange), [0, .09, 0]);
      part(shell, pent(.055, .075, .05), soft('#fff0d8', .3), [0, .125, 0]);
      for (const x of [-1, 1]) part(body, cap(.035, .09, 3, 6), soft('#a89c86'), [x * .16, .5, -.2], [.3, 0, x * .5]);   // shoulder straps
    } else {
      sprout.visible = false;
    }

    // Things he carries: the shopping bag (one hand), chalk / cup / bowl (the other) and a guitar across his front.
    const bag = new THREE.Group();
    hands[0].add(bag);
    bag.position.set(0, -.04, .02);
    part(bag, blob(.13, 1), soft('#9dff6a', .35), [0, -.14, 0], null, [.85, 1, .62]);
    part(bag, box(.17, .035, .09), soft('#2d3c3a'), [0, -.01, 0]);
    part(bag, blob(.055, 1), soft(pet.tan, .3), [.03, -.03, .02]);
    const chalk = new THREE.Group();
    hands[1].add(chalk);
    chalk.position.set(0, -.01, .07);
    part(chalk, cap(.014, .1, 2, 6), flat('#fff6cf'), [0, 0, 0], [Math.PI / 2, 0, 0]);
    const drink = new THREE.Group();
    hands[1].add(drink);
    drink.position.set(0, .0, .06);
    part(drink, tube(.05, .13, .06, 8), soft('#bc8769', .3), [0, 0, 0]);
    part(drink, tube(.052, .02, .052, 8), soft('#fff0d8', .3), [0, .07, 0]);
    const food = new THREE.Group();
    hands[1].add(food);
    food.position.set(0, -.01, .08);
    part(food, tube(.1, .05, .075, 8), soft('#cd965c', .3), [0, 0, 0]);
    part(food, tube(.08, .02, .08, 8), soft('#f1d3a1', .3), [0, .03, 0]);
    const guitar = new THREE.Group();
    guitar.position.set(.02, .36, .3);
    guitar.rotation.z = .55;
    body.add(guitar);
    const wood = soft('#d98a4c', .3);
    part(guitar, tube(.13, .06, .13, 8), wood, [0, 0, 0], [Math.PI / 2, 0, 0]);
    part(guitar, tube(.09, .06, .09, 8), wood, [0, .17, 0], [Math.PI / 2, 0, 0]);
    part(guitar, tube(.035, .02, .035, 8), soft('#2b2238', .1), [0, .06, .032], [Math.PI / 2, 0, 0]);
    part(guitar, box(.045, .36, .035), soft('#5a3d2c', .2), [0, .43, 0]);
    part(guitar, box(.085, .1, .04), soft('#5a3d2c', .2), [0, .66, 0]);
    const quilt = { visible: false };
    drink.visible = food.visible = bag.visible = chalk.visible = guitar.visible = false;
    fuse(body);

    const seed2 = Math.random() * 10;
    const setArm = (arm, side, fwd, out = .12) => arm.rotation.set(-fwd, 0, side * out);
    function animate({ moving = false, pace = 9, elapsed = 0, still = false, hold = null, asleep = false, scribble = 0 } = {}) {
      const t = elapsed + seed2;
      quilt.visible = asleep;
      if (asleep) {
        // Tucked up on his back, hands on his tummy, eyes closed.
        body.rotation.set(-Math.PI / 2, 0, 0);
        body.position.set(0, still ? 0 : Math.sin(elapsed * 1.3) * .008, 0);
        body.scale.set(1, 1, 1);
        head.rotation.set(0, 0, .1);
        for (const leg of legs) leg.rotation.set(0, 0, 0);
        setArm(arms[0], -1, .75, -.3);
        setArm(arms[1], 1, .75, -.3);
        eyes.visible = false;
        lids.visible = true;
        sprout.rotation.z = 0;
        return;
      }
      body.rotation.set(0, 0, 0);
      eyes.visible = true;
      lids.visible = false;
      const sway = moving && !still ? Math.sin(elapsed * pace) : 0;
      const bounce = still ? 0 : moving ? Math.abs(Math.cos(elapsed * pace)) * .07 : 0;
      body.position.set(0, bounce, 0);
      const breathe = still ? 0 : Math.sin(t * 1.9) * .014;
      body.scale.set(1 - breathe * .5, 1 + breathe, 1 - breathe * .5);
      body.rotation.z = moving ? sway * .06 : (still ? 0 : Math.sin(t * .7) * .015);
      head.rotation.set(still ? 0 : Math.sin(t * .8) * .03, 0, moving ? -sway * .08 : (still ? 0 : Math.sin(t * .6) * .06));
      legs[0].rotation.x = sway * .65;
      legs[1].rotation.x = -sway * .65;
      let l = [sway * .55 + .04, .12], r = [-sway * .55 + .04, .12];
      if (!moving && !still) { l = [Math.sin(t * 1.1) * .05 + .03, .12]; r = [Math.sin(t * 1.1 + 1) * .05 + .03, .12]; }
      setArm(arms[0], -1, l[0], l[1]);
      setArm(arms[1], 1, r[0], r[1]);
      if (hold === 'bag') setArm(arms[0], -1, .2 + (moving ? sway * .06 : 0), .08);
      if (hold === 'chalk') setArm(arms[1], 1, 1.3 + scribble * .14, -.05 + scribble * .06);
      if (hold === 'drink' || hold === 'food') {
        const sip = elapsed % 8;
        setArm(arms[1], 1, sip < 1.8 && !still ? 1.15 + Math.sin(sip / 1.8 * Math.PI) * .6 : 1.0, -.1);
      }
      if (hold === 'guitar') {
        const strum = still ? 0 : Math.sin(elapsed * 9) * .1;
        setArm(arms[0], -1, 1.0, .3);
        setArm(arms[1], 1, 1.05 + strum, -.3);
        body.rotation.z = still ? 0 : Math.sin(elapsed * 4) * .035;
        head.rotation.z = still ? 0 : Math.sin(elapsed * 4 + 1) * .08;
      }
      // Blink every few seconds.
      eyes.scale.y = !still && (t % 4.3) < .13 ? .12 : 1;
      if (A) {
        sprout.rotation.z = still ? 0 : (moving ? sway * .2 : Math.sin(t * 1.4) * .08);
        ventGlow.material.opacity = (.55 + (still ? 0 : Math.sin(t * 2.2) * .15)) * (hold === 'guitar' ? 1.15 : 1);
      }
    }
    function rest(asleep) {
      if (A) ventGlow.material.opacity = asleep ? .15 : .6;
    }

    return { group, body, head, arms, legs, hands, drink, food, bag, chalk, guitar, animate, rest };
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

  return { villager, dachshund };
}
