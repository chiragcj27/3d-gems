// Two procedural "light studios": a high-contrast one with many sharp softboxes
// for the diamond (sparkle), and a smoother one for the metal (PMREM blurred).
import * as THREE from 'three';

function softbox(scene, w, h, intensity, position, color = 0xffffff) {
  const c = new THREE.Color(color).multiplyScalar(intensity);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, toneMapped: false }),
  );
  mesh.position.copy(position);
  mesh.lookAt(0, 0, 0);
  scene.add(mesh);
  return mesh;
}

const sph = (r, azDeg, elDeg) => {
  const az = THREE.MathUtils.degToRad(azDeg);
  const el = THREE.MathUtils.degToRad(elDeg);
  return new THREE.Vector3(r * Math.cos(el) * Math.cos(az), r * Math.sin(el), r * Math.cos(el) * Math.sin(az));
};

const domeVert = 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }';

function gemStudio() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0.3, 0.3, 0.3);
  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(30, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: domeVert,
        fragmentShader: `varying vec3 vP; void main(){
          float y = vP.y;
          float v = y > 0.0 ? mix(0.38, 0.85, smoothstep(0.0, 1.0, y)) : mix(0.32, 0.18, smoothstep(0.0, 1.0, -y));
          gl_FragColor = vec4(vec3(v), 1.0);
        }`,
      }),
    ),
  );
  // Dark flags around the horizon (contrast).
  for (let i = 0; i < 6; i++) softbox(scene, 3.2, 9, 0.01, sph(12, i * 60 + 15, 10 + (i % 2) * 25));
  softbox(scene, 5, 5, 0.01, new THREE.Vector3(0, -12, 0));
  softbox(scene, 7, 7, 4, new THREE.Vector3(0, 12, 0));
  // Strip lights, slightly warm / cool.
  for (let i = 0; i < 10; i++) {
    softbox(scene, 1, 6, i % 2 ? 6 : 3, sph(12, i * 36 + 8, 18 + (i % 2) * 22), i % 3 === 0 ? 0xfff4e8 : 0xeef4ff);
  }
  // Tiny, very hot point-like lights for scintillation.
  for (let i = 0; i < 20; i++) {
    const az = (i * 137.5) % 360;
    const el = 15 + ((i * 47) % 70);
    softbox(scene, 0.3, 0.3, 30 + (i % 4) * 20, sph(11, az, el));
  }
  return scene;
}

function metalStudio() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0.35, 0.35, 0.36);
  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(30, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: domeVert,
        fragmentShader:
          'varying vec3 vP; void main(){ float t = clamp(vP.y*0.5+0.5,0.,1.); gl_FragColor = vec4(vec3(mix(0.08, 1.1, smoothstep(0.1,0.9,t))),1.); }',
      }),
    ),
  );
  softbox(scene, 10, 10, 6, new THREE.Vector3(0, 12, 0));
  softbox(scene, 4, 12, 7, sph(12, 30, 10));
  softbox(scene, 4, 12, 5, sph(12, 150, 10));
  softbox(scene, 3, 12, 8, sph(12, 260, 15));
  softbox(scene, 8, 3, 3, sph(12, 330, -10));
  softbox(scene, 1.5, 10, 9, sph(12, 90, 25));
  return scene;
}

export function createEnvironments(renderer) {
  const target = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cubeCam = new THREE.CubeCamera(0.1, 100, target);
  cubeCam.update(renderer, gemStudio());

  const pmrem = new THREE.PMREMGenerator(renderer);
  const metalEnv = pmrem.fromScene(metalStudio(), 0.015).texture;
  pmrem.dispose();

  target.texture.userData.target = target;
  return { gemEnv: target.texture, metalEnv };
}
