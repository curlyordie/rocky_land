import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

// Ricky's storybook dog: the CC0 Quaternius animated Dog (Idle, Walking), reshaped into a smooth-coated black and
// tan miniature dachshund. The rig, skin and clips stay as authored; the dachshund proportions come from scaling
// bones here in the wrapper (longer torso, shorter legs). Loaded only with the storybook look.
const url = '/assets/v2/ricky-dog.gltf';

export const dogShape = {
  length: 1.38,   // torso stretch along the spine (front half moves forward, back half back)
  legs: .5,       // leg length
  size: .12,       // overall scale: source units -> world units
  girth: .92,     // a slimmer sausage body
  head: 1.04
};

// Dachshund proportions by bone scaling: stretch the spine so the chest and head move forward and the loin back,
// shorten the legs, and drop the body so the paws stay on the ground.
const restScales = new WeakMap();
const rest = b => { if (!restScales.has(b)) restScales.set(b, b.scale.clone()); return restScales.get(b); };
// Call after mixer.update: the clips carry scale tracks, so the shaping is re-applied from the clip's value.
export function shapeDog(root, shape = dogShape) {
  const bone = name => root.getObjectByName(name);
  const spine = bone('spine'), hips = bone('hips');
  // Spine runs along its local +y towards the chest: stretch the torso, carrying the chest, neck and head forward.
  if (spine) spine.scale.y = rest(spine).y * shape.length;
  // Legs: shorten along the bone (local y points down the leg), keep a little thickness.
  for (const leg of ['frontLegA', 'frontLegB', 'backLegA', 'backLegB']) {
    const b = bone(leg);
    if (!b) continue;
    const r = rest(b);
    b.scale.set(r.x * Math.sqrt(shape.legs) * 1.05, r.y * shape.legs, r.z * Math.sqrt(shape.legs) * 1.05);
  }
  if (hips) hips.scale.z = rest(hips).z * shape.girth;
  const head = bone('head');
  if (head) head.scale.copy(rest(head)).multiplyScalar(shape.head);
}

// Floppy ears, eyes and a red collar. Parented to the head bone (ears and eyes) and the
// neck bone (collar) so they follow the animation; each bone is given a child "frame" whose axes are the source
// world axes (+x forward, +y up), so the shapes can be placed and rotated in plain world directions.
const frameFor = (bone, frameRoot) => {
  const frame = new THREE.Group();
  frame.matrixAutoUpdate = false;
  // frame.matrix = inverse(bone rest world) -> child coordinates are source-world coordinates.
  bone.updateWorldMatrix(true, false);
  // Relative to the model root, so the details follow Ricky wherever he is and scale with him.
  const rel = new THREE.Matrix4();
  frameRoot.updateWorldMatrix(true, false);
  rel.copy(frameRoot.matrixWorld);
  frame.matrix.copy(bone.matrixWorld).invert().multiply(rel);
  bone.add(frame);
  return frame;
};

function earGeometry() {
  // A soft, elongated, flattened ear: wide rounded top at the skull, tapering to a rounded tip below the jaw.
  const shape = new THREE.Shape();
  shape.moveTo(-.36, 0);
  shape.bezierCurveTo(-.56, -.55, -.56, -1.35, -.4, -1.95);
  shape.bezierCurveTo(-.28, -2.35, .22, -2.4, .38, -2.0);
  shape.bezierCurveTo(.56, -1.45, .5, -.6, .36, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: .09, bevelEnabled: true, bevelSize: .05, bevelThickness: .05, bevelSegments: 3, curveSegments: 12 });
  geo.translate(0, 0, -.045);
  return geo;
}

export function addDetails(root) {
  const head = root.getObjectByName('head'), neck = root.getObjectByName('neck');
  if (!head) return {};
  root.updateMatrixWorld(true);
  const headFrame = frameFor(head, root);
  const mouth=new THREE.Object3D();
  mouth.name='fetchMouth';
  mouth.position.set(3.74,3.24,-.335);
  headFrame.add(mouth);
  const coatMat = new THREE.MeshPhysicalMaterial({ color: '#0d0f1c', roughness: .38, clearcoat: .6, clearcoatRoughness: .3 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#392c24', roughness: .38 });
  const pupilMat = new THREE.MeshStandardMaterial({ color: '#120f12', roughness: .32 });
  const catchlightMat = new THREE.MeshBasicMaterial({ color: '#eee6d8', toneMapped: false });
  const sphere = new THREE.SphereGeometry(1, 12, 8);
  const collarMat = new THREE.MeshStandardMaterial({ color: '#c8282a', roughness: .5 });
  const earGeo = earGeometry();
  const ears = [];
  // Head mesh (source world): x 2.24..3.75 (nose), y 3.12..4.23 (top), z -1.15..0.48 (sides), centre z ≈ -0.33.
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, coatMat);
    ear.position.set(2.69, 4.14, -.335 + side * .51);
    ear.scale.setScalar(.55);
    // The top overlaps the sculpted ear root, and the lower flap hangs beside the cheek.
    ear.rotation.y = side * .68;
    ear.rotation.x = -side * .08;
    headFrame.add(ear);
    ears.push(ear);
  }
  // Set the eyes into the front of the skull, with a small reflection for readability under street lights.
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(2.94, 3.85, -.335 + side * .31);
    eye.rotation.y = -side * .38;
    headFrame.add(eye);
    const iris = new THREE.Mesh(sphere, eyeMat);
    iris.scale.set(.09, .112, .106);
    const pupil = new THREE.Mesh(sphere, pupilMat);
    pupil.position.x = .070;
    pupil.scale.set(.028, .08, .07);
    const catchlight = new THREE.Mesh(sphere, catchlightMat);
    catchlight.position.set(.094, .042, -.026);
    catchlight.scale.setScalar(.019);
    eye.add(iris, pupil, catchlight);
  }
  let collar = null;
  if (neck) {
    const neckFrame = frameFor(neck, root);
    collar = new THREE.Mesh(new THREE.TorusGeometry(.62, .085, 8, 28), collarMat);
    // Ring around the neck: neck runs up-forward; a torus in the y-z plane circles the x axis, so tilt it to the neck.
    // Ring around the neck, between the neck bone (1.63, 2.35) and the head bone (2.41, 3.56), its axis along the neck.
    collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(.78, 1.21, 0).normalize());
    collar.position.set(2.05, 3.0, -.31);
    neckFrame.add(collar);
  }
  return { ears, collar };
}
// Build Ricky's new look inside his existing rig (group > body > head/legs/tail/ears handles). The old block dog is
// hidden, not removed, so dog.js keeps posing the same handles; the skinned model plays Idle, or Walking while he
// moves. Movement is read from how far his group travels. The game's own per-frame dog update calls update(dt), so the
// animation runs on the same tick as the rest of Ricky's rig (a skinned mesh's onBeforeRender is not a reliable hook).
export function createRicky(rig) {
  const oldMeshes = [];
  rig.body.traverse(o => { if (o.isMesh) oldMeshes.push(o); });
  const holder = new THREE.Group();
  holder.name = 'ricky-model';
  rig.body.add(holder);
  let mixer = null, idle = null, walk = null, current = null, model = null, orient = null, paws = [];
  const pawPos = new THREE.Vector3();
  const last = new THREE.Vector3(), now = new THREE.Vector3();
  let movingFor = 0, hasLast = false;
  const ready = new GLTFLoader().loadAsync(url).then(gltf => {
    // SkeletonUtils.clone keeps the skinned mesh bound to this copy's own bones.
    model = cloneSkinned(gltf.scene);
    model.traverse(o => {
      if (!o.isSkinnedMesh) return;
      o.material = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .42, clearcoat: .55, clearcoatRoughness: .35 });
      o.castShadow = true; o.receiveShadow = true;
      o.frustumCulled = false;
      rig.pickables.push(o);
    });
    // Source faces +x; Ricky faces +z.
    orient = new THREE.Group();
    orient.rotation.y = -Math.PI / 2;
    orient.add(model);
    // The old block dog is about .7 long from nose to rump; the source dog is about 7 long.
    orient.scale.setScalar(dogShape.size);
    holder.add(orient);
    addDetails(model);
    model.traverse(mesh=>{
      if (!mesh.isSkinnedMesh) return;
      const joints=mesh.geometry.attributes.skinIndex;
      const weights=mesh.geometry.attributes.skinWeight;
      const feet=new Set(mesh.skeleton.bones.flatMap((bone,index)=>/Paw|Shin/.test(bone.name) ? [index] : []));
      const vertices=[];
      for (let index=0;index<joints.count;index++) {
        if ([0,1,2,3].some(channel=>weights.getComponent(index,channel)>.25 &&
          feet.has(joints.getComponent(index,channel)))) vertices.push(index);
      }
      if (vertices.length) paws.push({mesh,vertices});
    });
    mixer = new THREE.AnimationMixer(model);
    idle = mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, 'Idle'));
    walk = mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, 'Walking'));
    idle.play(); current = idle;
    for (const o of oldMeshes) o.visible = false;
  }).catch(error => { console.warn('Ricky’s storybook dog did not load', error); for (const o of oldMeshes) o.visible = true; });
  // Called every frame from the game's dog update.
  let sidestep = 0;
  function update(dt, lead, floor, lift) {
    if (!mixer) return;
    // Rocky is a wide boulder: when Ricky's spot lands on top of him (Rocky against a wall, or standing still at a stop),
    // slide the dog to his side so he is never hidden inside Rocky.
    if (lead) {
      const d = Math.hypot(rig.group.position.x - lead.x, rig.group.position.z - lead.z);
      const want = Math.max(0, 1.05 - d);
      sidestep += (want - sidestep) * (1 - Math.exp(-6 * Math.min(dt, .1)));
      // Push away from Rocky (towards the street if they are exactly on top of each other), in the dog's local axes.
      const dx = rig.group.position.x - lead.x, dz = rig.group.position.z - lead.z;
      const len = Math.hypot(dx, dz);
      const wx = len > .05 ? dx / len : 0, wz = len > .05 ? dz / len : 1;
      const r = rig.group.rotation.y, c = Math.cos(r), sn = Math.sin(r);
      holder.position.set((wx * c - wz * sn) * sidestep, 0, (wx * sn + wz * c) * sidestep);
    } else {
      sidestep=0;
      holder.position.set(0,0,0);
    }
    rig.group.getWorldPosition(now);
    const speed = hasLast && dt > 0 ? Math.hypot(now.x-last.x,now.z-last.z) / dt : 0;
    last.copy(now); hasLast = true;
    movingFor = speed > .08 ? .25 : Math.max(0, movingFor - dt);
    const wantWalk = movingFor > 0;
    if (wantWalk && current !== walk) { walk.reset().play(); walk.crossFadeFrom(idle, .2, false); current = walk; }
    else if (!wantWalk && current !== idle) { idle.reset().play(); idle.crossFadeFrom(walk, .25, false); current = idle; }
    mixer.update(dt);
    shapeDog(model);
    if (paws.length) {
      rig.group.updateMatrixWorld(true);
      // The visual terrain lift is applied later. Measure each skinned foot against the surface at its own x/z.
      const base=floor(rig.group.position.x,rig.group.position.z);
      let raise=-Infinity;
      for (const {mesh,vertices} of paws) {
        for (const index of vertices) {
          mesh.getVertexPosition(index,pawPos).applyMatrix4(mesh.matrixWorld);
          raise=Math.max(raise,floor(pawPos.x,pawPos.z)-base-pawPos.y);
        }
      }
      orient.position.y+=raise+.004+lift;
    }
  }
  return { ready, update, mouthPoint:target=>model?.getObjectByName('fetchMouth')?.getWorldPosition(target) };
}
