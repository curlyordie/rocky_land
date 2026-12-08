import * as THREE from 'three';
import { moonPosition, previewOverrides, skyDirection, sunPosition, weatherAt } from './sky-clock.js';

// Sky dome, sun and moon light, fog, rain, dust and the night glow of the neon. Runs only for the outdoor city scene.
const c = hex => new THREE.Color(hex);
// Palette keyed by sun elevation (degrees). Everything between two keys is blended.
const keys = [
  { at: -18, zenith: c('#070a24'), horizon: c('#22224a'), glow: c('#3a2c66'), hemi: c('#7c88d8'), ground: c('#3a2c4c'), hemiI: 1.7, sun: c('#000000'), sunI: 0, exposure: 1.16, neon: 1 },
  { at: -8, zenith: c('#0e1440'), horizon: c('#3b2d63'), glow: c('#7a4a8a'), hemi: c('#8a8ad6'), ground: c('#3e2e4c'), hemiI: 1.65, sun: c('#ff7a5a'), sunI: 0, exposure: 1.14, neon: 1 },
  { at: -2, zenith: c('#2a2f6e'), horizon: c('#d0688a'), glow: c('#ff8a5c'), hemi: c('#a88cc8'), ground: c('#4a3450'), hemiI: 1.3, sun: c('#ff8a5a'), sunI: .5, exposure: 1.08, neon: .95 },
  { at: 4, zenith: c('#3e5aa8'), horizon: c('#ffa477'), glow: c('#ffb36b'), hemi: c('#c4a8d8'), ground: c('#5c4652'), hemiI: 1.25, sun: c('#ffa463'), sunI: 2.0, exposure: 1.0, neon: .8 },
  { at: 12, zenith: c('#2f74dc'), horizon: c('#ffc890'), glow: c('#ffd29a'), hemi: c('#d2d4f0'), ground: c('#6e5e62'), hemiI: 1.3, sun: c('#ffd2a0'), sunI: 2.5, exposure: .98, neon: .55 },
  { at: 30, zenith: c('#1f6fe6'), horizon: c('#9fd6ff'), glow: c('#fff1d8'), hemi: c('#dde9ff'), ground: c('#7e7470'), hemiI: 1.35, sun: c('#fff1dc'), sunI: 2.8, exposure: .95, neon: .45 }
];
// What each kind of weather does to the sky. Values are blended between the current and next weather.
const weathers = {
  clear: { cloud: .12, fog: .02, tint: 0, rain: 0, dust: 0, sunDim: 0, wet: 0, haze: 0 },
  cloudy: { cloud: .78, fog: .02, tint: .25, rain: 0, dust: 0, sunDim: .55, wet: 0, haze: .12 },
  rain: { cloud: 1, fog: .034, tint: .5, rain: 1, dust: 0, sunDim: .8, wet: 1, haze: .3 },
  fog: { cloud: .35, fog: .085, tint: .9, rain: 0, dust: 0, sunDim: .55, wet: .35, haze: .9 },
  haze: { cloud: .15, fog: .04, tint: .55, rain: 0, dust: .15, sunDim: .3, wet: 0, haze: .55, sand: .45 },
  sandstorm: { cloud: .4, fog: .09, tint: 1, rain: 0, dust: 1, sunDim: .75, wet: 0, haze: 1, sand: 1 }
};
const fogTints = { grey: [c('#9aa6bb'), c('#262a40')], sand: [c('#d2a067'), c('#4a3226')] };

const skyVertex = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }`;
const skyFragment = `
  uniform vec3 zenith, horizon, glowColor, hazeColor, cloudLit, cloudShade, sunDir, moonDir;
  uniform float sunVis, moonVis, moonLight, stars, cloud, haze, time, flash;
  varying vec3 vDir;
  float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.), f.x), f.y);
  }
  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;
    float up = pow(clamp(y, 0., 1.), .5);
    vec3 col = mix(horizon, zenith, up);
    col = mix(col, horizon * .55, clamp(-y * 5., 0., 1.));
    float s = max(dot(d, sunDir), 0.);
    col += glowColor * (pow(s, 6.) * .45 + pow(s, 60.) * .5) * sunVis;
    // A broad warm band along the horizon on the sun's side at dawn and dusk.
    col += glowColor * exp(-abs(y) * 9.) * pow(max(dot(normalize(d.xz + 1e-4), normalize(sunDir.xz + 1e-4)), 0.), 2.) * .35 * sunVis;
    float disc = smoothstep(.99955, .99975, s);
    col += vec3(1.6, 1.4, 1.1) * disc * sunVis * (1. - cloud * .85);
    float m = dot(d, moonDir);
    float moonDisc = smoothstep(.99925, .99945, m);
    // Crescent: shade the side of the disc away from the light with a shifted second disc.
    vec3 shift = normalize(moonDir + normalize(cross(moonDir, vec3(0., 1., 0.))) * (1. - moonLight) * .06);
    float shadow = smoothstep(.99925, .99945, dot(d, shift)) * (1. - moonLight);
    col += vec3(.92, .94, 1.05) * moonDisc * (1. - shadow * .92) * moonVis * (1. - cloud * .8);
    col += vec3(.35, .4, .65) * pow(max(m, 0.), 90.) * moonVis * (.3 + moonLight * .7) * .5;
    if (y > 0.) {
      vec2 cell = floor(d.xz / (y + .35) * 160.);
      float star = step(.9965, h2(cell)) * (.55 + .45 * sin(time * 2. + h2(cell + 3.) * 40.));
      col += vec3(.9, .92, 1.) * star * stars * (1. - cloud) * smoothstep(0., .25, y);
    }
    vec2 uv = d.xz / (y + .16) * 1.4 + vec2(time * .006, time * .002);
    float n = noise(uv) * .55 + noise(uv * 2.3 + 7.) * .3 + noise(uv * 5.1 + 3.) * .15;
    float cover = smoothstep(1. - cloud * .82, 1.12 - cloud * .62, n + cloud * .25) * smoothstep(-.02, .16, y);
    vec3 cloudCol = mix(cloudShade, cloudLit, smoothstep(.35, .85, n) * .7 + pow(s, 4.) * .3 * sunVis);
    col = mix(col, cloudCol, cover * .92);
    col = mix(col, hazeColor, haze * (1. - up * .55));
    col += vec3(.75, .8, 1.) * flash * (.4 + cover);
    gl_FragColor = vec4(col, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function particles(count, kind) {
  const geometry = new THREE.BufferGeometry();
  const verts = kind === 'rain' ? 2 : 1;
  const seed = new Float32Array(count * verts * 3);
  const tip = new Float32Array(count * verts);
  for (let i = 0; i < count; i++) {
    const s = [Math.random(), Math.random(), Math.random()];
    for (let v = 0; v < verts; v++) {
      seed.set(s, (i * verts + v) * 3);
      tip[i * verts + v] = v;
    }
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * verts * 3), 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
  geometry.setAttribute('tip', new THREE.BufferAttribute(tip, 1));
  const uniforms = { time: { value: 0 }, center: { value: new THREE.Vector3() }, amount: { value: 0 }, color: { value: c(kind === 'rain' ? '#bcd2ff' : '#e2b27a') } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    blending: kind === 'rain' ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: kind === 'rain' ? `
      attribute vec3 seed; attribute float tip;
      uniform float time, amount; uniform vec3 center;
      varying float alpha;
      void main() {
        float box = 26.;
        vec3 p;
        p.x = center.x + mod(seed.x * box - center.x, box) - box * .5;
        p.z = center.z + mod(seed.z * box - center.z, box) - box * .5;
        p.y = mod(seed.y * 12. - time * (11. + seed.x * 4.), 12.) - .3;
        p += vec3(.06, .42, .03) * tip;
        alpha = step(seed.y, amount) * (.25 + seed.z * .3) * (1. - tip * .7);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }` : `
      attribute vec3 seed;
      uniform float time, amount; uniform vec3 center;
      varying float alpha;
      void main() {
        float box = 22.;
        vec3 p;
        p.x = center.x + mod(seed.x * box + time * (5. + seed.y * 4.) - center.x, box) - box * .5;
        p.z = center.z + mod(seed.z * box + sin(time * .7 + seed.x * 9.) * 1.5 - center.z, box) - box * .5;
        p.y = mod(seed.y * 6. + sin(time + seed.z * 20.) * .4, 6.);
        alpha = step(seed.y, amount) * (.25 + seed.z * .35);
        vec4 mv = viewMatrix * vec4(p, 1.);
        gl_PointSize = min(7., (1. + seed.x * 2.) * 14. / -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 color; varying float alpha;
      void main() {
        if (alpha <= 0.) discard;
        ${kind === 'rain' ? 'float a = alpha;' : 'float a = alpha * smoothstep(.5, .1, length(gl_PointCoord - .5));'}
        gl_FragColor = vec4(color, a);
      }`
  });
  const object = kind === 'rain' ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material);
  object.frustumCulled = false;
  object.renderOrder = 5;
  return { object, uniforms, geometry, material };
}

export function createAtmosphere({ scene, renderer, search = '', mobile = false }) {
  const forced = previewOverrides(search);
  const uniforms = {
    zenith: { value: c('#000') }, horizon: { value: c('#000') }, glowColor: { value: c('#000') }, hazeColor: { value: c('#000') },
    cloudLit: { value: c('#000') }, cloudShade: { value: c('#000') },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0, -1, 0) },
    sunVis: { value: 0 }, moonVis: { value: 0 }, moonLight: { value: 1 }, stars: { value: 0 }, cloud: { value: 0 }, haze: { value: 0 },
    time: { value: 0 }, flash: { value: 0 }
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16),
    new THREE.ShaderMaterial({ uniforms, vertexShader: skyVertex, fragmentShader: skyFragment, side: THREE.BackSide, depthWrite: false }));
  sky.frustumCulled = false;
  sky.name = 'sky';
  sky.renderOrder = -10;
  scene.add(sky);
  scene.background = null;
  const rain = particles(mobile ? 900 : 1800, 'rain');
  const dust = particles(mobile ? 700 : 1400, 'dust');
  scene.add(rain.object, dust.object);
  const { fill, key, rim } = scene.userData.lights;
  const moon = new THREE.DirectionalLight('#9fb4ff', 0);
  scene.add(moon, moon.target);
  scene.add(key.target);
  scene.fog = new THREE.FogExp2('#252939', .02);

  // Lit (neon) surfaces, glow pads, ground and street lamps, with their designed values so they can be scaled.
  let lit = [], pads = [], grounds = [], lamps = [];
  function refresh() {
    lit = []; pads = []; grounds = [];
    const seen = new Set();
    const skip = new Set(scene.userData.keepLit ?? []);
    for (const root of [scene.userData.set, scene.userData.skyline, ...(scene.userData.grown ?? [])]) {
      root?.traverse(obj => {
        const m = obj.material;
        if (!m || seen.has(m) || skip.has(m)) return;
        seen.add(m);
        if ((m.isMeshBasicMaterial || m.isSpriteMaterial) && m.blending === THREE.AdditiveBlending) pads.push([m, m.userData.opacity ??= m.opacity]);
        else if (m.isMeshBasicMaterial && m.toneMapped === false) lit.push([m, m.userData.color ??= m.color.clone()]);
        else if (m.userData.ground) grounds.push([m, m.userData.base ??= { color: m.color.clone(), roughness: m.roughness, metalness: m.metalness }]);
      });
    }
    lamps = (scene.userData.lamps ?? []).map(light => [light, light.userData.intensity ??= light.intensity]);
  }
  refresh();

  const mix = (out, key, a, b, t) => out[key].copy(a[key]).lerp(b[key], t);
  const palette = { zenith: c('#000'), horizon: c('#000'), glow: c('#000'), hemi: c('#000'), ground: c('#000'), sun: c('#000') };
  function paletteAt(elevation) {
    let i = keys.findIndex(k => k.at > elevation);
    if (i === -1) i = keys.length;
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(keys.length - 1, i)];
    const t = a === b ? 0 : (elevation - a.at) / (b.at - a.at);
    for (const k of ['zenith', 'horizon', 'glow', 'hemi', 'ground', 'sun']) mix(palette, k, a, b, t);
    palette.hemiI = a.hemiI + (b.hemiI - a.hemiI) * t;
    palette.sunI = a.sunI + (b.sunI - a.sunI) * t;
    palette.exposure = a.exposure + (b.exposure - a.exposure) * t;
    palette.neon = a.neon + (b.neon - a.neon) * t;
    return palette;
  }
  function weatherMix(now) {
    if (forced.weather) return { ...weathers[forced.weather], sand: weathers[forced.weather].sand ?? 0, strength: 1 };
    const w = weatherAt(now);
    const a = weathers[w.kind], b = weathers[w.next];
    const out = {};
    for (const k of Object.keys(weathers.clear).concat('sand')) {
      const av = (a[k] ?? 0) * (k === 'fog' || k === 'cloud' ? 1 : w.strength), bv = (b[k] ?? 0) * (k === 'fog' || k === 'cloud' ? 1 : w.nextStrength);
      out[k] = av + (bv - av) * w.blend;
    }
    return out;
  }

  const tmp = c('#000'), fogColor = c('#000'), sunVec = new THREE.Vector3(), moonVec = new THREE.Vector3();
  let clock = 0, flashLeft = 0, nextFlash = 4, state = {};
  function update(dt, camera) {
    clock += dt;
    const now = Date.now() + forced.offset;
    const sunPos = sunPosition(now), moonPos = moonPosition(now);
    sunVec.fromArray(skyDirection(sunPos));
    moonVec.fromArray(skyDirection(moonPos));
    const p = paletteAt(sunPos.elevation);
    const w = weatherMix(now);
    const day = THREE.MathUtils.smoothstep(sunPos.elevation, -6, 12);
    const moonUp = THREE.MathUtils.smoothstep(moonPos.elevation, -2, 8);
    const sunUp = THREE.MathUtils.smoothstep(sunPos.elevation, -4, 2);

    // Fog and haze tint: grey mist, or sand when it's dusty.
    tmp.copy(fogTints.grey[1]).lerp(fogTints.grey[0], day);
    fogColor.copy(fogTints.sand[1]).lerp(fogTints.sand[0], day);
    tmp.lerp(fogColor, w.sand ?? 0);
    fogColor.copy(p.horizon).lerp(tmp, Math.min(1, w.tint));
    scene.fog.color.copy(fogColor);
    scene.fog.density = w.fog;

    uniforms.zenith.value.copy(p.zenith).lerp(tmp, w.cloud * .45 + w.haze * .3);
    uniforms.horizon.value.copy(p.horizon).lerp(tmp, w.cloud * .35);
    uniforms.glowColor.value.copy(p.glow);
    uniforms.hazeColor.value.copy(fogColor);
    uniforms.cloudLit.value.copy(p.horizon).lerp(c('#ffffff'), .35 * day).lerp(tmp, w.tint * .5);
    uniforms.cloudShade.value.copy(p.zenith).lerp(tmp, .55).multiplyScalar(.8 + .2 * (1 - w.rain));
    uniforms.sunDir.value.copy(sunVec);
    uniforms.moonDir.value.copy(moonVec);
    uniforms.sunVis.value = sunUp * (1 - w.sunDim * .8);
    uniforms.moonVis.value = moonUp * (1 - day) * (1 - w.haze * .7);
    uniforms.moonLight.value = moonPos.light;
    uniforms.stars.value = (1 - day) * (1 - w.haze);
    uniforms.cloud.value = w.cloud;
    uniforms.haze.value = Math.min(1, w.haze * .85);
    uniforms.time.value = clock;

    // Lightning, now and then, when it's pouring.
    nextFlash -= dt;
    if (w.rain > .7 && nextFlash < 0) { flashLeft = .35; nextFlash = 9 + Math.random() * 16; }
    flashLeft = Math.max(0, flashLeft - dt);
    const flash = flashLeft > 0 ? (Math.sin(flashLeft * 60) > 0 ? .55 : .15) * (1 - day * .7) : 0;
    uniforms.flash.value = flash;

    fill.color.copy(p.hemi).lerp(tmp, w.tint * .35);
    fill.groundColor.copy(p.ground);
    fill.intensity = p.hemiI * (1 - w.cloud * .1) + flash * 2;
    key.color.copy(p.sun);
    key.intensity = p.sunI * (1 - w.sunDim);
    key.position.copy(sunVec).multiplyScalar(40).add(camera.position);
    key.target.position.copy(camera.position);
    moon.intensity = .9 * moonUp * (1 - day) * (.35 + .65 * moonPos.light) * (1 - w.sunDim * .6);
    moon.position.copy(moonVec).multiplyScalar(40).add(camera.position);
    moon.target.position.copy(camera.position);
    rim.intensity = .9 * (1 - day * .75);
    renderer.toneMappingExposure = p.exposure;

    // Neon and windows glow brighter as it gets dark (and a little more in gloomy weather).
    const neon = Math.min(1, p.neon + (w.cloud * .15 + w.haze * .15) * day);
    for (const [m, base] of lit) m.color.copy(base).multiplyScalar(Math.max(neon, m.userData.neonFloor ?? 0));
    for (const [m, base] of pads) m.opacity = base * (.15 + .85 * neon);
    for (const [light, base] of lamps) light.intensity = base * (.25 + .75 * neon);
    for (const [m, base] of grounds) {
      m.color.copy(base.color).multiplyScalar(1 - .3 * w.wet);
      m.roughness = base.roughness * (1 - .72 * w.wet);
      m.metalness = base.metalness + .35 * w.wet;
    }

    sky.position.copy(camera.position);
    rain.uniforms.time.value = clock;
    rain.uniforms.center.value.copy(camera.position);
    rain.uniforms.amount.value = w.rain;
    rain.object.visible = w.rain > .01;
    dust.uniforms.time.value = clock;
    dust.uniforms.center.value.copy(camera.position);
    dust.uniforms.amount.value = w.dust * .9;
    dust.uniforms.color.value.copy(fogColor).lerp(c('#ffffff'), .15);
    dust.object.visible = w.dust > .01;
    state = { sun: sunPos.elevation, weather: forced.weather ?? weatherAt(now).kind, day };
  }
  return {
    update, refresh,
    get state() { return state; },
    dispose() {
      sky.geometry.dispose(); sky.material.dispose();
      for (const p of [rain, dust]) { p.geometry.dispose(); p.material.dispose(); }
    }
  };
}
