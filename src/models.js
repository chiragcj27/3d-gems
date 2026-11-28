// CAD ring models (GLB). Meshes named DIA-* / Diamond_* get the ray-traced
// diamond material; everything else gets the metal.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { attachDiamond } from './diamondMaterial.js';
import { hullPlanesFromGeometry } from './gems.js';

const base = import.meta.env.BASE_URL;

export const CAD_MODELS = {
  'Three-Stone CAD': {
    urls: [`${base}models/three-stone-shank.glb`, `${base}models/three-stone-head.glb`],
    draco: true,
  },
  'Radiant CAD': {
    urls: [`${base}models/radiant.glb`],
    rotationX: -Math.PI / 2,
  },
};

const DIAMOND_NAME = /^(DIA-|Diamond_)/;

export async function loadCadModel(name, metalMaterial, diamondMaterial) {
  const { urls, draco, rotationX = 0 } = CAD_MODELS[name];
  const loader = new GLTFLoader();
  const dracoLoader = draco ? new DRACOLoader().setDecoderPath(`${base}draco/`) : null;
  if (dracoLoader) loader.setDRACOLoader(dracoLoader);

  const results = await Promise.allSettled(urls.map((u) => loader.loadAsync(u)));
  dracoLoader?.dispose();

  const group = new THREE.Group();
  group.name = name;
  const planeCache = new Map();
  for (const r of results) {
    if (r.status === 'rejected') throw r.reason;
    const { scene } = r.value;
    scene.rotation.x = rotationX;
    scene.traverse((obj) => {
      if (!obj.isMesh) return;
      if (DIAMOND_NAME.test(obj.name)) {
        const { geometry } = obj;
        if (!planeCache.has(geometry)) planeCache.set(geometry, hullPlanesFromGeometry(geometry));
        attachDiamond(obj, diamondMaterial, planeCache.get(geometry));
      } else {
        obj.material = metalMaterial;
      }
    });
    group.add(scene);
  }
  return group;
}
