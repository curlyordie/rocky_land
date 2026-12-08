import * as THREE from 'three';

// The storybook material set: painted maps tinted by vertex colour, glass that reflects the sky by day and glows
// warm at night, and neon that is only coloured glass in daylight and lights up after dusk.
export function makeMaterials({ painter, own }) {
  const cache = new Map();
  const glowing = []; // [material, dayIntensity, nightIntensity]
  const remember = (key, make) => { if (!cache.has(key)) cache.set(key, own(make())); return cache.get(key); };
  function surface(kind, { roughness = .86, normalScale = .7, side = THREE.FrontSide } = {}) {
    return remember(`s:${kind}:${roughness}:${normalScale}:${side}`, () => {
      const { map, normalMap } = painter.paint(kind);
      return new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(normalScale, normalScale), vertexColors: true, roughness, metalness: 0, side });
    });
  }
  // Painted but untextured: small metal and trim pieces.
  const plain = (roughness = .6, metalness = 0) => remember(`p:${roughness}:${metalness}`, () =>
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness }));
  function glass(lit = true, glow = '#ffbf73') {
    return remember(`g:${lit}:${glow}`, () => {
      const m = new THREE.MeshStandardMaterial({ color: '#30425a', roughness: .12, metalness: .2, emissive: glow, emissiveIntensity: 0, envMapIntensity: 1.4 });
      if (lit) glowing.push([m, .05, 1.25]);
      return m;
    });
  }
  // Neon tube: coloured glass by day, bright after dark (bloom picks it up on the high tier).
  function neon(color) {
    return remember(`n:${color}`, () => {
      const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), .35), roughness: .25, emissive: color, emissiveIntensity: 0 });
      glowing.push([m, .25, 3.2]);
      return m;
    });
  }
  // A painted sign whose letters light up at night.
  function sign(texture, { night = 2.2, glow = '#ffd9a0' } = {}) {
    return remember(`sign:${texture.map.uuid}`, () => {
      const m = new THREE.MeshStandardMaterial({ map: texture.map, emissiveMap: texture.emissiveMap, emissive: glow, emissiveIntensity: 0, roughness: .7 });
      glowing.push([m, 0, night]);
      return m;
    });
  }
  function fabric(a, b, stripes) {
    return remember(`f:${a}:${b}:${stripes}`, () => new THREE.MeshStandardMaterial({ map: painter.fabric(a, b, stripes).map, roughness: .92, side: THREE.DoubleSide, vertexColors: true }));
  }
  function foliage() {
    return remember('foliage', () => {
      const { map, normalMap } = painter.paint('foliage');
      return new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(.8, .8), vertexColors: true, roughness: .9 });
    });
  }
  function leafCards() {
    return remember('cards', () => new THREE.MeshStandardMaterial({ map: painter.leafCards().map, alphaTest: .45, side: THREE.DoubleSide, vertexColors: true, roughness: .9 }));
  }
  // night: 0 by day .. 1 after dark.
  function update(night) {
    for (const [m, day, full] of glowing) m.emissiveIntensity = day + (full - day) * night;
  }
  return { surface, plain, glass, neon, sign, fabric, foliage, leafCards, update, glowing };
}
