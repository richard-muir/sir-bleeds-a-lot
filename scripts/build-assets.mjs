// Packs the raw Blender exports into the small files the game loads.
//
//   node scripts/build-assets.mjs <folder with the raw .glb/.json exports>
//
// It drops meshes this milestone never shows, quantises normals, UVs and weights, and compresses the
// geometry with meshopt. Positions stay float32: every peasant build has its own bind matrices, so
// nothing may rescale the bind space.
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const src = process.argv[2];
if (!src) { console.error('usage: node scripts/build-assets.mjs <raw export folder>'); process.exit(1); }
const out = path.resolve(import.meta.dirname, '../public/models');
fs.mkdirSync(out, { recursive: true });
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

/** Meshes to leave out of the web build, by node name. */
const DROP = {
  'knight.glb': /^(Head_Armet)__/,
  'ArmingSword.glb': /_Worn$/,
};

for (const file of ['knight.glb', 'peasants.glb', 'peasants_lod1.glb', 'farm_tools.glb', 'ArmingSword.glb', 'HeaterShield.glb', 'animations.glb', 'bosses.glb', 'Estoc.glb', 'Haunch.glb', 'VivalShield.glb', 'WarHammer.glb', 'RondelDagger.glb']) {
  const doc = await io.read(path.join(src, file));
  const drop = DROP[file];
  if (drop) for (const n of doc.getRoot().listNodes()) if (drop.test(n.getName())) n.dispose();
  if (file !== 'animations.glb') {
    for (const a of doc.getRoot().listAnimations()) a.dispose(); // the game takes every clip from animations.glb
    await doc.transform(prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }), dedup({ keepUniqueNames: true }));
  }
  // meshopt() as a one-liner would also quantise positions, so its steps are spelled out here.
  if (file !== 'animations.glb') await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ pattern: /^(NORMAL|TEXCOORD|WEIGHTS)/, patternTargets: /^$/, quantizeNormal: 8, quantizeWeight: 8, quantizeTexcoord: 14 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(path.join(out, file), doc);
  console.log(file.padEnd(20), (fs.statSync(path.join(src, file)).size / 1e6).toFixed(2), '->', (fs.statSync(path.join(out, file)).size / 1e6).toFixed(2), 'MB');
}
for (const file of ['animations.json', 'peasants.json']) fs.writeFileSync(path.join(out, file), JSON.stringify(JSON.parse(fs.readFileSync(path.join(src, file), 'utf8'))));
