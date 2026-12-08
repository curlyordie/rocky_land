import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Lighting and finishing for the storybook look:
// - an environment map captured from the live sky (so ambient light and reflections follow the Dubai sky clock),
// - one soft sun shadow map that follows the camera, plus soft blob shadows under the characters,
// - ambient occlusion (baked into the kit's vertex colours everywhere; GTAO on top on the high tier),
// - bloom for neon after dark (high tier), and one light grading pass: warm lift, gentle vignette, a hint of
//   tilt-shift that only grows when the camera is high above the town.
const gradeShader = {
  uniforms: {
    tDiffuse: { value: null }, resolution: { value: new THREE.Vector2(1, 1) },
    tilt: { value: 0 }, night: { value: 0 }, time: { value: 0 }
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec2 resolution; uniform float tilt, night, time;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 col = base.rgb;
      // Tilt-shift: a soft blur that rises towards the top and bottom of the frame.
      float band = smoothstep(.18, .5, abs(vUv.y - .52)) * tilt;
      if (band > .001) {
        vec3 acc = col; float n = 1.;
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.7853982;
          vec2 o = vec2(cos(a), sin(a)) * band * 3.5 / resolution * resolution.y / 480.;
          acc += texture2D(tDiffuse, vUv + o).rgb + texture2D(tDiffuse, vUv + o * 2.2).rgb; n += 2.;
        }
        col = acc / n;
      }
      // Warm, soft grade: lifted blacks with a plum tint, honeyed highlights, slightly calmer saturation.
      float l = dot(col, vec3(.299, .587, .114));
      vec3 shadowTint = mix(vec3(.05, .035, .07), vec3(.035, .03, .09), night);
      vec3 highTint = mix(vec3(1.04, 1.0, .93), vec3(.98, .97, 1.04), night);
      col = col * highTint + shadowTint * (1. - l) * .55;
      col = mix(vec3(l), col, mix(.94, 1.04, night));
      // Vignette.
      vec2 q = vUv - .5;
      col *= 1. - dot(q, q) * mix(.42, .6, night);
      // Paper grain, very light.
      col += (hash(vUv * resolution + time) - .5) * .018;
      gl_FragColor = vec4(col, base.a);
    }`
};

export function createLookRenderer({ renderer, city, camera, tier }) {
  const high = tier === 'high';
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const { key, fill, rim } = city.userData.lights;
  key.castShadow = true;
  key.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
  const span = high ? 22 : 16;
  Object.assign(key.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 110 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -.0006;
  key.shadow.normalBias = .035;

  // Which things cast and catch shadows. Glow pads, sprites and the sky stay out of it.
  function shade(root, { cast = true, receive = true } = {}) {
    root.traverse(obj => {
      if (!obj.isMesh || obj.isSprite) return;
      const m = obj.material;
      if (m?.transparent || m?.isShaderMaterial || m?.isMeshBasicMaterial) return;
      obj.castShadow = cast && !obj.userData.terrain;
      obj.receiveShadow = receive;
    });
  }

  // ---- Environment from the live sky ----------------------------------------------------------
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const skyMesh = city.children.find(o => o.isMesh && o.material?.isShaderMaterial && o.material.side === THREE.BackSide);
  if (skyMesh) envScene.add(new THREE.Mesh(skyMesh.geometry, skyMesh.material));
  // Warm ground bounce underneath, so shaded sides pick up the colour of the street and grass.
  const groundMat = new THREE.MeshBasicMaterial({ color: '#6b5a48', side: THREE.DoubleSide });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 24), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -2;
  envScene.add(ground);
  let envTarget = null, envClock = Infinity;
  function captureEnv() {
    const old = envTarget;
    envTarget = pmrem.fromScene(envScene, 0.04, .1, 200);
    city.environment = envTarget.texture;
    old?.dispose();
  }

  // ---- Post ------------------------------------------------------------------------------------
  const size = new THREE.Vector2();
  renderer.getSize(size);
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const renderPass = new RenderPass(city, camera);
  composer.addPass(renderPass);
  let gtao = null, bloom = null;
  if (high) {
    gtao = new GTAOPass(city, camera, 1, 1);
    gtao.blendIntensity = .75;
    gtao.updateGtaoMaterial({ radius: .45, distanceExponent: 1.2, thickness: 1.2, scale: 1, samples: 12 });
    composer.addPass(gtao);
    bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .2, .55, .92);
    composer.addPass(bloom);
  }
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(gradeShader);
  composer.addPass(grade);
  let width = 0, height = 0, ratio = 0;
  function fit() {
    renderer.getSize(size);
    const r = renderer.getPixelRatio();
    if (size.x === width && size.y === height && r === ratio) return;
    width = size.x; height = size.y; ratio = r;
    composer.setPixelRatio(r);
    composer.setSize(width, height);
    if (bloom) bloom.resolution.set(width * r / 2, height * r / 2);
    grade.uniforms.resolution.value.set(width * r, height * r);
  }

  const forward = new THREE.Vector3(), sun = new THREE.Vector3(), centre = new THREE.Vector3();
  let night = 0, clock = 0;
  // Called after the atmosphere has set up this frame's sky, sun and fog.
  function update(dt, state = {}) {
    clock += dt;
    night = 1 - (state.day ?? 1);
    // Ambient now comes mostly from the sky's environment map, so the flat hemisphere fill is turned down.
    fill.intensity *= .42;
    rim.intensity *= .5;
    key.intensity *= 1.45;
    city.environmentIntensity = .55 + .5 * (1 - night);
    groundMat.color.set('#6b5a48').multiplyScalar(.25 + .75 * (1 - night));
    // Recentre the sun's shadow box a little ahead of the camera, snapped to its texels so edges don't crawl.
    sun.copy(key.position).sub(camera.position).normalize();
    camera.getWorldDirection(forward); forward.y = 0; forward.normalize();
    centre.copy(camera.position).addScaledVector(forward, span * .45);
    centre.y = 0;
    const texel = span * 2 / key.shadow.mapSize.x;
    centre.x = Math.round(centre.x / texel) * texel; centre.z = Math.round(centre.z / texel) * texel;
    key.target.position.copy(centre);
    key.position.copy(centre).addScaledVector(sun, 50);
    key.castShadow = key.intensity > .05 && sun.y > .02;
    envClock += dt;
    if (envClock > 6) { envClock = 0; captureEnv(); }
    // Tilt-shift only when looking down on the town from above (preview cameras and aerial views).
    grade.uniforms.tilt.value = THREE.MathUtils.smoothstep(camera.position.y, 6, 26);
    grade.uniforms.night.value = night;
    grade.uniforms.time.value = clock % 100;
    if (bloom) bloom.strength = .08 + .5 * night;
  }
  function render(scene, cam) {
    fit();
    renderPass.scene = scene; renderPass.camera = cam;
    if (gtao) { gtao.scene = scene; gtao.camera = cam; }
    composer.render();
  }
  return {
    shade, update, render,
    get night() { return night; },
    dispose() { composer.dispose(); target.dispose(); envTarget?.dispose(); pmrem.dispose(); gtao?.dispose?.(); bloom?.dispose?.(); }
  };
}
