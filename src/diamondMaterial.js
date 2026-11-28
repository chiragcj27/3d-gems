// Analytic ray-traced diamond: the stone is treated as a convex polyhedron
// (list of facet planes), and each pixel traces internal reflections with exact
// Fresnel, total internal reflection and per-channel dispersion.
import * as THREE from 'three';
import { planesFromGeometry } from './gems.js';

export const MAX_PLANES = 160;

export function attachDiamond(mesh, material, planes = planesFromGeometry(mesh.geometry)) {
  if (planes.length > MAX_PLANES) throw new Error(`Stone has ${planes.length} facets (max ${MAX_PLANES})`);
  const data = new Float32Array(MAX_PLANES * 4);
  planes.forEach((p, i) => p.toArray(data, i * 4));
  mesh.geometry.computeBoundingBox();
  const localCenter = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
  mesh.material = material;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    const u = material.uniforms;
    u.planes.value = data;
    u.planeCount.value = planes.length;
    u.modelMatrixInverse.value.copy(mesh.matrixWorld).invert();
    u.viewerDir.value.copy(localCenter).applyMatrix4(mesh.matrixWorld).sub(camera.position).negate().normalize();
    material.uniformsNeedUpdate = true;
  };
}

export function createDiamondMaterial(envMap) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    defines: { MAX_PLANES, MAX_BOUNCES: 10 },
    uniforms: {
      planes: { value: null },
      planeCount: { value: 0 },
      envMap: { value: envMap },
      modelMatrixInverse: { value: new THREE.Matrix4() },
      ior: { value: 2.42 },
      dispersion: { value: 0.025 },
      bounces: { value: 6 },
      envIntensity: { value: 1 },
      gammaFactor: { value: 1.5 },
      boost: { value: new THREE.Vector3(1, 1, 1) },
      color: { value: new THREE.Color(1, 1, 1) },
      reflectivity: { value: 1 },
      viewerDir: { value: new THREE.Vector3(0, 1, 0) },
      obscuration: { value: 0.7 },
    },
    vertexShader: /* glsl */ `
      uniform mat4 modelMatrixInverse;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize((vec4(normal, 0.0) * modelMatrixInverse).xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec4 planes[MAX_PLANES];
      uniform int planeCount;
      uniform samplerCube envMap;
      uniform mat4 modelMatrix;
      uniform mat4 modelMatrixInverse;
      uniform float ior;
      uniform float dispersion;
      uniform int bounces;
      uniform float envIntensity;
      uniform float gammaFactor;
      uniform vec3 boost;
      uniform vec3 color;
      uniform float reflectivity;
      uniform vec3 viewerDir;    // world direction from the stone to the camera
      uniform float obscuration; // 0 = off, 1 = viewer's head fully black

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      // Exact unpolarised Fresnel reflectance; 1.0 on total internal reflection.
      float fresnelDielectric(float cosi, float etai, float etat) {
        float sint = etai / etat * sqrt(max(0.0, 1.0 - cosi * cosi));
        if (sint >= 1.0) return 1.0;
        float cost = sqrt(max(0.0, 1.0 - sint * sint));
        float rs = (etat * cosi - etai * cost) / (etat * cosi + etai * cost);
        float rp = (etai * cosi - etat * cost) / (etai * cosi + etat * cost);
        return 0.5 * (rs * rs + rp * rp);
      }

      vec3 env(vec3 dirWorld) { return texture(envMap, dirWorld).rgb * envIntensity; }

      // The viewer's head blocks light coming back toward the camera: a soft dark
      // cone around the view direction. This draws the dark "arrows" of a good cut.
      vec3 envExit(vec3 dirWorld) {
        float k = smoothstep(cos(radians(28.0)), cos(radians(15.0)), dot(dirWorld, viewerDir));
        return env(dirWorld) * (1.0 - obscuration * k);
      }
      vec3 toWorldDir(vec3 d) { return normalize((modelMatrix * vec4(d, 0.0)).xyz); }

      // From inside a convex polyhedron: nearest facet plane ahead of the ray.
      vec3 exitFacet(vec3 o, vec3 d, out float t) {
        t = 1e9;
        vec3 n = vec3(0.0, 1.0, 0.0);
        for (int i = 0; i < MAX_PLANES; i++) {
          if (i >= planeCount) break;
          vec4 p = planes[i];
          float denom = dot(p.xyz, d);
          if (denom > 1e-6) {
            float ti = (p.w - dot(p.xyz, o)) / denom;
            if (ti < t) { t = ti; n = p.xyz; }
          }
        }
        t = max(t, 0.0);
        return n;
      }

      vec3 traceInside(vec3 o, vec3 dEntry, float eta) {
        vec3 d = dEntry;
        vec3 acc = vec3(0.0);
        float throughput = 1.0;
        for (int i = 0; i < MAX_BOUNCES; i++) {
          if (i >= bounces) break;
          float t;
          vec3 nOut = exitFacet(o, d, t);
          o += d * t;
          vec3 n = -nOut;
          float cosi = clamp(-dot(d, n), 0.0, 1.0);
          float F = fresnelDielectric(cosi, eta, 1.0);
          if (F < 1.0) acc += throughput * (1.0 - F) * envExit(toWorldDir(refract(d, n, eta)));
          throughput *= F;
          if (throughput < 0.01) break;
          d = reflect(d, n);
        }
        acc += throughput * envExit(toWorldDir(d));
        return acc;
      }

      vec3 entryDir(vec3 v, vec3 n, float eta) {
        return normalize((modelMatrixInverse * vec4(refract(v, n, 1.0 / eta), 0.0)).xyz);
      }

      void main() {
        vec3 n = normalize(vWorldNormal);
        vec3 v = normalize(vWorldPos - cameraPosition);
        if (dot(n, v) > 0.0) n = -n;

        float cosi = clamp(-dot(v, n), 0.0, 1.0);
        float Fs = fresnelDielectric(cosi, 1.0, ior) * reflectivity;
        vec3 reflected = envExit(reflect(v, n));

        vec3 o = (modelMatrixInverse * vec4(vWorldPos, 1.0)).xyz;
        vec3 transmitted;
        if (dispersion > 0.0) {
          transmitted.r = traceInside(o, entryDir(v, n, ior - dispersion), ior - dispersion).r;
          transmitted.g = traceInside(o, entryDir(v, n, ior), ior).g;
          transmitted.b = traceInside(o, entryDir(v, n, ior + dispersion), ior + dispersion).b;
        } else {
          transmitted = traceInside(o, entryDir(v, n, ior), ior);
        }
        // Contrast curve on 0..1 only; HDR highlights pass through linearly.
        transmitted = max(transmitted, vec3(0.0));
        transmitted = mix(pow(transmitted, vec3(gammaFactor)), transmitted, step(1.0, transmitted)) * boost * color;

        vec3 col = Fs * reflected + (1.0 - Fs) * transmitted;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
