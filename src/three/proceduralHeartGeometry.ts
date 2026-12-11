import * as THREE from 'three';
import type { Condition3DProfile } from './conditionProfiles3D';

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
}

export const HEART_LANDMARKS: HeartAnatomyLandmarks = {
  saNode: new THREE.Vector3(-0.66, 0.78, 0.08),
  avNode: new THREE.Vector3(-0.08, 0.16, -0.02),
  hisStart: new THREE.Vector3(-0.05, 0.11, 0.01),
  hisBifurcation: new THREE.Vector3(0.02, -0.08, 0.07),
  raCenter: new THREE.Vector3(-0.46, 0.52, 0.06),
  laCenter: new THREE.Vector3(0.32, 0.54, -0.26),
  rvApex: new THREE.Vector3(0.06, -0.92, 0.42),
  lvApex: new THREE.Vector3(0.58, -1.12, 0.24),
  rvFreeWall: new THREE.Vector3(-0.46, -0.44, 0.46),
  lvLateralWall: new THREE.Vector3(0.76, -0.42, -0.06),
  septumMid: new THREE.Vector3(0.08, -0.46, 0.18),
  anteriorLvZone: new THREE.Vector3(0.46, -0.58, 0.44),
  rvotZone: new THREE.Vector3(-0.14, 0.14, 0.52),
  kentStart: new THREE.Vector3(0.62, 0.34, -0.08),
  kentEnd: new THREE.Vector3(0.72, -0.18, 0.08),
};

export interface ChamberWaveMesh {
  group: THREE.Group;
  glassMesh: THREE.Mesh;
  waveMesh: THREE.Mesh;
  basePositions: Float32Array;
  colorArray: Float32Array;
  colorAttr: THREE.BufferAttribute;
  vertexCount: number;
  baseScale: THREE.Vector3;
}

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
  timeSec: number;
  profile: Condition3DProfile;
}

export interface ProceduralHeartRig {
  root: THREE.Group;
  chambers: {
    ra: ChamberWaveMesh;
    la: ChamberWaveMesh;
    rv: ChamberWaveMesh;
    lv: ChamberWaveMesh;
    septum: ChamberWaveMesh;
  };
  pathologyZones: {
    anteriorStemi: THREE.Mesh;
    subendocardialNstemi: THREE.Mesh;
    anteriorScar: THREE.Mesh;
    epicardialPericarditis: THREE.Mesh;
    pericardialEffusion: THREE.Mesh;
    brugadaRvot: THREE.Mesh;
  };
  applyProfile: (profile: Condition3DProfile) => void;
  updateWavefronts: (input: MyocardialWaveUpdateInput) => void;
  dispose: () => void;
}

function createSculptedChamberGeometry(
  widthSegs: number,
  heightSegs: number,
  deform: (u: number, v: number, pos: THREE.Vector3) => void,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, widthSegs, heightSegs);
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const p = new THREE.Vector3();

  for (let i = 0; i < posAttr.count; i++) {
    p.fromBufferAttribute(posAttr, i);
    const phi = Math.acos(Math.max(-1, Math.min(1, p.y)));
    const theta = Math.atan2(p.z, p.x);
    deform(theta, phi, p);
    posAttr.setXYZ(i, p.x, p.y, p.z);
  }

  geo.computeVertexNormals();
  return geo;
}

function buildChamberPair(
  geometry: THREE.BufferGeometry,
  glassTint: number,
  glassOpacity: number,
  renderOrderBase: number,
): ChamberWaveMesh {
  const group = new THREE.Group();

  // Outer translucent clinical glass shell
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: glassTint,
    emissive: new THREE.Color(glassTint).multiplyScalar(0.12),
    transparent: true,
    opacity: glassOpacity,
    roughness: 0.16,
    metalness: 0.05,
    clearcoat: 0.9,
    clearcoatRoughness: 0.15,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const glassMesh = new THREE.Mesh(geometry, glassMat);
  glassMesh.renderOrder = renderOrderBase + 2;

  // Inner vertex-colored myocardial electrical wavefront shell
  const waveGeo = geometry.clone();
  waveGeo.scale(0.975, 0.975, 0.975);
  const posAttr = waveGeo.attributes.position as THREE.BufferAttribute;
  const vertexCount = posAttr.count;
  const basePositions = new Float32Array(posAttr.array.length);
  basePositions.set(posAttr.array as Float32Array);

  const colorArray = new Float32Array(vertexCount * 3);
  const colorAttr = new THREE.BufferAttribute(colorArray, 3);
  waveGeo.setAttribute('color', colorAttr);

  const waveMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.84,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const waveMesh = new THREE.Mesh(waveGeo, waveMat);
  waveMesh.renderOrder = renderOrderBase + 1;

  // Delicate subtle anatomical wireframe contour rim for chamber readability
  const rimMat = new THREE.MeshBasicMaterial({
    color: glassTint,
    transparent: true,
    opacity: 0.055,
    wireframe: true,
    depthWrite: false,
  });
  const rimMesh = new THREE.Mesh(geometry, rimMat);
  rimMesh.renderOrder = renderOrderBase;

  group.add(rimMesh);
  group.add(waveMesh);
  group.add(glassMesh);

  return {
    group,
    glassMesh,
    waveMesh,
    basePositions,
    colorArray,
    colorAttr,
    vertexCount,
    baseScale: new THREE.Vector3(1, 1, 1),
  };
}

function buildLVGeometry(): THREE.BufferGeometry {
  return createSculptedChamberGeometry(34, 26, (_theta, _phi, p) => {
    // Organic thick conical left ventricle tilted left-inferior-anterior toward apex
    const yNorm = p.y; // +1 at base, -1 at apex
    const taper = yNorm < 0 ? 1 - 0.58 * Math.pow(-yNorm, 1.35) : 1 - 0.14 * yNorm;
    let x = p.x * 0.54 * taper;
    let y = yNorm * 0.64;
    let z = p.z * 0.48 * taper;

    // Flatten medial septal side slightly where LV meets septum
    if (x < -0.15) {
      x = -0.15 + (x + 0.15) * 0.55;
    }

    // Tilt apex smoothly toward (+X left, -Y inferior, +Z anterior)
    const apexShift = Math.max(0, -yNorm);
    x += 0.36 + apexShift * 0.24;
    y += -0.46;
    z += -0.06 + apexShift * 0.3;

    p.set(x, y, z);
  });
}

function buildRVGeometry(): THREE.BufferGeometry {
  return createSculptedChamberGeometry(32, 24, (_theta, _phi, p) => {
    // Crescentic anterior-right ventricle wrapping front-right of LV + RVOT superiorly
    const yNorm = p.y;
    const taper = yNorm < 0 ? 1 - 0.52 * Math.pow(-yNorm, 1.3) : 1 - 0.18 * yNorm;
    let x = p.x * 0.44 * taper;
    let y = yNorm * 0.56;
    let z = p.z * 0.36 * taper;

    // Flatten posterior septal surface so RV wraps anteriorly
    if (z < -0.08) {
      z = -0.08 + (z + 0.08) * 0.42;
    }

    // Pull apex down-right-anterior, and pull upper outflow tract (RVOT) superiorly-anteriorly
    const apexPull = Math.max(0, -yNorm);
    const rvotPull = Math.max(0, yNorm);
    x += -0.24 + apexPull * 0.24 + rvotPull * 0.1;
    y += -0.38 + rvotPull * 0.14;
    z += 0.28 + apexPull * 0.12 + rvotPull * 0.08;

    p.set(x, y, z);
  });
}

function buildSeptumGeometry(): THREE.BufferGeometry {
  return createSculptedChamberGeometry(20, 20, (_theta, _phi, p) => {
    const yNorm = p.y;
    const taper = yNorm < 0 ? 1 - 0.45 * Math.pow(-yNorm, 1.2) : 1 - 0.15 * yNorm;
    let x = p.x * 0.095 * taper;
    let y = yNorm * 0.52;
    let z = p.z * 0.36 * taper;

    // Oblique anatomical tilt of interventricular septum
    const apexShift = Math.max(0, -yNorm);
    x += 0.04 + apexShift * 0.22 + z * 0.22;
    y += -0.44;
    z += 0.12 + apexShift * 0.16;

    p.set(x, y, z);
  });
}

function buildRAGeometry(): THREE.BufferGeometry {
  return createSculptedChamberGeometry(28, 22, (_theta, _phi, p) => {
    let x = p.x * 0.41;
    let y = p.y * 0.42;
    let z = p.z * 0.37;
    // Slight auricle bulge anteriorly-superiorly
    if (p.z > 0.25 && p.y > 0) {
      z += 0.06;
    }
    x += -0.46;
    y += 0.52;
    z += 0.06;
    p.set(x, y, z);
  });
}

function buildLAGeometry(): THREE.BufferGeometry {
  return createSculptedChamberGeometry(28, 22, (_theta, _phi, p) => {
    let x = p.x * 0.47;
    let y = p.y * 0.36;
    let z = p.z * 0.34;
    x += 0.32;
    y += 0.54;
    z += -0.26;
    p.set(x, y, z);
  });
}

function buildGreatVesselsGroup(): THREE.Group {
  const group = new THREE.Group();
  const vesselMat = new THREE.MeshPhysicalMaterial({
    color: 0x94a3b8,
    emissive: 0x1e293b,
    transparent: true,
    opacity: 0.14,
    roughness: 0.25,
    metalness: 0.05,
    clearcoat: 0.6,
    depthWrite: false,
  });

  const addTube = (points: THREE.Vector3[], radius: number, tubularSegs = 20) => {
    const curve = new THREE.CatmullRomCurve3(points);
    const geo = new THREE.TubeGeometry(curve, tubularSegs, radius, 14, false);
    const mesh = new THREE.Mesh(geo, vesselMat);
    mesh.renderOrder = 1;
    group.add(mesh);
  };

  // Superior Vena Cava (SVC) entering superior RA
  addTube(
    [
      new THREE.Vector3(-0.56, 0.82, -0.02),
      new THREE.Vector3(-0.58, 1.08, -0.04),
      new THREE.Vector3(-0.58, 1.32, -0.05),
    ],
    0.135,
  );

  // Inferior Vena Cava (IVC) stub
  addTube(
    [
      new THREE.Vector3(-0.52, 0.22, -0.18),
      new THREE.Vector3(-0.54, -0.06, -0.26),
    ],
    0.12,
    10,
  );

  // Ascending Aorta & Arch start
  addTube(
    [
      new THREE.Vector3(0.06, 0.16, 0.04),
      new THREE.Vector3(-0.08, 0.62, 0.06),
      new THREE.Vector3(-0.02, 1.08, -0.02),
      new THREE.Vector3(0.24, 1.24, -0.22),
      new THREE.Vector3(0.36, 1.02, -0.44),
    ],
    0.155,
    28,
  );

  // Pulmonary Trunk rising anteriorly from RVOT and bifurcating posteriorly
  addTube(
    [
      new THREE.Vector3(-0.14, 0.16, 0.44),
      new THREE.Vector3(-0.06, 0.56, 0.38),
      new THREE.Vector3(0.14, 0.88, 0.18),
      new THREE.Vector3(0.46, 0.92, -0.04),
    ],
    0.14,
    24,
  );

  // 4 Pulmonary Vein stubs entering posterior LA (key landmarks for AFib)
  const pvConfigs: [THREE.Vector3, THREE.Vector3][] = [
    [new THREE.Vector3(0.64, 0.66, -0.34), new THREE.Vector3(0.94, 0.74, -0.42)],
    [new THREE.Vector3(0.64, 0.44, -0.36), new THREE.Vector3(0.92, 0.42, -0.46)],
    [new THREE.Vector3(0.02, 0.66, -0.42), new THREE.Vector3(-0.22, 0.74, -0.58)],
    [new THREE.Vector3(0.02, 0.44, -0.44), new THREE.Vector3(-0.22, 0.42, -0.58)],
  ];
  for (const [a, b] of pvConfigs) {
    addTube([a, b], 0.065, 8);
  }

  // Fibrous AV Annulus separator ring (subtle visual landmark between atria and ventricles)
  const annulusGeo = new THREE.TorusGeometry(0.62, 0.014, 10, 48);
  const annulusMat = new THREE.MeshBasicMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const annulus = new THREE.Mesh(annulusGeo, annulusMat);
  annulus.position.set(0.02, 0.13, 0.02);
  annulus.rotation.set(Math.PI / 2 + 0.18, 0.12, -0.18);
  annulus.scale.set(1.18, 0.86, 1);
  group.add(annulus);

  return group;
}

function buildPathologyZones(root: THREE.Group) {
  // 1. Anterior-Apical LV Transmural Injury Zone (STEMI)
  const stemiGeo = new THREE.SphereGeometry(0.38, 24, 18);
  stemiGeo.scale(1.1, 1.25, 0.55);
  const stemiMat = new THREE.MeshBasicMaterial({
    color: 0xff3b30,
    transparent: true,
    opacity: 0.46,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const anteriorStemi = new THREE.Mesh(stemiGeo, stemiMat);
  anteriorStemi.position.copy(HEART_LANDMARKS.anteriorLvZone);
  anteriorStemi.rotation.set(0.2, 0.45, -0.2);
  anteriorStemi.visible = false;
  anteriorStemi.renderOrder = 6;
  root.add(anteriorStemi);

  // 2. Subendocardial LV Ischemia Inner Ring (NSTEMI)
  const nstemiGeo = buildLVGeometry();
  nstemiGeo.scale(0.84, 0.84, 0.84);
  const nstemiMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const subendocardialNstemi = new THREE.Mesh(nstemiGeo, nstemiMat);
  subendocardialNstemi.position.set(0.05, -0.04, 0);
  subendocardialNstemi.visible = false;
  subendocardialNstemi.renderOrder = 6;
  root.add(subendocardialNstemi);

  // 3. Chronic MI Anterior Fibrotic Scar Patch (electrically silent dark window)
  const scarGeo = new THREE.SphereGeometry(0.36, 24, 18);
  scarGeo.scale(1.08, 1.2, 0.48);
  const scarMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    emissive: 0x0f172a,
    transparent: true,
    opacity: 0.72,
    roughness: 0.85,
    metalness: 0.1,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const anteriorScar = new THREE.Mesh(scarGeo, scarMat);
  anteriorScar.position.copy(HEART_LANDMARKS.anteriorLvZone);
  anteriorScar.rotation.set(0.2, 0.45, -0.2);
  anteriorScar.visible = false;
  anteriorScar.renderOrder = 7;
  root.add(anteriorScar);

  // 4. Diffuse Epicardial Inflammation Rim (Acute Pericarditis)
  const periGeo = new THREE.SphereGeometry(1.16, 32, 24);
  periGeo.scale(0.92, 1.08, 0.76);
  const periMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const epicardialPericarditis = new THREE.Mesh(periGeo, periMat);
  epicardialPericarditis.position.set(0.08, -0.24, 0.08);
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
    opacity: 0.16,
    roughness: 0.12,
    metalness: 0.05,
    clearcoat: 1.0,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const pericardialEffusion = new THREE.Mesh(effGeo, effMat);
  pericardialEffusion.position.set(0.04, -0.1, 0.06);
  pericardialEffusion.visible = false;
  pericardialEffusion.renderOrder = 8;
  root.add(pericardialEffusion);

  // 6. Brugada Syndrome RVOT Anterior Epicardial Channelopathy Patch
  const brugGeo = new THREE.SphereGeometry(0.28, 22, 18);
  brugGeo.scale(1.05, 1.15, 0.65);
  const brugMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    transparent: true,
    opacity: 0.45,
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

function paintChamberWave(
  chamber: ChamberWaveMesh,
  origin: THREE.Vector3,
  spread: number,
  intensity: number,
  maxDist: number,
  baseR: number,
  baseG: number,
  baseB: number,
  crestR: number,
  crestG: number,
  crestB: number,
  options?: {
    repolProgress?: number;
    repolIntensity?: number;
    stPlateauIntensity?: number;
    scarCenter?: THREE.Vector3;
    scarRadius?: number;
    chaoticPhaseSec?: number;
    chaoticStrength?: number;
    metabolicBoost?: number;
  },
) {
  const pos = chamber.basePositions;
  const col = chamber.colorArray;
  const count = chamber.vertexCount;
  const waveRadius = spread * maxDist;
  const bandWidth = Math.max(0.18, maxDist * 0.16);

  const repolP = options?.repolProgress ?? 0;
  const repolI = options?.repolIntensity ?? 0;
  const stI = options?.stPlateauIntensity ?? 0;
  const scarC = options?.scarCenter;
  const scarR2 = options?.scarRadius ? options.scarRadius * options.scarRadius : 0;
  const chaoticSec = options?.chaoticPhaseSec ?? 0;
  const chaoticAmp = options?.chaoticStrength ?? 0;
  const repolBoost = options?.metabolicBoost ?? 1;

  for (let i = 0; i < count; i++) {
    const idx = i * 3;
    const vx = pos[idx];
    const vy = pos[idx + 1];
    const vz = pos[idx + 2];

    let r = 0.012;
    let g = 0.018;
    let b = 0.032;

    // Chronic MI scar blocks local electrical excitation
    let inScar = false;
    if (scarC && scarR2 > 0) {
      const sdx = vx - scarC.x;
      const sdy = vy - scarC.y;
      const sdz = vz - scarC.z;
      if (sdx * sdx + sdy * sdy + sdz * sdz < scarR2) {
        inScar = true;
      }
    }

    if (!inScar) {
      // 1. Chaotic multi-wavelet fibrillatory turbulence (AFib / VF)
      if (chaoticAmp > 0.01) {
        const w1 = Math.sin(vx * 7.5 + vy * 5.2 + chaoticSec * 6.5);
        const w2 = Math.cos(vz * 8.0 - vy * 6.4 - chaoticSec * 5.2);
        const w3 = Math.sin((vx - vz) * 6.8 + chaoticSec * 7.8);
        const crest = Math.max(0, (w1 + w2 + w3) / 3 + 0.15);
        const k = crest * crest * chaoticAmp;
        r += baseR * k * 1.15;
        g += baseG * k * 1.05;
        b += baseB * k * 1.15;
      }

      // 2. Organized progressive depolarization wavefront
      if (intensity > 0.01 && spread > 0.005) {
        const dx = vx - origin.x;
        const dy = vy - origin.y;
        const dz = vz - origin.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (dist <= waveRadius + bandWidth) {
          const behind = dist <= waveRadius ? 1 : Math.max(0, 1 - (dist - waveRadius) / bandWidth);
          const edgeDelta = Math.abs(dist - waveRadius);
          const crest = Math.max(0, 1 - edgeDelta / (bandWidth * 0.85));
          const trailFade = Math.max(0.28, 1 - Math.max(0, waveRadius - dist) / (maxDist * 1.15));

          const fillK = behind * trailFade * intensity * 0.65;
          const crestK = crest * crest * intensity * 0.95;

          r += baseR * fillK + crestR * crestK;
          g += baseG * fillK + crestG * crestK;
          b += baseB * fillK + crestB * crestK;
        }
      }

      // 3. ST Plateau glow
      if (stI > 0.01) {
        const k = stI * 0.24;
        r += 0.06 * k;
        g += 0.65 * k;
        b += 0.48 * k;
      }

      // 4. Ventricular Repolarization sweep (epicardial apex -> base)
      if (repolI > 0.01 && repolP > 0.005) {
        const rdx = vx - HEART_LANDMARKS.lvApex.x;
        const rdy = vy - HEART_LANDMARKS.lvApex.y;
        const rdz = vz - HEART_LANDMARKS.lvApex.z;
        const rDist = Math.sqrt(rdx * rdx + rdy * rdy + rdz * rdz);
        const rFront = repolP * 1.95;
        const rBand = 0.34;
        if (rDist <= rFront + rBand) {
          const rBehind = rDist <= rFront ? 1 : Math.max(0, 1 - (rDist - rFront) / rBand);
          const rCrest = Math.max(0, 1 - Math.abs(rDist - rFront) / (rBand * 0.85));
          const kFill = rBehind * repolI * 0.44 * repolBoost;
          const kCrest = rCrest * rCrest * repolI * 0.72 * repolBoost;
          r += 0.05 * kFill + 0.42 * kCrest;
          g += 0.78 * kFill + 0.98 * kCrest;
          b += 0.48 * kFill + 0.76 * kCrest;
        }
      }
    }

    col[idx] = Math.min(1, r);
    col[idx + 1] = Math.min(1, g);
    col[idx + 2] = Math.min(1, b);
  }

  chamber.colorAttr.needsUpdate = true;
}

export function createProceduralHeartRig(): ProceduralHeartRig {
  const root = new THREE.Group();

  const ra = buildChamberPair(buildRAGeometry(), 0xbfdbfe, 0.17, 2);
  const la = buildChamberPair(buildLAGeometry(), 0xc7d2fe, 0.17, 2);
  const rv = buildChamberPair(buildRVGeometry(), 0xfecdd3, 0.18, 3);
  const lv = buildChamberPair(buildLVGeometry(), 0xfda4af, 0.21, 3);
  const septum = buildChamberPair(buildSeptumGeometry(), 0xe2e8f0, 0.15, 2);

  root.add(ra.group);
  root.add(la.group);
  root.add(rv.group);
  root.add(lv.group);
  root.add(septum.group);

  const vessels = buildGreatVesselsGroup();
  root.add(vessels);

  const pathologyZones = buildPathologyZones(root);

  const applyProfile = (profile: Condition3DProfile) => {
    // Scale individual chambers smoothly around their anatomical centers for hypertrophy conditions
    const scaleAround = (chamber: ChamberWaveMesh, pivot: THREE.Vector3, s: number) => {
      chamber.group.scale.set(s, s, s);
      chamber.group.position.set(
        pivot.x * (1 - s),
        pivot.y * (1 - s),
        pivot.z * (1 - s),
      );
      const glassMat = chamber.glassMesh.material as THREE.MeshPhysicalMaterial;
      glassMat.opacity = s > 1.05 ? 0.28 : 0.18;
    };

    scaleAround(ra, HEART_LANDMARKS.raCenter, profile.raScale);
    scaleAround(la, HEART_LANDMARKS.laCenter, profile.laScale);
    scaleAround(rv, new THREE.Vector3(-0.22, -0.36, 0.26), profile.rvScale);
    scaleAround(lv, new THREE.Vector3(0.38, -0.46, -0.02), profile.lvScale);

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
  };

  const updateWavefronts = (input: MyocardialWaveUpdateInput) => {
    const { profile, timeSec } = input;
    const isAfib = profile.reentryMode === 'afib';
    const isVf = profile.reentryMode === 'vf';
    const isScar = profile.myocardialZone === 'anterior-scar';

    // Pulse active myocardial pathology patches subtly so they stay distinct without clutter
    if (pathologyZones.anteriorStemi.visible) {
      const m = pathologyZones.anteriorStemi.material as THREE.MeshBasicMaterial;
      m.opacity = 0.28 + 0.22 * input.stPlateauIntensity + 0.08 * Math.sin(timeSec * 4.5);
    }
    if (pathologyZones.subendocardialNstemi.visible) {
      const m = pathologyZones.subendocardialNstemi.material as THREE.MeshBasicMaterial;
      m.opacity = 0.2 + 0.2 * input.stPlateauIntensity + 0.06 * Math.sin(timeSec * 4);
    }
    if (pathologyZones.brugadaRvot.visible) {
      const m = pathologyZones.brugadaRvot.material as THREE.MeshBasicMaterial;
      m.opacity = 0.25 + 0.25 * input.stPlateauIntensity + 0.08 * Math.sin(timeSec * 5);
    }
    if (pathologyZones.epicardialPericarditis.visible) {
      const m = pathologyZones.epicardialPericarditis.material as THREE.MeshBasicMaterial;
      m.opacity = 0.14 + 0.14 * input.stPlateauIntensity;
    }

    // Atria (Blue clinical P-wave spectrum)
    paintChamberWave(
      ra,
      input.raOrigin,
      input.raSpread,
      input.raIntensity,
      1.05,
      0.16,
      0.48,
      1.0,
      0.58,
      0.86,
      1.0,
      {
        chaoticPhaseSec: timeSec,
        chaoticStrength: isAfib ? 0.65 : 0,
      },
    );
    paintChamberWave(
      la,
      input.laOrigin,
      input.laSpread,
      input.laIntensity,
      1.05,
      0.22,
      0.46,
      1.0,
      0.62,
      0.84,
      1.0,
      {
        chaoticPhaseSec: timeSec + 1.3,
        chaoticStrength: isAfib ? 0.78 : 0,
      },
    );

    // Ventricles (Crimson for fast Purkinje spread, Amber-Orange for slow trans-septal/ectopic spread)
    const rvBase: [number, number, number] = input.rvSlow ? [1.0, 0.44, 0.08] : [0.96, 0.16, 0.2];
    const rvCrest: [number, number, number] = input.rvSlow ? [1.0, 0.85, 0.35] : [1.0, 0.72, 0.48];
    const lvBase: [number, number, number] = input.lvSlow ? [1.0, 0.44, 0.08] : [0.96, 0.16, 0.2];
    const lvCrest: [number, number, number] = input.lvSlow ? [1.0, 0.85, 0.35] : [1.0, 0.72, 0.48];

    const repolBoost =
      profile.metabolicMode === 'hyperkalemia'
        ? 1.45
        : profile.metabolicMode === 'long-qt'
          ? 1.2
          : 1.0;

    paintChamberWave(
      rv,
      input.rvOrigin,
      input.rvSpread,
      input.rvIntensity,
      1.35,
      rvBase[0],
      rvBase[1],
      rvBase[2],
      rvCrest[0],
      rvCrest[1],
      rvCrest[2],
      {
        repolProgress: input.repolProgress,
        repolIntensity: input.repolIntensity,
        stPlateauIntensity: input.stPlateauIntensity,
        chaoticPhaseSec: timeSec,
        chaoticStrength: isVf ? 0.92 : 0,
        metabolicBoost: repolBoost,
      },
    );

    paintChamberWave(
      lv,
      input.lvOrigin,
      input.lvSpread,
      input.lvIntensity,
      1.48,
      lvBase[0],
      lvBase[1],
      lvBase[2],
      lvCrest[0],
      lvCrest[1],
      lvCrest[2],
      {
        repolProgress: input.repolProgress,
        repolIntensity: input.repolIntensity,
        stPlateauIntensity: input.stPlateauIntensity,
        scarCenter: isScar ? HEART_LANDMARKS.anteriorLvZone : undefined,
        scarRadius: isScar ? 0.34 : 0,
        chaoticPhaseSec: timeSec + 0.9,
        chaoticStrength: isVf ? 0.96 : 0,
        metabolicBoost: repolBoost,
      },
    );

    paintChamberWave(
      septum,
      HEART_LANDMARKS.septumMid,
      Math.max(input.rvSpread, input.lvSpread),
      Math.max(input.rvIntensity, input.lvIntensity) * 0.9,
      1.1,
      0.96,
      0.34,
      0.16,
      1.0,
      0.84,
      0.48,
      {
        repolProgress: input.repolProgress,
        repolIntensity: input.repolIntensity * 0.6,
        stPlateauIntensity: input.stPlateauIntensity * 0.5,
        chaoticPhaseSec: timeSec + 0.4,
        chaoticStrength: isVf ? 0.7 : 0,
      },
    );
  };

  const dispose = () => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return {
    root,
    chambers: { ra, la, rv, lv, septum },
    pathologyZones,
    applyProfile,
    updateWavefronts,
    dispose,
  };
}
