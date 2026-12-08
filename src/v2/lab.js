import * as THREE from 'three';
import { makePainter } from './paint.js';
import { makeRocky } from './rocky.js';
import { loadKit } from './assets.js';

// Dev-only turntable for the storybook kit (not part of the game build): /look-lab.html?view=rocky&yaw=0.4&time=day
// Lets new pieces be judged up close under the same tone mapping before they go into the town.
const params = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = params.get('time') === 'night' ? 1.1 : 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
const night = params.get('time') === 'night';
scene.background = new THREE.Color(night ? '#1c1a33' : '#cfe0ea');
const pmrem = new THREE.PMREMGenerator(renderer);
{
  // A simple painted-sky environment: blue above, warm ground below.
  const env = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide,
    uniforms: { top: { value: new THREE.Color(night ? '#1a2050' : '#7fb2e8') }, bottom: { value: new THREE.Color(night ? '#2a2030' : '#c9a57c') } },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top, bottom; varying vec3 p; void main(){ float t = normalize(p).y * .5 + .5; gl_FragColor = vec4(mix(bottom, top, smoothstep(.35,.75,t)) * 1.2, 1.); }' }));
  env.add(sky);
  scene.environment = pmrem.fromScene(env, .04).texture;
  scene.environmentIntensity = night ? .35 : .9;
}
const sun = new THREE.DirectionalLight(night ? '#9fb4ff' : '#fff0d8', night ? .5 : 2.6);
sun.position.set(3, 6, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
scene.add(sun);
scene.add(new THREE.HemisphereLight(night ? '#5560a0' : '#dfe8ff', '#6a5848', night ? .4 : .5));
if (night) { const p = new THREE.PointLight('#ffb766', 6, 6, 2); p.position.set(-1.2, 1.4, 1.2); scene.add(p); }
const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshStandardMaterial({ color: night ? '#4a4660' : '#b7c79a', roughness: .95 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
scene.add(floor);
const own = m => m;
const painter = makePainter({ tier: 'high' });
const camera = new THREE.PerspectiveCamera(32, 1, .05, 50);
const view = params.get('view') ?? 'rocky';
let rig;
if (view === 'rocky') {
  rig = makeRocky({ painter, own }).createRig();
  scene.add(rig.model);
  const dist = Number(params.get('dist') ?? 3.1);
  const yaw = Number(params.get('yaw') ?? .45);
  const h = Number(params.get('h') ?? .85);
  camera.position.set(Math.sin(yaw) * dist, h + .35, Math.cos(yaw) * dist);
  camera.lookAt(0, Number(params.get('look') ?? .7), 0);
}
if (view === 'dog') {
  const loader = new (await import('three/addons/loaders/GLTFLoader.js')).GLTFLoader();
  loader.loadAsync(params.get('src') ?? '/assets/v2/ricky-dog.gltf').then(gltf => {
    const obj = gltf.scene;
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const sc = 1.2 / Math.max(size.x, size.y, size.z);
    obj.scale.setScalar(sc); obj.position.y = -box.min.y * sc;
    if (params.get('ry')) obj.rotation.y = Number(params.get('ry'));
    obj.traverse(o => { if (o.isMesh) { o.castShadow = true; console.log('mesh', o.name, o.isSkinnedMesh); } });
    const mixer = new THREE.AnimationMixer(obj);
    const clip = THREE.AnimationClip.findByName(gltf.animations, params.get('anim') ?? 'Idle');
    if (clip) mixer.clipAction(clip).play();
    scene.add(obj);
    const d = Number(params.get('dist') ?? 2.4), yaw = Number(params.get('yaw') ?? .9);
    camera.position.set(Math.sin(yaw) * d, .8, Math.cos(yaw) * d); camera.lookAt(0, .35, 0);
    let last = performance.now();
    const tick = () => { const now = performance.now(); mixer.update((now - last) / 1000); last = now; requestAnimationFrame(tick); };
    tick();
    window.__labReady = true;
  });
}
if (view === 'kit' || view === 'asset') {
  const only = params.get('name');
  loadKit({ painter }).then(kit => {
    const names = only ? only.split(',') : kit.names;
    const cols = Math.ceil(Math.sqrt(names.length));
    names.forEach((name, i) => {
      const obj = kit.get(name);
      const size = kit.size(name);
      const s = 1.6 / Math.max(size.x, size.y, size.z);
      obj.scale.setScalar(only ? 1 : s);
      obj.position.set((i % cols - (cols - 1) / 2) * 2, 0, (Math.floor(i / cols) - (cols - 1) / 2) * 2);
      scene.add(obj);
    });
    floor.scale.setScalar(only ? 3 : cols * .8);
    Object.assign(sun.shadow.camera, { left: -cols * 1.4, right: cols * 1.4, top: cols * 1.4, bottom: -cols * 1.4 }); sun.shadow.camera.updateProjectionMatrix();
    const d = only ? Number(params.get('dist') ?? 6) : cols * 2.6;
    const yaw = Number(params.get('yaw') ?? .6);
    camera.position.set(Math.sin(yaw) * d, d * .7, Math.cos(yaw) * d);
    camera.lookAt(0, only ? 1 : 0, 0);
    window.__labReady = true;
  });
}
function resize() { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const clock = new THREE.Clock();
const walking = params.get('walk') === '1';
renderer.setAnimationLoop(() => { const dt = Math.min(.05, clock.getDelta()); rig?.animate(dt, walking, false); renderer.render(scene, camera); });
if (view === 'rocky') window.__labReady = true;
