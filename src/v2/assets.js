import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// Free (CC0) models for the storybook look, restyled to match the hand-painted kit. Only fetched with ?look=v2.
// Sources and licences: ASSETS.md. Built by scripts/look-assets/build.mjs into one meshopt-compressed GLB.
const kitUrl = '/assets/v2/storybook-kit.glb';

// Brush-painted detail laid over any model without needing its UVs: the painted plaster texture is projected from
// the three world axes (triplanar) and modulates the model's own palette colours, then the palette is nudged warmer
// and a touch calmer so every pack shares one look.
export function paintOver(material, paint, { scale = .7, amount = .8, warmth = 1 } = {}) {
  const uniforms = { uPaint: { value: paint }, uPaintScale: { value: scale }, uPaintAmount: { value: amount }, uWarm: { value: warmth } };
  const previous = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaintPos; varying vec3 vPaintN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 paintWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          paintWorld = instanceMatrix * paintWorld;
        #endif
        vPaintPos = (modelMatrix * paintWorld).xyz;
        vPaintN = normalize(mat3(modelMatrix) * objectNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaintPos; varying vec3 vPaintN; uniform sampler2D uPaint; uniform float uPaintScale, uPaintAmount, uWarm;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec3 bw = pow(abs(normalize(vPaintN)), vec3(4.0)); bw /= dot(bw, vec3(1.0));
          vec3 p = vPaintPos * uPaintScale;
          float d = texture2D(uPaint, p.zy).g * bw.x + texture2D(uPaint, p.xz).g * bw.y + texture2D(uPaint, p.xy).g * bw.z;
          diffuseColor.rgb *= mix(1.0, d / .86, uPaintAmount);
          float l = dot(diffuseColor.rgb, vec3(.3, .59, .11));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l), .2 * uWarm) * mix(vec3(1.0), vec3(1.05, 1.0, .92), uWarm);
        }`);
  };
  material.customProgramCacheKey = () => `paint-over:${material.type}:${!!material.map}`;
  material.needsUpdate = true;
  return material;
}

export function loadKit({ painter, own, onReady } = {}) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const paint = painter.paint('plaster').map;
  return loader.loadAsync(kitUrl).then(gltf => {
    const restyled = new Map();
    const parts = new Map();
    gltf.scene.updateMatrixWorld(true);
    for (const root of gltf.scene.children) {
      root.traverse(obj => {
        if (!obj.isMesh) return;
        const m = obj.material;
        if (!restyled.has(m)) {
          const next = new THREE.MeshStandardMaterial({ map: m.map, color: m.color, roughness: .82, metalness: 0 });
          if (next.map) { next.map.colorSpace = THREE.SRGBColorSpace; next.map.anisotropy = 4; }
          restyled.set(m, own ? own(paintOver(next, paint)) : paintOver(next, paint));
        }
        obj.material = restyled.get(m);
        obj.castShadow = obj.receiveShadow = true;
      });
      parts.set(root.name, root);
    }
    const kit = {
      names: [...parts.keys()],
      has: name => parts.has(name),
      // A fresh copy of a model (geometry and materials shared), its base sitting at y=0.
      get(name) {
        const src = parts.get(name);
        if (!src) return null;
        const copy = src.clone(true);
        copy.position.set(0, 0, 0);
        return copy;
      },
      size(name) { return new THREE.Box3().setFromObject(parts.get(name)).getSize(new THREE.Vector3()); },
      bounds(name) { return new THREE.Box3().setFromObject(parts.get(name)); }
    };
    onReady?.(kit);
    return kit;
  });
}
