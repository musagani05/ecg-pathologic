import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Condition3DProfile } from './conditionProfiles3D';

/**
 * Normalization transform applied to `public/models/heart-model.glb` so that
 * `Heart_basis1` sits centered at the electrical origin (0, 0, 0) with clinical
 * anatomical axes (+X Left, +Y Superior, +Z Anterior) matching `leadVectors3D.ts`.
 */
export const HEART_MODEL_SCALE = 1.28;
export const HEART_MODEL_OFFSET = new THREE.Vector3(0, 0.16, -0.22);

export interface HeartAnatomyLandmarks {
  saNode: THREE.Vector3;
  avNode: THREE.Vector3;
  hisStart: THREE.Vector3;
  hisBifurcation: THREE.Vector3;
  raCenter: THREE.Vector3;
  laCenter: THREE.Vector3;
  rvApex: THREE.Vector3;
  lvApex: THREE.Vector3;
  rvFreeWall: THREE.Vector3;
  lvLateralWall: THREE.Vector3;
  septumMid: THREE.Vector3;
  anteriorLvZone: THREE.Vector3;
  rvotZone: THREE.Vector3;
  kentStart: THREE.Vector3;
  kentEnd: THREE.Vector3;
  svcEntry: THREE.Vector3;
}

/**
 * Calibrated 3D anatomical landmarks derived directly from the mesh geometry of
 * `public/models/heart-model.glb` under `HEART_MODEL_SCALE` and `HEART_MODEL_OFFSET`.
 */
export const HEART_LANDMARKS: HeartAnatomyLandmarks = {
  saNode: new THREE.Vector3(-0.62, 0.44, 0.22),
  avNode: new THREE.Vector3(-0.14, 0.08, 0.02),
  hisStart: new THREE.Vector3(-0.04, 0.02, 0.1),
  hisBifurcation: new THREE.Vector3(0.08, -0.08, 0.22),
  raCenter: new THREE.Vector3(-0.47, 0.3, 0.0),
  laCenter: new THREE.Vector3(0.34, 0.35, -0.25),
  rvApex: new THREE.Vector3(-0.28, -0.6, 0.24),
  lvApex: new THREE.Vector3(0.58, -0.84, 0.36),
  rvFreeWall: new THREE.Vector3(-0.58, -0.35, 0.26),
  lvLateralWall: new THREE.Vector3(0.7, -0.36, -0.12),
  septumMid: new THREE.Vector3(0.17, -0.32, 0.25),
  anteriorLvZone: new THREE.Vector3(0.36, -0.46, 0.56),
  rvotZone: new THREE.Vector3(0.06, 0.24, 0.52),
  kentStart: new THREE.Vector3(0.58, 0.16, -0.16),
  kentEnd: new THREE.Vector3(0.68, -0.24, -0.04),
  svcEntry: new THREE.Vector3(-0.52, 1.06, 0.02),
};

export interface MyocardialWaveUpdateInput {
  raSpread: number;
  raIntensity: number;
  raOrigin: THREE.Vector3;
  laSpread: number;
  laIntensity: number;
  laOrigin: THREE.Vector3;
  rvSpread: number;
  rvIntensity: number;
  rvOrigin: THREE.Vector3;
  rvSlow: boolean;
  lvSpread: number;
  lvIntensity: number;
  lvOrigin: THREE.Vector3;
  lvSlow: boolean;
  stPlateauIntensity: number;
  repolProgress: number;
  repolIntensity: number;
  raContraction: number;
  laContraction: number;
  rvContraction: number;
  lvContraction: number;
  atrialQuiver: number;
  ventricularQuiver: number;
  timeSec: number;
  profile: Condition3DProfile;
}

export interface HeartModel3DRig {
  root: THREE.Group;
  applyProfile: (profile: Condition3DProfile) => void;
  updateWavefronts: (input: MyocardialWaveUpdateInput) => void;
  dispose: () => void;
}

/**
 * Shared GLSL vertex displacement snippet that keeps all child meshes of
 * `heart-model.glb` (myocardium, septum, valves, coronary vessels, great vessel roots)
 * moving in lockstep during atrial/ventricular contraction, chamber hypertrophy,
 * myocardial hypokinesia, and arrhythmic quivering.
 */
const CARDIAC_VERTEX_UNIFORMS_GLSL = /* glsl */ `
uniform float uTime;
uniform vec2 uAtrialBeat;
uniform vec2 uVentBeat;
uniform vec2 uQuiver;
uniform vec4 uChamberScales;
uniform vec3 uScarCenterLocal;
uniform float uScarStrength;
`;

const CARDIAC_VERTEX_DEFORM_GLSL = /* glsl */ `
{
  // Anchor superior great vessels, descending thoracic aorta, and IVC stub
  float topAnchor = 1.0 - smoothstep(0.36, 0.64, position.y);
  float descAortaAnchor = smoothstep(-0.56, -0.32, position.z);
  float ivcDist = length((position - vec3(-0.42, -0.92, -0.02)) * vec3(1.6, 1.0, 1.6));
  float ivcAnchor = smoothstep(0.18, 0.38, ivcDist);
  float mobileMask = topAnchor * descAortaAnchor * ivcAnchor;

  float atrialBand = smoothstep(-0.14, 0.12, position.y) * mobileMask;
  float ventBand = (1.0 - smoothstep(-0.10, 0.14, position.y)) * mobileMask;
  float rightMask = 1.0 - smoothstep(-0.08, 0.14, position.x);
  float leftMask = smoothstep(-0.08, 0.14, position.x);

  // Subtle regional chamber enlargement for hypertrophy profiles (P Pulmonale, P Mitrale, RVH, LVH)
  transformed += (position - vec3(-0.37, 0.11, 0.17)) * (uChamberScales.x - 1.0) * 0.42 * atrialBand * rightMask;
  transformed += (position - vec3(0.26, 0.15, -0.03)) * (uChamberScales.y - 1.0) * 0.42 * atrialBand * leftMask;
  transformed += (position - vec3(-0.22, -0.38, 0.35)) * (uChamberScales.z - 1.0) * 0.42 * ventBand * rightMask;
  transformed += (position - vec3(0.32, -0.45, 0.25)) * (uChamberScales.w - 1.0) * 0.42 * ventBand * leftMask;

  // Regional wall motion hypokinesia/akinesia over anterior LV infarct/scar
  float scarDist = length(position - uScarCenterLocal);
  float wallMotionFactor = 1.0 - uScarStrength * (1.0 - smoothstep(0.18, 0.44, scarDist));

  // Atrial systole squeeze (synchronized with P-wave / atrial activation)
  float atrialSq = (rightMask * uAtrialBeat.x + leftMask * uAtrialBeat.y) * atrialBand;
  vec3 atrialInward = vec3(0.0, 0.16, 0.14) - position;
  transformed += atrialInward * (atrialSq * 0.09);

  // Ventricular systole squeeze + apical shortening toward AV plane (supports RV/LV asynchrony)
  float ventSq = (rightMask * uVentBeat.x + leftMask * uVentBeat.y) * ventBand * wallMotionFactor;
  vec3 ventInward = vec3(0.08, -0.26, 0.26) - position;
  transformed += ventInward * (ventSq * 0.105);
  transformed.y += ventSq * 0.042 * smoothstep(-0.15, -0.82, position.y);

  // High-frequency mechanical quivering for AFib / Atrial Flutter (atria) and VF (ventricles)
  if (uQuiver.x > 0.001 && atrialBand > 0.01) {
    float qA = sin(position.x * 16.0 + uTime * 24.0) * cos(position.z * 14.0 - uTime * 19.0);
    transformed += normal * (qA * 0.014 * uQuiver.x * atrialBand);
  }
  if (uQuiver.y > 0.001 && ventBand > 0.01) {
    float qV = sin(position.x * 15.0 + position.y * 12.0 + uTime * 28.0) * cos(position.z * 16.0 - uTime * 23.0);
    transformed += normal * (qV * 0.018 * uQuiver.y * ventBand);
  }
}
`;

interface SharedCardiacUniforms {
  uTime: { value: number };
  uAtrialBeat: { value: THREE.Vector2 };
  uVentBeat: { value: THREE.Vector2 };
  uQuiver: { value: THREE.Vector2 };
  uChamberScales: { value: THREE.Vector4 };
  uScarCenterLocal: { value: THREE.Vector3 };
  uScarStrength: { value: number };
}

function attachCardiacContraction(
  material: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial,
  shared: SharedCardiacUniforms,
  cacheSuffix: string,
): void {
  material.customProgramCacheKey = () => `cardiac-glb-contraction-${cacheSuffix}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uAtrialBeat = shared.uAtrialBeat;
    shader.uniforms.uVentBeat = shared.uVentBeat;
    shader.uniforms.uQuiver = shared.uQuiver;
    shader.uniforms.uChamberScales = shared.uChamberScales;
    shader.uniforms.uScarCenterLocal = shared.uScarCenterLocal;
    shader.uniforms.uScarStrength = shared.uScarStrength;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${CARDIAC_VERTEX_UNIFORMS_GLSL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${CARDIAC_VERTEX_DEFORM_GLSL}`);
  };
}

function createMyocardiumWavefrontMaterial(
  shared: SharedCardiacUniforms,
): { material: THREE.ShaderMaterial; uniforms: Record<string, { value: unknown }> } {
  const uniforms = {
    uTime: shared.uTime,
    uAtrialBeat: shared.uAtrialBeat,
    uVentBeat: shared.uVentBeat,
    uQuiver: shared.uQuiver,
    uChamberScales: shared.uChamberScales,
    uScarCenterLocal: shared.uScarCenterLocal,
    uScarStrength: shared.uScarStrength,

    uRaOrigin: { value: HEART_LANDMARKS.saNode.clone() },
    uLaOrigin: { value: HEART_LANDMARKS.laCenter.clone() },
    uRvOrigin: { value: HEART_LANDMARKS.rvApex.clone() },
    uLvOrigin: { value: HEART_LANDMARKS.lvApex.clone() },
    uLvApex: { value: HEART_LANDMARKS.lvApex.clone() },
    uScarZoneScene: { value: new THREE.Vector4(HEART_LANDMARKS.anteriorLvZone.x, HEART_LANDMARKS.anteriorLvZone.y, HEART_LANDMARKS.anteriorLvZone.z, 0) },

    uRaWave: { value: new THREE.Vector2(0, 0) },
    uLaWave: { value: new THREE.Vector2(0, 0) },
    uRvWave: { value: new THREE.Vector3(0, 0, 0) },
    uLvWave: { value: new THREE.Vector3(0, 0, 0) },
    uRepol: { value: new THREE.Vector4(0, 0, 0, 1) },
    uChaos: { value: new THREE.Vector2(0, 0) },
  };

  const vertexShader = /* glsl */ `
    ${CARDIAC_VERTEX_UNIFORMS_GLSL}
    varying vec3 vScenePos;
    varying vec3 vLocalPos;
    varying vec3 vWorldNormal;
    varying vec3 vViewDir;

    void main() {
      vec3 transformed = position;
      ${CARDIAC_VERTEX_DEFORM_GLSL}
      vLocalPos = transformed;

      vec4 worldPos = modelMatrix * vec4(transformed, 1.0);
      vScenePos = worldPos.xyz;
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      vViewDir = normalize(cameraPosition - worldPos.xyz);

      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform vec3 uRaOrigin;
    uniform vec3 uLaOrigin;
    uniform vec3 uRvOrigin;
    uniform vec3 uLvOrigin;
    uniform vec3 uLvApex;
    uniform vec4 uScarZoneScene;

    uniform vec2 uRaWave;
    uniform vec2 uLaWave;
    uniform vec3 uRvWave;
    uniform vec3 uLvWave;
    uniform vec4 uRepol;
    uniform vec2 uChaos;

    varying vec3 vScenePos;
    varying vec3 vLocalPos;
    varying vec3 vWorldNormal;
    varying vec3 vViewDir;

    vec3 evalWavefront(
      vec3 pos,
      vec3 origin,
      float spread,
      float intensity,
      float maxDist,
      vec3 baseCol,
      vec3 crestCol
    ) {
      if (intensity <= 0.01 || spread <= 0.005) return vec3(0.0);
      float dist = distance(pos, origin);
      float waveR = spread * maxDist;
      float band = max(0.20, maxDist * 0.16);
      if (dist > waveR + band) return vec3(0.0);

      float behind = dist <= waveR ? 1.0 : max(0.0, 1.0 - (dist - waveR) / band);
      float crest = max(0.0, 1.0 - abs(dist - waveR) / (band * 0.85));
      float trail = max(0.24, 1.0 - max(0.0, waveR - dist) / (maxDist * 1.15));

      float fillK = behind * trail * intensity * 0.46;
      float crestK = crest * crest * intensity * 0.78;
      return baseCol * fillK + crestCol * crestK;
    }

    void main() {
      vec3 N = normalize(vWorldNormal);
      vec3 V = normalize(vViewDir);
      float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);

      // Clean clinical Fresnel contour so the translucent silhouette stays unmistakable
      float fresnel = pow(1.0 - ndotv, 2.7);
      vec3 col = vec3(0.42, 0.72, 0.98) * (fresnel * 0.28);

      // Exclude upper SVC and lower IVC stubs from myocardial electrical waves
      float svcFade = 1.0 - smoothstep(0.42, 0.62, vLocalPos.y);
      float ivcDist = length((vLocalPos - vec3(-0.42, -0.92, -0.02)) * vec3(1.6, 1.0, 1.6));
      float ivcFade = smoothstep(0.18, 0.38, ivcDist);
      float myoMask = svcFade * ivcFade;

      // Regional anatomical masks in scene space
      float atrialMask = smoothstep(-0.08, 0.16, vScenePos.y) * myoMask;
      float ventMask = (1.0 - smoothstep(-0.04, 0.18, vScenePos.y)) * myoMask;
      float rightMask = 1.0 - smoothstep(-0.10, 0.16, vScenePos.x);
      float leftMask = smoothstep(-0.10, 0.16, vScenePos.x);

      // Chronic MI electrical silence window
      float scarSilence = 1.0;
      if (uScarZoneScene.w > 0.01) {
        float sd = distance(vScenePos, uScarZoneScene.xyz);
        scarSilence = smoothstep(uScarZoneScene.w * 0.75, uScarZoneScene.w * 1.12, sd);
      }

      // 1. Atrial Depolarization (Clinical P-wave Blue) & AFib Chaos
      vec3 atrialCol = vec3(0.0);
      if (atrialMask > 0.01) {
        atrialCol += evalWavefront(
          vScenePos, uRaOrigin, uRaWave.x, uRaWave.y, 1.15,
          vec3(0.18, 0.52, 1.0), vec3(0.62, 0.88, 1.0)
        ) * rightMask;
        atrialCol += evalWavefront(
          vScenePos, uLaOrigin, uLaWave.x, uLaWave.y, 1.15,
          vec3(0.24, 0.48, 1.0), vec3(0.66, 0.86, 1.0)
        ) * leftMask;

        if (uChaos.x > 0.01) {
          float w1 = sin(vScenePos.x * 7.5 + vScenePos.y * 5.4 + uTime * 6.8);
          float w2 = cos(vScenePos.z * 8.2 - vScenePos.y * 6.2 - uTime * 5.4);
          float w3 = sin((vScenePos.x - vScenePos.z) * 6.6 + uTime * 7.6);
          float c = max(0.0, (w1 + w2 + w3) / 3.0 + 0.16);
          atrialCol += vec3(0.22, 0.60, 1.0) * (c * c * uChaos.x * 0.85);
        }
      }
      col += atrialCol * atrialMask;

      // 2. Ventricular Depolarization (Crimson fast Purkinje / Amber slow trans-septal) & VF Chaos
      vec3 ventCol = vec3(0.0);
      if (ventMask > 0.01) {
        vec3 rvBase = mix(vec3(0.96, 0.18, 0.24), vec3(1.0, 0.46, 0.10), uRvWave.z);
        vec3 rvCrest = mix(vec3(1.0, 0.74, 0.50), vec3(1.0, 0.86, 0.38), uRvWave.z);
        vec3 lvBase = mix(vec3(0.96, 0.18, 0.24), vec3(1.0, 0.46, 0.10), uLvWave.z);
        vec3 lvCrest = mix(vec3(1.0, 0.74, 0.50), vec3(1.0, 0.86, 0.38), uLvWave.z);

        ventCol += evalWavefront(
          vScenePos, uRvOrigin, uRvWave.x, uRvWave.y, 1.35, rvBase, rvCrest
        ) * rightMask;
        ventCol += evalWavefront(
          vScenePos, uLvOrigin, uLvWave.x, uLvWave.y, 1.50, lvBase, lvCrest
        ) * leftMask;

        // ST Plateau subtle glow
        if (uRepol.x > 0.01) {
          ventCol += vec3(0.06, 0.62, 0.48) * (uRepol.x * 0.18);
        }

        // Ventricular Repolarization (Emerald T-wave sweeping apex -> base)
        if (uRepol.z > 0.01 && uRepol.y > 0.005) {
          float rDist = distance(vScenePos, uLvApex);
          float rFront = uRepol.y * 1.95;
          float rBand = 0.36;
          if (rDist <= rFront + rBand) {
            float rBehind = rDist <= rFront ? 1.0 : max(0.0, 1.0 - (rDist - rFront) / rBand);
            float rCrest = max(0.0, 1.0 - abs(rDist - rFront) / (rBand * 0.85));
            float kFill = rBehind * uRepol.z * 0.34 * uRepol.w;
            float kCrest = rCrest * rCrest * uRepol.z * 0.58 * uRepol.w;
            ventCol += vec3(0.06, 0.78, 0.50) * kFill + vec3(0.45, 0.98, 0.78) * kCrest;
          }
        }

        // Chaotic VF multi-wavelet turbulence
        if (uChaos.y > 0.01) {
          float v1 = sin(vScenePos.x * 8.2 + vScenePos.y * 6.0 + uTime * 8.4);
          float v2 = cos(vScenePos.z * 8.6 - vScenePos.y * 6.8 - uTime * 7.2);
          float v3 = sin((vScenePos.x + vScenePos.z) * 7.2 + uTime * 9.1);
          float c = max(0.0, (v1 + v2 + v3) / 3.0 + 0.18);
          ventCol += vec3(1.0, 0.34, 0.12) * (c * c * uChaos.y * 0.95);
        }
      }
      col += ventCol * ventMask * scarSilence;

      float alpha = clamp(max(max(col.r, col.g), col.b), 0.0, 0.82);
      gl_FragColor = vec4(min(col, vec3(0.95)), alpha);
    }
  `;

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  return { material, uniforms };
}

function buildPathologyZones(root: THREE.Group) {
  // 1. Anterior-Apical LV Transmural Injury Zone (STEMI)
  const stemiGeo = new THREE.SphereGeometry(0.36, 24, 18);
  stemiGeo.scale(1.08, 1.22, 0.52);
  const stemiMat = new THREE.MeshBasicMaterial({
    color: 0xff3b30,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const anteriorStemi = new THREE.Mesh(stemiGeo, stemiMat);
  anteriorStemi.position.copy(HEART_LANDMARKS.anteriorLvZone);
  anteriorStemi.rotation.set(0.18, 0.42, -0.18);
  anteriorStemi.visible = false;
  anteriorStemi.renderOrder = 6;
  root.add(anteriorStemi);

  // 2. Subendocardial LV Ischemia Inner Glow (NSTEMI)
  const nstemiGeo = new THREE.SphereGeometry(0.42, 24, 18);
  nstemiGeo.scale(0.92, 1.18, 0.78);
  const nstemiMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const subendocardialNstemi = new THREE.Mesh(nstemiGeo, nstemiMat);
  subendocardialNstemi.position.set(0.34, -0.44, 0.14);
  subendocardialNstemi.visible = false;
  subendocardialNstemi.renderOrder = 6;
  root.add(subendocardialNstemi);

  // 3. Chronic MI Anterior Fibrotic Scar Patch (electrically silent window)
  const scarGeo = new THREE.SphereGeometry(0.34, 24, 18);
  scarGeo.scale(1.05, 1.18, 0.45);
  const scarMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    emissive: 0x0f172a,
    transparent: true,
    opacity: 0.7,
    roughness: 0.88,
    metalness: 0.08,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const anteriorScar = new THREE.Mesh(scarGeo, scarMat);
  anteriorScar.position.copy(HEART_LANDMARKS.anteriorLvZone);
  anteriorScar.rotation.set(0.18, 0.42, -0.18);
  anteriorScar.visible = false;
  anteriorScar.renderOrder = 7;
  root.add(anteriorScar);

  // 4. Diffuse Epicardial Inflammation Rim (Acute Pericarditis)
  const periGeo = new THREE.SphereGeometry(1.18, 32, 24);
  periGeo.scale(0.92, 1.06, 0.78);
  const periMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const epicardialPericarditis = new THREE.Mesh(periGeo, periMat);
  epicardialPericarditis.position.set(0.04, -0.14, 0.06);
  epicardialPericarditis.visible = false;
  epicardialPericarditis.renderOrder = 5;
  root.add(epicardialPericarditis);

  // 5. Massive Pericardial Effusion Fluid Sac
  const effGeo = new THREE.SphereGeometry(1.48, 36, 26);
  effGeo.scale(0.96, 1.08, 0.84);
  const effMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.2,
    transparent: true,
    opacity: 0.15,
    roughness: 0.14,
    metalness: 0.05,
    clearcoat: 1.0,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const pericardialEffusion = new THREE.Mesh(effGeo, effMat);
  pericardialEffusion.position.set(0.02, -0.06, 0.04);
  pericardialEffusion.visible = false;
  pericardialEffusion.renderOrder = 8;
  root.add(pericardialEffusion);

  // 6. Brugada Syndrome RVOT Anterior Epicardial Channelopathy Patch
  const brugGeo = new THREE.SphereGeometry(0.26, 22, 18);
  brugGeo.scale(1.05, 1.15, 0.65);
  const brugMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const brugadaRvot = new THREE.Mesh(brugGeo, brugMat);
  brugadaRvot.position.copy(HEART_LANDMARKS.rvotZone);
  brugadaRvot.visible = false;
  brugadaRvot.renderOrder = 6;
  root.add(brugadaRvot);

  return {
    anteriorStemi,
    subendocardialNstemi,
    anteriorScar,
    epicardialPericarditis,
    pericardialEffusion,
    brugadaRvot,
  };
}

function disposeObjectResources(obj: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  obj.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      if (node.geometry) geometries.add(node.geometry);
      if (Array.isArray(node.material)) {
        node.material.forEach((m) => materials.add(m));
      } else if (node.material) {
        materials.add(node.material);
      }
    }
  });

  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => {
    const std = m as THREE.MeshStandardMaterial;
    std.map?.dispose();
    std.normalMap?.dispose();
    std.roughnessMap?.dispose();
    std.metalnessMap?.dispose();
    std.emissiveMap?.dispose();
    m.dispose();
  });
}

export function createHeartModel3DRig(): HeartModel3DRig {
  const root = new THREE.Group();
  const modelWrapper = new THREE.Group();
  modelWrapper.scale.setScalar(HEART_MODEL_SCALE);
  modelWrapper.position.copy(HEART_MODEL_OFFSET);
  root.add(modelWrapper);

  // Anterior LV scar center in raw GLB local coordinates
  const scarCenterLocal = HEART_LANDMARKS.anteriorLvZone
    .clone()
    .sub(HEART_MODEL_OFFSET)
    .divideScalar(HEART_MODEL_SCALE);

  const sharedUniforms: SharedCardiacUniforms = {
    uTime: { value: 0 },
    uAtrialBeat: { value: new THREE.Vector2(0, 0) },
    uVentBeat: { value: new THREE.Vector2(0, 0) },
    uQuiver: { value: new THREE.Vector2(0, 0) },
    uChamberScales: { value: new THREE.Vector4(1, 1, 1, 1) },
    uScarCenterLocal: { value: scarCenterLocal },
    uScarStrength: { value: 0 },
  };

  const wavefront = createMyocardiumWavefrontMaterial(sharedUniforms);
  const pathologyZones = buildPathologyZones(root);

  let isDisposed = false;
  let loadedScene: THREE.Group | null = null;
  let wavefrontOverlayMesh: THREE.Mesh | null = null;
  let myocardiumMaterial: THREE.MeshPhysicalMaterial | null = null;
  let currentProfile: Condition3DProfile | null = null;

  const syncMyocardiumOpacity = () => {
    if (!myocardiumMaterial || !currentProfile) return;
    const hasHypertrophy =
      currentProfile.raScale > 1.05 ||
      currentProfile.laScale > 1.05 ||
      currentProfile.rvScale > 1.05 ||
      currentProfile.lvScale > 1.05;
    myocardiumMaterial.opacity = hasHypertrophy ? 0.56 : 0.5;
  };

  // Create semi-translucent clinical anatomical materials tailored per mesh part
  const createPartMaterial = (meshName: string): THREE.Material | null => {
    const lower = meshName.toLowerCase();

    // Hide static yellow conduction mesh baked into the GLB;
    // our dynamic `conductionSystem3D.ts` renders live progressive conduction & pathology markers.
    if (lower.includes('conduction')) {
      return null;
    }

    if (lower.includes('heart_basis')) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xd96b7c,
        emissive: 0x32101a,
        emissiveIntensity: 0.34,
        transparent: true,
        opacity: 0.5,
        roughness: 0.28,
        metalness: 0.04,
        clearcoat: 0.72,
        clearcoatRoughness: 0.22,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      attachCardiacContraction(mat, sharedUniforms, 'myocardium');
      myocardiumMaterial = mat;
      return mat;
    }

    if (lower.includes('septum')) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xcbd5e1,
        emissive: 0x1e293b,
        emissiveIntensity: 0.2,
        transparent: true,
        opacity: 0.22,
        roughness: 0.36,
        metalness: 0.04,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      attachCardiacContraction(mat, sharedUniforms, 'septum');
      return mat;
    }

    if (lower.includes('aorta')) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0xd66876,
        emissive: 0x2c0e16,
        emissiveIntensity: 0.28,
        transparent: true,
        opacity: 0.56,
        roughness: 0.32,
        metalness: 0.05,
        clearcoat: 0.55,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      attachCardiacContraction(mat, sharedUniforms, 'aorta');
      return mat;
    }

    if (lower.includes('pulmonary')) {
      const mat = new THREE.MeshPhysicalMaterial({
        color: 0x6b9bd2,
        emissive: 0x10253f,
        emissiveIntensity: 0.26,
        transparent: true,
        opacity: 0.5,
        roughness: 0.3,
        metalness: 0.05,
        clearcoat: 0.55,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      attachCardiacContraction(mat, sharedUniforms, 'pulmonary');
      return mat;
    }

    if (lower.includes('arteries1')) {
      // Coronary venous branches
      const mat = new THREE.MeshStandardMaterial({
        color: 0x5c85c6,
        emissive: 0x132444,
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0.4,
        roughness: 0.38,
        metalness: 0.06,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      attachCardiacContraction(mat, sharedUniforms, 'veins');
      return mat;
    }

    if (lower.includes('arteries')) {
      // Coronary arterial branches (LAD, RCA, LCx)
      const mat = new THREE.MeshStandardMaterial({
        color: 0xe25568,
        emissive: 0x3b0e16,
        emissiveIntensity: 0.28,
        transparent: true,
        opacity: 0.44,
        roughness: 0.35,
        metalness: 0.06,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      attachCardiacContraction(mat, sharedUniforms, 'arteries');
      return mat;
    }

    if (lower.includes('valve')) {
      // Internal heart valves (AV, aortic, pulmonary) kept subtle as anatomical landmarks
      const mat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        emissive: 0x1e293b,
        emissiveIntensity: 0.18,
        transparent: true,
        opacity: 0.2,
        roughness: 0.42,
        metalness: 0.05,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      attachCardiacContraction(mat, sharedUniforms, 'valves');
      return mat;
    }

    // Ligamentum arteriosum & any remaining anatomical detail
    const mat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      emissive: 0x1e293b,
      emissiveIntensity: 0.15,
      transparent: true,
      opacity: 0.36,
      roughness: 0.45,
      metalness: 0.05,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    attachCardiacContraction(mat, sharedUniforms, 'detail');
    return mat;
  };

  const loader = new GLTFLoader();
  const modelUrl = `${import.meta.env.BASE_URL}models/heart-model.glb`;

  loader.load(
    modelUrl,
    (gltf) => {
      if (isDisposed) {
        disposeObjectResources(gltf.scene);
        return;
      }

      loadedScene = gltf.scene;

      // Remove empty distant ZBrush camera/null node so bounding calculations stay clean
      const zbrushNull = loadedScene.getObjectByName('ZBrushDefault');
      zbrushNull?.parent?.remove(zbrushNull);

      const oldMaterials = new Set<THREE.Material>();

      loadedScene.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;

        if (Array.isArray(child.material)) {
          child.material.forEach((m) => oldMaterials.add(m));
        } else if (child.material) {
          oldMaterials.add(child.material);
        }

        const nextMat = createPartMaterial(child.name);
        if (!nextMat) {
          child.visible = false;
          return;
        }

        child.material = nextMat;
        child.castShadow = false;
        child.receiveShadow = false;

        const lower = child.name.toLowerCase();
        if (lower.includes('septum') || lower.includes('valve')) {
          child.renderOrder = 3;
        } else if (lower.includes('arteries')) {
          child.renderOrder = 5;
        } else {
          child.renderOrder = 4;
        }

        // Attach synchronized GPU wavefront + Fresnel rim overlay sharing Heart_basis1 geometry
        if (lower.includes('heart_basis') && !wavefrontOverlayMesh) {
          wavefrontOverlayMesh = new THREE.Mesh(child.geometry, wavefront.material);
          wavefrontOverlayMesh.name = 'Heart_Wavefront_Overlay';
          wavefrontOverlayMesh.renderOrder = 5;
          child.parent?.add(wavefrontOverlayMesh);
        }
      });

      // Dispose original GLB materials & textures replaced by our clinical translucent materials
      oldMaterials.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        std.metalnessMap?.dispose();
        std.emissiveMap?.dispose();
        m.dispose();
      });

      modelWrapper.add(loadedScene);
      syncMyocardiumOpacity();
    },
    undefined,
    (error) => {
      console.error('Failed to load 3D heart model:', modelUrl, error);
    },
  );

  const applyProfile = (profile: Condition3DProfile) => {
    currentProfile = profile;
    sharedUniforms.uChamberScales.value.set(
      profile.raScale,
      profile.laScale,
      profile.rvScale,
      profile.lvScale,
    );

    // Subtle regional wall-motion reduction for anterior STEMI / Chronic MI scar
    if (profile.myocardialZone === 'anterior-scar') {
      sharedUniforms.uScarStrength.value = 0.92;
      (wavefront.uniforms.uScarZoneScene.value as THREE.Vector4).w = 0.34;
    } else if (profile.myocardialZone === 'anterior-stemi') {
      sharedUniforms.uScarStrength.value = 0.6;
      (wavefront.uniforms.uScarZoneScene.value as THREE.Vector4).w = 0;
    } else {
      sharedUniforms.uScarStrength.value = 0;
      (wavefront.uniforms.uScarZoneScene.value as THREE.Vector4).w = 0;
    }

    syncMyocardiumOpacity();

    // Toggle myocardial / pericardial pathology territory visuals
    pathologyZones.anteriorStemi.visible = profile.myocardialZone === 'anterior-stemi';
    pathologyZones.subendocardialNstemi.visible =
      profile.myocardialZone === 'subendocardial-nstemi';
    pathologyZones.anteriorScar.visible = profile.myocardialZone === 'anterior-scar';
    pathologyZones.epicardialPericarditis.visible =
      profile.myocardialZone === 'epicardial-pericarditis';
    pathologyZones.pericardialEffusion.visible =
      profile.myocardialZone === 'pericardial-effusion';
    pathologyZones.brugadaRvot.visible = profile.myocardialZone === 'brugada-rvot';

    if (profile.myocardialZone !== 'pericardial-effusion') {
      modelWrapper.rotation.set(0, 0, 0);
    }
  };

  const updateWavefronts = (input: MyocardialWaveUpdateInput) => {
    const { profile, timeSec } = input;
    const isAfib = profile.reentryMode === 'afib';
    const isVf = profile.reentryMode === 'vf';

    sharedUniforms.uTime.value = timeSec;
    sharedUniforms.uAtrialBeat.value.set(input.raContraction, input.laContraction);
    sharedUniforms.uVentBeat.value.set(input.rvContraction, input.lvContraction);
    sharedUniforms.uQuiver.value.set(input.atrialQuiver, input.ventricularQuiver);

    // Subtle pendular cardiac swing inside massive pericardial effusion (electrical alternans)
    if (profile.myocardialZone === 'pericardial-effusion') {
      modelWrapper.rotation.z = Math.sin(timeSec * 3.1) * 0.048;
      modelWrapper.rotation.x = Math.cos(timeSec * 2.4) * 0.022;
    }

    // Update GPU wavefront overlay uniforms
    (wavefront.uniforms.uRaOrigin.value as THREE.Vector3).copy(input.raOrigin);
    (wavefront.uniforms.uLaOrigin.value as THREE.Vector3).copy(input.laOrigin);
    (wavefront.uniforms.uRvOrigin.value as THREE.Vector3).copy(input.rvOrigin);
    (wavefront.uniforms.uLvOrigin.value as THREE.Vector3).copy(input.lvOrigin);

    (wavefront.uniforms.uRaWave.value as THREE.Vector2).set(
      input.raSpread,
      input.raIntensity,
    );
    (wavefront.uniforms.uLaWave.value as THREE.Vector2).set(
      input.laSpread,
      input.laIntensity,
    );
    (wavefront.uniforms.uRvWave.value as THREE.Vector3).set(
      input.rvSpread,
      input.rvIntensity,
      input.rvSlow ? 1 : 0,
    );
    (wavefront.uniforms.uLvWave.value as THREE.Vector3).set(
      input.lvSpread,
      input.lvIntensity,
      input.lvSlow ? 1 : 0,
    );

    const repolBoost =
      profile.metabolicMode === 'hyperkalemia'
        ? 1.45
        : profile.metabolicMode === 'long-qt'
          ? 1.2
          : 1.0;

    (wavefront.uniforms.uRepol.value as THREE.Vector4).set(
      input.stPlateauIntensity,
      input.repolProgress,
      input.repolIntensity,
      repolBoost,
    );
    (wavefront.uniforms.uChaos.value as THREE.Vector2).set(
      isAfib ? 0.72 : 0,
      isVf ? 0.94 : 0,
    );

    // Pulse active myocardial pathology overlays subtly
    if (pathologyZones.anteriorStemi.visible) {
      const m = pathologyZones.anteriorStemi.material as THREE.MeshBasicMaterial;
      m.opacity = 0.24 + 0.2 * input.stPlateauIntensity + 0.07 * Math.sin(timeSec * 4.5);
    }
    if (pathologyZones.subendocardialNstemi.visible) {
      const m = pathologyZones.subendocardialNstemi.material as THREE.MeshBasicMaterial;
      m.opacity = 0.18 + 0.18 * input.stPlateauIntensity + 0.05 * Math.sin(timeSec * 4);
    }
    if (pathologyZones.brugadaRvot.visible) {
      const m = pathologyZones.brugadaRvot.material as THREE.MeshBasicMaterial;
      m.opacity = 0.24 + 0.22 * input.stPlateauIntensity + 0.07 * Math.sin(timeSec * 5);
    }
    if (pathologyZones.epicardialPericarditis.visible) {
      const m = pathologyZones.epicardialPericarditis.material as THREE.MeshBasicMaterial;
      m.opacity = 0.13 + 0.12 * input.stPlateauIntensity;
    }
  };

  const dispose = () => {
    isDisposed = true;
    loadedScene = null;
    wavefront.material.dispose();
    disposeObjectResources(root);
  };

  return {
    root,
    applyProfile,
    updateWavefronts,
    dispose,
  };
}
