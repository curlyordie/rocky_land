// Packs the CC0 source models in scripts/look-assets/{kk,cb} into one meshopt-compressed GLB for the storybook
// look (?look=v2). Each source file becomes one named node at the root of the scene, so the game can find and
// clone it by name. Run: node scripts/look-assets/build.mjs   (sources and licences: ASSETS.md)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, weld, quantize, mergeDocuments, unpartition, flatten, join } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { readdirSync, statSync } from 'node:fs';
import { join as path, basename } from 'node:path';

const here = new URL('.', import.meta.url).pathname;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
await MeshoptEncoder.ready;
const target = new NodeIO().registerExtensions(ALL_EXTENSIONS);
let doc = null;
for (const pack of ['kk', 'cb']) {
  for (const file of readdirSync(path(here, pack)).filter(f => f.endsWith('.gltf')).sort()) {
    const src = await io.read(path(here, pack, file));
    const id = `${pack}-${basename(file, '.gltf').replace(/_red$/, '')}`;
    // One named root per file.
    const scene = src.getRoot().getDefaultScene() ?? src.getRoot().listScenes()[0];
    const holder = src.createNode(id);
    for (const child of scene.listChildren()) { scene.removeChild(child); holder.addChild(child); }
    scene.addChild(holder);
    if (!doc) { doc = src; continue; }
    const map = mergeDocuments(doc, src);
    const mainScene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
    for (const s of doc.getRoot().listScenes()) {
      if (s === mainScene) continue;
      for (const child of s.listChildren()) { s.removeChild(child); mainScene.addChild(child); }
      s.dispose();
    }
  }
}
await doc.transform(unpartition(), dedup(), weld(), prune(), quantize({ quantizeNormal: 10 }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
const out = path(here, '../../public/assets/v2/storybook-kit.glb');
await io.write(out, doc);
console.log(out, (statSync(out).size / 1024).toFixed(1) + ' KB', doc.getRoot().getDefaultScene().listChildren().map(n => n.getName()).join(' '));
