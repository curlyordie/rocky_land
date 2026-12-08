import { AnimationMixer, Box3, MathUtils } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const rockyUrl = new URL('./assets/rocky.glb', import.meta.url).href;
const height = 1.32;

export const loadRockyModel = () => new GLTFLoader().loadAsync(rockyUrl);

export function createRockyRig(asset) {
  const model = asset.scene.clone();
  const bounds = new Box3().setFromObject(model);
  const scale = height / (bounds.max.y - bounds.min.y);
  model.scale.setScalar(scale);
  model.position.y = -bounds.min.y * scale;

  const mixer = new AnimationMixer(model);
  const idle = mixer.clipAction(asset.animations.find(clip => clip.name === 'Idle')).play();
  const walk = mixer.clipAction(asset.animations.find(clip => clip.name === 'Walk')).play();
  const arms = ['LeftArm', 'RightArm'].map(name => model.getObjectByName(name));
  let blend = 0;

  return {
    model, height, arms,
    animate(dt, moving, reduced) {
      blend = reduced ? 0 : MathUtils.damp(blend, moving ? 1 : 0, 13, dt);
      idle.setEffectiveWeight(1 - blend);
      walk.setEffectiveWeight(blend);
      mixer.update(reduced ? 0 : dt);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
    }
  };
}

export function disposeRockyModel(asset) {
  const geometries = new Set(), materials = new Set();
  asset.scene.traverse(node => {
    if (!node.isMesh) return;
    geometries.add(node.geometry);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}
