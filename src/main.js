import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import GUI from 'lil-gui';

import { makeRoundBrilliant, makePrincess } from './gems.js';
import { createDiamondMaterial, attachDiamond } from './diamondMaterial.js';
import { createEnvironments } from './environment.js';
import { METALS, createMetalMaterial, createSetting, bandTopY } from './setting.js';
import { CAD_MODELS, loadCadModel } from './models.js';

const PROCEDURAL = {
  Round: { make: makeRoundBrilliant, size: 8.1, rail: 'round' },
  Princess: { make: makePrincess, size: 6.9, rail: 'square' },
};
const BACKGROUNDS = { Light: '#f3f3f5', Dark: '#0e0e11' };
const DEFAULT_MODEL = 'Three-Stone CAD';
const BASE_FOV = 28;

// ---------- renderer / scene / camera ----------
const canvas = document.querySelector('#view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1;

const scene = new THREE.Scene();
scene.background = new THREE.Color(BACKGROUNDS.Light);

const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.5, 500);
camera.position.set(22, 26, 52);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 3, 0);
controls.enableDamping = true;
controls.autoRotate = true;
controls.autoRotateSpeed = 1.2;
controls.minDistance = 14;
controls.maxDistance = 90;
controls.enablePan = false;

// ---------- materials ----------
const { gemEnv, metalEnv } = createEnvironments(renderer);
const metal = createMetalMaterial(metalEnv);
const diamondMat = createDiamondMaterial(gemEnv);

// Procedural solitaire (Round / Princess)
const diamond = new THREE.Mesh(undefined, diamondMat);
const solitaire = new THREE.Group();
solitaire.add(diamond);
let settingGroup = null;

function buildSolitaire(shape) {
  const { make, size, rail } = PROCEDURAL[shape];
  const geo = make();
  diamond.geometry.dispose();
  diamond.geometry = geo;
  attachDiamond(diamond, diamondMat);
  diamond.scale.setScalar(size);
  const y = bandTopY() + 0.3 - geo.userData.yCulet * size;
  diamond.position.y = y;

  if (settingGroup) {
    solitaire.remove(settingGroup);
    settingGroup.traverse((o) => o.geometry?.dispose());
  }
  settingGroup = createSetting({ metal, stoneRadius: geo.userData.radius * size, girdleY: y, railShape: rail });
  solitaire.name = shape;
  solitaire.add(settingGroup);
  return solitaire;
}

// ---------- soft contact shadow ----------
const shadow = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.5, 'rgba(0,0,0,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.scale.set(26, 9, 1);
  m.visible = false;
  scene.add(m);
  return m;
})();

// ---------- model switching ----------
const status = document.querySelector('#model-status');
const cadCache = new Map();
let current = null;
let currentName;
let requestId = 0;

function show(name, obj) {
  if (current) scene.remove(current);
  scene.add(obj);
  current = obj;
  currentName = name;
  const box = new THREE.Box3().setFromObject(obj);
  const center = box.getCenter(new THREE.Vector3());
  camera.position.add(center.clone().sub(controls.target));
  controls.target.copy(center);
  shadow.position.y = box.min.y - 0.01;
  shadow.visible = true;
  dirty = true;
}

async function setShape(name) {
  const id = ++requestId;
  params.shape = name;
  modelCtrl.updateDisplay();
  status.textContent = '';
  if (name === currentName) return;

  if (Object.hasOwn(PROCEDURAL, name)) {
    show(name, buildSolitaire(name));
    return;
  }

  status.textContent = `Loading ${name}…`;
  if (!cadCache.has(name)) {
    cadCache.set(
      name,
      loadCadModel(name, metal, diamondMat).catch((err) => {
        cadCache.delete(name);
        throw err;
      }),
    );
  }
  try {
    const obj = await cadCache.get(name);
    if (id !== requestId) return;
    show(name, obj);
    status.textContent = '';
  } catch (err) {
    if (id !== requestId) return;
    console.error(`Could not load ${name}`, err);
    if (!current) show('Round', buildSolitaire('Round'));
    params.shape = currentName;
    modelCtrl.updateDisplay();
    status.textContent = `Could not load ${name}. Select it again to retry.`;
  }
}

// ---------- post-processing ----------
const rt = new THREE.WebGLRenderTarget(1, 1, {
  type: THREE.HalfFloatType,
  samples: renderer.getPixelRatio() >= 2 ? 0 : 4,
});
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.45, 0.3, 10);
const bloomSetSize = bloom.setSize.bind(bloom);
bloom.setSize = (w, h) => bloomSetSize(Math.round(w / 2), Math.round(h / 2)); // half-res bloom
composer.addPass(bloom);
composer.addPass(new OutputPass());

let dirty = true;
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  // Keep horizontal framing on portrait screens.
  const half = THREE.MathUtils.degToRad(BASE_FOV / 2);
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) / Math.min(camera.aspect, 1)));
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
}
window.addEventListener('resize', () => {
  resize();
  dirty = true;
});
resize();

// ---------- GUI ----------
const params = {
  shape: DEFAULT_MODEL,
  metal: 'White Gold',
  background: 'Light',
  autoRotate: true,
  ior: 2.42,
  dispersion: 0.025,
  bounces: 6,
  contrast: 1.5,
  brightness: 1,
  envIntensity: 1,
  obscuration: 0.7,
  bloomStrength: bloom.strength,
  bloomThreshold: bloom.threshold,
  exposure: 1,
};
const u = diamondMat.uniforms;

const gui = new GUI({ title: 'Ring' });
const modelCtrl = gui
  .add(params, 'shape', [...Object.keys(CAD_MODELS), ...Object.keys(PROCEDURAL)])
  .name('Model')
  .onChange(setShape);
gui.add(params, 'metal', Object.keys(METALS)).name('Metal').onChange((v) => metal.color.set(METALS[v]));
gui.add(params, 'background', Object.keys(BACKGROUNDS)).name('Background').onChange((v) => scene.background.set(BACKGROUNDS[v]));
gui.add(params, 'autoRotate').name('Auto-rotate').onChange((v) => (controls.autoRotate = v));

const fDiamond = gui.addFolder('Diamond').close();
fDiamond.add(params, 'ior', 1.5, 2.8, 0.01).name('Refractive index').onChange((v) => (u.ior.value = v));
fDiamond.add(params, 'dispersion', 0, 0.12, 0.001).name('Dispersion (fire)').onChange((v) => (u.dispersion.value = v));
fDiamond.add(params, 'bounces', 1, 10, 1).name('Internal bounces').onChange((v) => (u.bounces.value = v));
fDiamond.add(params, 'contrast', 0.8, 2, 0.01).name('Contrast').onChange((v) => (u.gammaFactor.value = v));
fDiamond.add(params, 'brightness', 0.5, 2.5, 0.01).name('Brightness').onChange((v) => u.boost.value.setScalar(v));
fDiamond.add(params, 'obscuration', 0, 1, 0.01).name('Viewer shadow').onChange((v) => (u.obscuration.value = v));
fDiamond.add(params, 'envIntensity', 0.2, 3, 0.01).name('Env intensity').onChange((v) => (u.envIntensity.value = v));

const fPost = gui.addFolder('Post').close();
fPost.add(params, 'bloomStrength', 0, 1.5, 0.01).name('Bloom').onChange((v) => (bloom.strength = v));
fPost.add(params, 'bloomThreshold', 1, 30, 0.1).name('Bloom threshold').onChange((v) => (bloom.threshold = v));
fPost.add(params, 'exposure', 0.4, 2, 0.01).name('Exposure').onChange((v) => (renderer.toneMappingExposure = v));

if (window.innerWidth < 600) gui.close();
gui.onChange(() => (dirty = true));

setShape(DEFAULT_MODEL);

// Pause auto-rotate while the user drags, resume 2.5 s after release.
let resumeTimer;
controls.addEventListener('start', () => {
  clearTimeout(resumeTimer);
  controls.autoRotate = false;
});
controls.addEventListener('end', () => {
  resumeTimer = setTimeout(() => (controls.autoRotate = params.autoRotate), 2500);
});

// Render only when something changed.
renderer.setAnimationLoop(() => {
  if (!controls.update() && !dirty) return;
  dirty = false;
  composer.render();
});

window.__app = { renderer, scene, camera, controls, diamond, diamondMat, metal, bloom, params, setShape, invalidate: () => (dirty = true), gemEnv };
