import * as THREE from 'three';
import type { HeartPropagationState } from '../utils/heartPropagation';
import type { Condition3DProfile } from './conditionProfiles3D';
import { HEART_LANDMARKS } from './proceduralHeartGeometry';

interface ProgressiveFiber {
  mesh: THREE.Mesh;
  colorArray: Float32Array;
  colorAttr: THREE.BufferAttribute;
  tParams: Float32Array;
  vertexCount: number;
}

export interface ConductionSystem3DRig {
  root: THREE.Group;
  applyProfile: (profile: Condition3DProfile) => void;
  update: (
    prop: HeartPropagationState,
    profile: Condition3DProfile,
    cycleProgress: number,
    timeSec: number,
  ) => void;
  dispose: () => void;
}

function createProgressiveFiber(
  points: THREE.Vector3[],
  radius: number,
  tubularSegs = 28,
): ProgressiveFiber {
  const curve = new THREE.CatmullRomCurve3(points);
  const radialSegs = 8;
  const geo = new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false);
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const vertexCount = posAttr.count;

  const tParams = new Float32Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) {
    tParams[i] = uvAttr.getX(i); // 0 along start -> 1 along end of tube
  }

  const colorArray = new Float32Array(vertexCount * 3);
  const colorAttr = new THREE.BufferAttribute(colorArray, 3);
  geo.setAttribute('color', colorAttr);

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 10;

  return {
    mesh,
    colorArray,
    colorAttr,
    tParams,
    vertexCount,
  };
}

function updateFiber(
  fiber: ProgressiveFiber,
  progress: number,
  intensity: number,
  activeColor: THREE.Color,
  inactiveColor: THREE.Color,
  sparkColor: THREE.Color,
  dimmed = false,
) {
  const col = fiber.colorArray;
  const tArr = fiber.tParams;
  const count = fiber.vertexCount;
  const baseFactor = dimmed ? 0.45 : 1.0;
  const showActive = progress > 0.005 && intensity > 0.01;
  const showSpark = showActive && progress > 0.02 && progress < 0.98;

  for (let i = 0; i < count; i++) {
    const t = tArr[i];
    let r = inactiveColor.r * baseFactor;
    let g = inactiveColor.g * baseFactor;
    let b = inactiveColor.b * baseFactor;

    if (showActive && t <= progress + 0.04) {
      const lit = t <= progress ? 1 : Math.max(0, 1 - (t - progress) / 0.04);
      const k = lit * intensity;
      r = r * (1 - k) + activeColor.r * k;
      g = g * (1 - k) + activeColor.g * k;
      b = b * (1 - k) + activeColor.b * k;

      if (showSpark) {
        const sparkDist = Math.abs(t - progress);
        if (sparkDist < 0.09) {
          const sk = (1 - sparkDist / 0.09) * intensity;
          r = Math.min(1, r + sparkColor.r * sk * 0.75);
          g = Math.min(1, g + sparkColor.g * sk * 0.75);
          b = Math.min(1, b + sparkColor.b * sk * 0.75);
        }
      }
    }

    const idx = i * 3;
    col[idx] = r;
    col[idx + 1] = g;
    col[idx + 2] = b;
  }

  fiber.colorAttr.needsUpdate = true;
}

function createNodeMarker(position: THREE.Vector3, radius: number, colorHex: number) {
  const group = new THREE.Group();
  group.position.copy(position);

  const coreMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const core = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 14), coreMat);
  core.renderOrder = 12;

  const haloMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.9, 18, 14), haloMat);
  halo.renderOrder = 11;

  group.add(halo);
  group.add(core);
  return { group, core, halo, coreMat, haloMat };
}

function createBlockCrossMarker(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const barGeo = new THREE.BoxGeometry(0.18, 0.036, 0.036);
  const bar1 = new THREE.Mesh(barGeo, mat);
  bar1.rotation.z = Math.PI / 4;
  bar1.renderOrder = 15;

  const bar2 = new THREE.Mesh(barGeo, mat);
  bar2.rotation.z = -Math.PI / 4;
  bar2.renderOrder = 15;

  const ringGeo = new THREE.TorusGeometry(0.11, 0.015, 10, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfda4af,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.renderOrder = 14;

  group.add(ring, bar1, bar2);
  group.visible = false;
  return group;
}

function createReentryLoop(
  points: THREE.Vector3[],
  colorHex: number,
  radius = 0.016,
): { group: THREE.Group; curve: THREE.CatmullRomCurve3; sparks: THREE.Mesh[] } {
  const group = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points, true);
  const tubeGeo = new THREE.TubeGeometry(curve, 44, radius, 8, true);
  const tubeMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const tube = new THREE.Mesh(tubeGeo, tubeMat);
  tube.renderOrder = 12;
  group.add(tube);

  const sparks: THREE.Mesh[] = [];
  const sparkGeo = new THREE.SphereGeometry(radius * 2.6, 12, 10);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  for (let i = 0; i < 2; i++) {
    const spark = new THREE.Mesh(sparkGeo, sparkMat);
    spark.renderOrder = 13;
    group.add(spark);
    sparks.push(spark);
  }

  group.visible = false;
  return { group, curve, sparks };
}

export function createConductionSystem3DRig(): ConductionSystem3DRig {
  const root = new THREE.Group();

  // Colors
  const inactiveColor = new THREE.Color(0x475569);
  const blockedInactiveColor = new THREE.Color(0x334155);
  const atrialBlue = new THREE.Color(0x3b82f6);
  const avAmber = new THREE.Color(0xf59e0b);
  const ventRed = new THREE.Color(0xef4444);
  const fascicleOrange = new THREE.Color(0xf97316);
  const kentPurple = new THREE.Color(0xc084fc);
  const sparkWhiteBlue = new THREE.Color(0xbfdbfe);
  const sparkGold = new THREE.Color(0xfef08a);

  // 1. Primary Nodes (SA & AV)
  const saNode = createNodeMarker(HEART_LANDMARKS.saNode, 0.068, 0x3b82f6);
  const avNode = createNodeMarker(HEART_LANDMARKS.avNode, 0.066, 0xf59e0b);
  root.add(saNode.group, avNode.group);

  // 2. Atrial Conduction Tracts (Anterior/Middle/Posterior Internodal + Bachmann)
  const internodalAnt = createProgressiveFiber(
    [
      HEART_LANDMARKS.saNode,
      new THREE.Vector3(-0.44, 0.64, 0.3),
      new THREE.Vector3(-0.2, 0.38, 0.2),
      HEART_LANDMARKS.avNode,
    ],
    0.015,
    24,
  );
  const internodalMid = createProgressiveFiber(
    [
      HEART_LANDMARKS.saNode,
      new THREE.Vector3(-0.42, 0.54, -0.06),
      new THREE.Vector3(-0.2, 0.34, -0.06),
      HEART_LANDMARKS.avNode,
    ],
    0.014,
    22,
  );
  const internodalPost = createProgressiveFiber(
    [
      HEART_LANDMARKS.saNode,
      new THREE.Vector3(-0.62, 0.46, -0.18),
      new THREE.Vector3(-0.34, 0.24, -0.2),
      HEART_LANDMARKS.avNode,
    ],
    0.014,
    22,
  );
  const bachmann = createProgressiveFiber(
    [
      HEART_LANDMARKS.saNode,
      new THREE.Vector3(-0.26, 0.76, 0.02),
      new THREE.Vector3(0.14, 0.7, -0.14),
      new THREE.Vector3(0.52, 0.56, -0.3),
    ],
    0.017,
    26,
  );

  // 3. Bundle of His
  const hisBundle = createProgressiveFiber(
    [
      HEART_LANDMARKS.avNode,
      new THREE.Vector3(-0.03, 0.06, 0.02),
      HEART_LANDMARKS.hisBifurcation,
    ],
    0.024,
    18,
  );

  // 4. Right Bundle Branch (RBB)
  const rbb = createProgressiveFiber(
    [
      HEART_LANDMARKS.hisBifurcation,
      new THREE.Vector3(-0.04, -0.34, 0.22),
      new THREE.Vector3(-0.02, -0.68, 0.36),
      new THREE.Vector3(-0.2, -0.78, 0.42),
      new THREE.Vector3(-0.38, -0.56, 0.42),
    ],
    0.018,
    30,
  );

  // 5. Left Bundle Branch (Main Trunk + LPF inferior-posterior + LAF superior-anterior)
  const lbbLpf = createProgressiveFiber(
    [
      HEART_LANDMARKS.hisBifurcation,
      new THREE.Vector3(0.12, -0.24, 0.04),
      new THREE.Vector3(0.26, -0.56, -0.04),
      new THREE.Vector3(0.46, -0.88, 0.08),
      new THREE.Vector3(0.64, -0.74, -0.12),
    ],
    0.02,
    30,
  );

  const laf = createProgressiveFiber(
    [
      new THREE.Vector3(0.1, -0.2, 0.05),
      new THREE.Vector3(0.32, -0.32, 0.18),
      new THREE.Vector3(0.56, -0.36, 0.22),
      new THREE.Vector3(0.7, -0.24, 0.1),
    ],
    0.017,
    24,
  );

  // 6. Purkinje Subendocardial Arbor Branches
  const purkinjeRv = [
    createProgressiveFiber(
      [new THREE.Vector3(-0.2, -0.78, 0.42), new THREE.Vector3(-0.42, -0.66, 0.45)],
      0.011,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(-0.32, -0.64, 0.43), new THREE.Vector3(-0.52, -0.38, 0.42)],
      0.011,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(-0.38, -0.56, 0.42), new THREE.Vector3(-0.46, -0.18, 0.46)],
      0.011,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(-0.08, -0.74, 0.38), new THREE.Vector3(-0.18, -0.44, 0.5)],
      0.011,
      12,
    ),
  ];

  const purkinjeLvInf = [
    createProgressiveFiber(
      [new THREE.Vector3(0.46, -0.88, 0.08), new THREE.Vector3(0.62, -1.04, 0.22)],
      0.012,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(0.52, -0.84, 0.02), new THREE.Vector3(0.74, -0.76, 0.08)],
      0.012,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(0.64, -0.74, -0.12), new THREE.Vector3(0.78, -0.52, -0.18)],
      0.012,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(0.48, -0.78, -0.06), new THREE.Vector3(0.62, -0.52, -0.34)],
      0.012,
      12,
    ),
  ];

  const purkinjeLvAnt = [
    createProgressiveFiber(
      [new THREE.Vector3(0.56, -0.36, 0.22), new THREE.Vector3(0.68, -0.48, 0.32)],
      0.012,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(0.64, -0.3, 0.16), new THREE.Vector3(0.8, -0.26, 0.02)],
      0.012,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(0.7, -0.24, 0.1), new THREE.Vector3(0.74, -0.04, -0.06)],
      0.012,
      12,
    ),
  ];

  const allStandardFibers = [
    internodalAnt,
    internodalMid,
    internodalPost,
    bachmann,
    hisBundle,
    rbb,
    lbbLpf,
    laf,
    ...purkinjeRv,
    ...purkinjeLvInf,
    ...purkinjeLvAnt,
  ];
  for (const f of allStandardFibers) {
    root.add(f.mesh);
  }

  // 7. WPW Accessory Pathway (Bundle of Kent bridging LA -> lateral LV across AV ring)
  const kentPathway = createProgressiveFiber(
    [
      HEART_LANDMARKS.kentStart,
      new THREE.Vector3(0.74, 0.12, 0.02),
      HEART_LANDMARKS.kentEnd,
    ],
    0.022,
    18,
  );
  kentPathway.mesh.visible = false;
  root.add(kentPathway.mesh);

  // 8. Anatomical Block Cross Marker (positioned dynamically per block site)
  const blockMarker = createBlockCrossMarker();
  root.add(blockMarker);

  // 9. Ectopic / Escape Origin Spark Marker
  const ectopicMarker = createNodeMarker(new THREE.Vector3(), 0.075, 0xf97316);
  ectopicMarker.group.visible = false;
  root.add(ectopicMarker.group);

  // 10. Re-entry Circuits (AVNRT, Atrial Flutter CTI Ring, VT Scar Loop)
  const avnrtLoop = createReentryLoop(
    [
      new THREE.Vector3(-0.08, 0.25, 0.03),
      new THREE.Vector3(0.01, 0.17, 0.06),
      new THREE.Vector3(-0.08, 0.09, -0.02),
      new THREE.Vector3(-0.17, 0.17, -0.06),
    ],
    0xf59e0b,
    0.014,
  );
  const flutterLoop = createReentryLoop(
    [
      new THREE.Vector3(-0.62, 0.72, 0.12),
      new THREE.Vector3(-0.24, 0.66, 0.24),
      new THREE.Vector3(-0.22, 0.24, 0.14),
      new THREE.Vector3(-0.56, 0.22, -0.14),
      new THREE.Vector3(-0.74, 0.48, -0.1),
    ],
    0x38bdf8,
    0.016,
  );
  const vtLoop = createReentryLoop(
    [
      new THREE.Vector3(0.46, -0.54, 0.34),
      new THREE.Vector3(0.68, -0.58, 0.16),
      new THREE.Vector3(0.6, -0.84, 0.18),
      new THREE.Vector3(0.36, -0.78, 0.34),
    ],
    0xf97316,
    0.018,
  );
  root.add(avnrtLoop.group, flutterLoop.group, vtLoop.group);

  // 11. AFib Pulmonary Vein Trigger Sparks
  const afibSparksGroup = new THREE.Group();
  const pvSparkPositions = [
    new THREE.Vector3(0.64, 0.66, -0.34),
    new THREE.Vector3(0.64, 0.44, -0.36),
    new THREE.Vector3(0.06, 0.64, -0.4),
    new THREE.Vector3(-0.46, 0.56, 0.18),
  ];
  const afibSparkMeshes: THREE.Mesh[] = [];
  for (const pos of pvSparkPositions) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 12, 10),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    m.position.copy(pos);
    m.renderOrder = 13;
    afibSparksGroup.add(m);
    afibSparkMeshes.push(m);
  }
  afibSparksGroup.visible = false;
  root.add(afibSparksGroup);

  // 12. Transvenous Pacemaker Lead (SVC -> RA -> Tricuspid -> RV Apex)
  const pacemakerGroup = new THREE.Group();
  const leadCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.58, 1.32, -0.04),
    new THREE.Vector3(-0.52, 0.72, 0.04),
    new THREE.Vector3(-0.34, 0.24, 0.18),
    new THREE.Vector3(-0.18, -0.32, 0.32),
    HEART_LANDMARKS.rvApex,
  ]);
  const leadMesh = new THREE.Mesh(
    new THREE.TubeGeometry(leadCurve, 36, 0.018, 10, false),
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      metalness: 0.7,
      roughness: 0.2,
    }),
  );
  leadMesh.renderOrder = 13;
  const paceTip = createNodeMarker(HEART_LANDMARKS.rvApex, 0.065, 0x22d3ee);
  pacemakerGroup.add(leadMesh, paceTip.group);
  pacemakerGroup.visible = false;
  root.add(pacemakerGroup);

  const applyProfile = (profile: Condition3DProfile) => {
    kentPathway.mesh.visible = profile.hasAccessoryPathway;
    pacemakerGroup.visible = profile.hasPacemakerLead;

    // Position anatomical block cross marker
    blockMarker.visible = profile.blockSite !== 'none';
    if (profile.blockSite === 'av-node') {
      blockMarker.position.copy(HEART_LANDMARKS.avNode).add(new THREE.Vector3(0, -0.02, 0.06));
    } else if (profile.blockSite === 'his-distal') {
      blockMarker.position.set(0.0, -0.02, 0.08);
    } else if (profile.blockSite === 'av-complete') {
      blockMarker.position.set(-0.04, 0.05, 0.06);
    } else if (profile.blockSite === 'rbb') {
      blockMarker.position.set(-0.03, -0.32, 0.24);
    } else if (profile.blockSite === 'lbb') {
      blockMarker.position.set(0.11, -0.22, 0.08);
    } else if (profile.blockSite === 'laf') {
      blockMarker.position.set(0.32, -0.32, 0.22);
    } else if (profile.blockSite === 'lpf') {
      blockMarker.position.set(0.28, -0.6, -0.02);
    }

    // Ectopic / escape focus location
    ectopicMarker.group.visible =
      profile.ectopicSite !== 'none' && profile.ectopicSite !== 'rv-apex-pacemaker';
    if (profile.ectopicSite === 'av-junction') {
      ectopicMarker.group.position.copy(HEART_LANDMARKS.avNode);
      ectopicMarker.coreMat.color.setHex(0xf59e0b);
      ectopicMarker.haloMat.color.setHex(0xf59e0b);
    } else if (profile.ectopicSite === 'left-atrium') {
      ectopicMarker.group.position.set(0.54, 0.56, -0.22);
      ectopicMarker.coreMat.color.setHex(0x38bdf8);
      ectopicMarker.haloMat.color.setHex(0x38bdf8);
    } else if (profile.ectopicSite === 'rv-freewall') {
      ectopicMarker.group.position.copy(HEART_LANDMARKS.rvFreeWall);
      ectopicMarker.coreMat.color.setHex(0xf97316);
      ectopicMarker.haloMat.color.setHex(0xf97316);
    } else if (profile.ectopicSite === 'lv-apex') {
      ectopicMarker.group.position.set(0.46, -0.78, 0.24);
      ectopicMarker.coreMat.color.setHex(0xf97316);
      ectopicMarker.haloMat.color.setHex(0xf97316);
    }

    avnrtLoop.group.visible = profile.reentryMode === 'avnrt';
    flutterLoop.group.visible = profile.reentryMode === 'atrial-flutter';
    vtLoop.group.visible = profile.reentryMode === 'vt';
    afibSparksGroup.visible = profile.reentryMode === 'afib';
  };

  const update = (
    prop: HeartPropagationState,
    profile: Condition3DProfile,
    cycleProgress: number,
    timeSec: number,
  ) => {
    // 1. SA Node
    const saAct = profile.saActive ? prop.saActivity : 0;
    saNode.coreMat.color.setHex(profile.saActive ? (saAct > 0.1 ? 0x60a5fa : 0x3b82f6) : 0x475569);
    saNode.coreMat.opacity = profile.saActive ? 0.55 + saAct * 0.45 : 0.35;
    saNode.haloMat.opacity = profile.saActive ? 0.1 + saAct * 0.65 : 0;
    const saScale = 1 + saAct * 0.65;
    saNode.halo.scale.set(saScale, saScale, saScale);

    // 2. AV Node
    const avAct = prop.avActivity;
    avNode.coreMat.color.setHex(avAct > 0.15 ? 0xfbbf24 : 0xd97706);
    avNode.coreMat.opacity = 0.55 + avAct * 0.45;
    avNode.haloMat.opacity = 0.1 + avAct * 0.72;
    const avScale = 1 + avAct * 0.75 + (profile.blockSite === 'av-node' ? 0.2 : 0);
    avNode.halo.scale.set(avScale, avScale, avScale);

    // 3. Atrial Tracts
    const atrialDim = !profile.saActive;
    const iProg = profile.saActive ? prop.internodalProgress : 0;
    const iInt = profile.saActive ? prop.internodalIntensity : 0;
    const bProg = profile.saActive ? prop.bachmannProgress : 0;
    const bInt = profile.saActive ? prop.bachmannIntensity : 0;

    updateFiber(internodalAnt, iProg, iInt, atrialBlue, inactiveColor, sparkWhiteBlue, atrialDim);
    updateFiber(internodalMid, iProg, iInt, atrialBlue, inactiveColor, sparkWhiteBlue, atrialDim);
    updateFiber(internodalPost, iProg, iInt, atrialBlue, inactiveColor, sparkWhiteBlue, atrialDim);
    updateFiber(bachmann, bProg, bInt, atrialBlue, inactiveColor, sparkWhiteBlue, atrialDim);

    // 4. Bundle of His
    const hisDisabled =
      profile.reentryMode === 'vt' ||
      profile.reentryMode === 'vf' ||
      profile.ectopicSite === 'rv-freewall' ||
      profile.hasPacemakerLead;
    const hisProg = hisDisabled ? 0 : profile.blockSite === 'av-complete' ? Math.min(0.32, prop.hisProgress) : prop.hisProgress;
    const hisInt = hisDisabled ? 0 : prop.hisIntensity;
    updateFiber(hisBundle, hisProg, hisInt, avAmber, inactiveColor, sparkGold, hisDisabled);

    // 5. Bundle Branches & Purkinje
    const bypassHisPurkinje =
      hisDisabled || profile.blockSite === 'av-complete';
    const rbbProg = bypassHisPurkinje ? 0 : prop.rbbProgress;
    const rbbInt = bypassHisPurkinje ? 0 : prop.rbbIntensity;
    const lbbProg = bypassHisPurkinje ? 0 : prop.lbbTrunkProgress;
    const lbbInt = bypassHisPurkinje ? 0 : prop.lbbTrunkIntensity;
    const lafProg = bypassHisPurkinje ? 0 : prop.lafProgress;
    const lafInt = bypassHisPurkinje ? 0 : prop.lafIntensity;

    updateFiber(
      rbb,
      rbbProg,
      rbbInt,
      prop.rbbBlocked ? avAmber : ventRed,
      prop.rbbBlocked ? blockedInactiveColor : inactiveColor,
      sparkGold,
      bypassHisPurkinje,
    );
    updateFiber(
      lbbLpf,
      lbbProg,
      lbbInt,
      prop.lbbBlocked || prop.lpfBlocked ? avAmber : ventRed,
      prop.lbbBlocked || prop.lpfBlocked ? blockedInactiveColor : inactiveColor,
      sparkGold,
      bypassHisPurkinje,
    );
    updateFiber(
      laf,
      lafProg,
      lafInt,
      prop.lafBlocked ? avAmber : fascicleOrange,
      prop.lbbBlocked || prop.lafBlocked ? blockedInactiveColor : inactiveColor,
      sparkGold,
      bypassHisPurkinje,
    );

    const pRvProg = bypassHisPurkinje ? 0 : prop.purkinjeRvProgress;
    const pRvInt = bypassHisPurkinje ? 0 : prop.purkinjeRvIntensity;
    const pLvInfProg = bypassHisPurkinje ? 0 : prop.purkinjeLvInfProgress;
    const pLvInfInt = bypassHisPurkinje ? 0 : prop.purkinjeLvInfIntensity;
    const pLvAntProg = bypassHisPurkinje ? 0 : prop.purkinjeLvAntProgress;
    const pLvAntInt = bypassHisPurkinje ? 0 : prop.purkinjeLvAntIntensity;

    for (const f of purkinjeRv) {
      updateFiber(f, pRvProg, pRvInt, ventRed, inactiveColor, sparkGold, bypassHisPurkinje);
    }
    for (const f of purkinjeLvInf) {
      updateFiber(f, pLvInfProg, pLvInfInt, ventRed, inactiveColor, sparkGold, bypassHisPurkinje);
    }
    for (const f of purkinjeLvAnt) {
      updateFiber(f, pLvAntProg, pLvAntInt, fascicleOrange, inactiveColor, sparkGold, bypassHisPurkinje);
    }

    // 6. WPW Bundle of Kent (fires early during late P / PR -> delta wave!)
    if (profile.hasAccessoryPathway) {
      const kentProg = Math.min(1, Math.max(0, (prop.bachmannProgress - 0.35) / 0.65));
      const kentInt = Math.max(prop.bachmannIntensity, prop.lvWave.intensity * 0.9);
      updateFiber(kentPathway, kentProg, kentInt, kentPurple, inactiveColor, sparkGold);
    }

    // 7. Ectopic / Escape focus pulse
    if (ectopicMarker.group.visible) {
      const pulse =
        profile.ectopicSite === 'left-atrium'
          ? Math.max(prop.laWave.intensity, prop.raWave.intensity)
          : profile.ectopicSite === 'av-junction'
            ? prop.avActivity
            : Math.max(prop.rvWave.intensity, prop.lvWave.intensity);
      const s = 0.95 + pulse * 0.95;
      ectopicMarker.halo.scale.set(s, s, s);
      ectopicMarker.haloMat.opacity = 0.16 + pulse * 0.7;
    }

    // 8. Pacemaker RV Apex pacing spark right at QRS onset
    if (profile.hasPacemakerLead) {
      const spikePulse = Math.max(prop.rvWave.intensity, prop.lvWave.intensity * 0.6);
      const s = 1.0 + spikePulse * 1.45;
      paceTip.halo.scale.set(s, s, s);
      paceTip.haloMat.opacity = 0.25 + spikePulse * 0.75;
    }

    // 9. Animated Re-entry Circuits
    const animateLoop = (loop: { curve: THREE.CatmullRomCurve3; sparks: THREE.Mesh[] }, speed: number) => {
      for (let i = 0; i < loop.sparks.length; i++) {
        const u = ((cycleProgress * speed + i * 0.5) % 1 + 1) % 1;
        loop.curve.getPointAt(u, loop.sparks[i].position);
      }
    };
    if (avnrtLoop.group.visible) {
      animateLoop(avnrtLoop, 2.0);
    }
    if (flutterLoop.group.visible) {
      animateLoop(flutterLoop, 2.0);
    }
    if (vtLoop.group.visible) {
      animateLoop(vtLoop, 1.5);
    }
    if (afibSparksGroup.visible) {
      for (let i = 0; i < afibSparkMeshes.length; i++) {
        const m = afibSparkMeshes[i];
        const flicker = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(timeSec * (8 + i * 2.7) + i * 1.9), 2);
        (m.material as THREE.MeshBasicMaterial).opacity = flicker;
        const sc = 0.7 + flicker * 0.8;
        m.scale.set(sc, sc, sc);
      }
    }

    // 10. Subtle pulse on Block Cross Marker when impulse hits it
    if (blockMarker.visible) {
      const s = 1 + 0.14 * Math.sin(timeSec * 5.2);
      blockMarker.scale.set(s, s, s);
    }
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
    applyProfile,
    update,
    dispose,
  };
}
