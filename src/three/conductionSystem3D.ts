import * as THREE from 'three';
import type { HeartPropagationState } from '../utils/heartPropagation';
import type { Condition3DProfile } from './conditionProfiles3D';
import type { ConductionStructureId } from './conductionStructureInfo';
import { HEART_LANDMARKS } from './heartModel3D';

interface ProgressiveFiber {
  mesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  colorArray: Float32Array;
  colorAttr: THREE.BufferAttribute;
  tParams: Float32Array;
  vertexCount: number;
}

export interface ConductionSystem3DRig {
  root: THREE.Group;
  applyProfile: (profile: Condition3DProfile) => void;
  getPickables: () => THREE.Object3D[];
  setInteractionState: (
    hoveredId: ConductionStructureId | null,
    selectedId: ConductionStructureId | null,
  ) => void;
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
    curve,
    colorArray,
    colorAttr,
    tParams,
    vertexCount,
  };
}

const HIGHLIGHT_TINT = new THREE.Color(0x7dd3fc);

function updateFiber(
  fiber: ProgressiveFiber,
  progress: number,
  intensity: number,
  activeColor: THREE.Color,
  inactiveColor: THREE.Color,
  sparkColor: THREE.Color,
  dimmed = false,
  highlightLevel = 0,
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

    if (highlightLevel > 0) {
      r = Math.min(1, r + HIGHLIGHT_TINT.r * highlightLevel);
      g = Math.min(1, g + HIGHLIGHT_TINT.g * highlightLevel);
      b = Math.min(1, b + HIGHLIGHT_TINT.b * highlightLevel);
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
  // Calibrated directly to `heart-model.glb` RA/LA & internal Conduction_ geometry
  const internodalAnt = createProgressiveFiber(
    [
      HEART_LANDMARKS.saNode,
      new THREE.Vector3(-0.48, 0.36, 0.28),
      new THREE.Vector3(-0.28, 0.22, 0.16),
      HEART_LANDMARKS.avNode,
    ],
    0.017,
    24,
  );
  const internodalMid = createProgressiveFiber(
    [
      HEART_LANDMARKS.saNode,
      new THREE.Vector3(-0.46, 0.28, 0.04),
      new THREE.Vector3(-0.26, 0.16, -0.02),
      HEART_LANDMARKS.avNode,
    ],
    0.016,
    22,
  );
  const internodalPost = createProgressiveFiber(
    [
      HEART_LANDMARKS.saNode,
      new THREE.Vector3(-0.62, 0.24, -0.1),
      new THREE.Vector3(-0.36, 0.1, -0.14),
      HEART_LANDMARKS.avNode,
    ],
    0.016,
    22,
  );
  const bachmann = createProgressiveFiber(
    [
      HEART_LANDMARKS.saNode,
      new THREE.Vector3(-0.28, 0.44, 0.02),
      new THREE.Vector3(0.1, 0.42, -0.14),
      new THREE.Vector3(0.46, 0.32, -0.26),
    ],
    0.019,
    26,
  );

  // 3. Bundle of His (AV Node -> Top of Interventricular Septum)
  const hisBundle = createProgressiveFiber(
    [
      HEART_LANDMARKS.avNode,
      HEART_LANDMARKS.hisStart,
      HEART_LANDMARKS.hisBifurcation,
    ],
    0.026,
    18,
  );

  // 4. Right Bundle Branch (RBB descending right septal border -> RV Apex -> RV Free Wall)
  const rbb = createProgressiveFiber(
    [
      HEART_LANDMARKS.hisBifurcation,
      new THREE.Vector3(-0.04, -0.24, 0.24),
      new THREE.Vector3(-0.18, -0.46, 0.24),
      HEART_LANDMARKS.rvApex,
      new THREE.Vector3(-0.48, -0.44, 0.28),
    ],
    0.02,
    30,
  );

  // 5. Left Bundle Branch (Main Trunk) -> bifurcates into LAF & LPF
  const lbbBifurcation = new THREE.Vector3(0.22, -0.2, 0.2);

  const lbbTrunk = createProgressiveFiber(
    [
      HEART_LANDMARKS.hisBifurcation,
      new THREE.Vector3(0.15, -0.14, 0.21),
      lbbBifurcation,
    ],
    0.023,
    14,
  );

  const lpf = createProgressiveFiber(
    [
      lbbBifurcation,
      new THREE.Vector3(0.38, -0.46, 0.16),
      new THREE.Vector3(0.52, -0.74, 0.32),
      new THREE.Vector3(0.68, -0.58, 0.08),
    ],
    0.02,
    26,
  );

  const laf = createProgressiveFiber(
    [
      lbbBifurcation,
      new THREE.Vector3(0.38, -0.28, 0.34),
      new THREE.Vector3(0.56, -0.34, 0.32),
      new THREE.Vector3(0.68, -0.24, 0.1),
    ],
    0.019,
    24,
  );

  // 6. Purkinje Subendocardial Arbor Branches calibrated to GLB RV/LV walls
  const purkinjeRv = [
    createProgressiveFiber(
      [HEART_LANDMARKS.rvApex, new THREE.Vector3(-0.52, -0.54, 0.26)],
      0.013,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(-0.38, -0.5, 0.26), new THREE.Vector3(-0.62, -0.3, 0.28)],
      0.013,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(-0.48, -0.44, 0.28), new THREE.Vector3(-0.56, -0.14, 0.34)],
      0.013,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(-0.2, -0.54, 0.26), new THREE.Vector3(-0.24, -0.26, 0.44)],
      0.013,
      12,
    ),
  ];

  const purkinjeLvInf = [
    createProgressiveFiber(
      [new THREE.Vector3(0.52, -0.74, 0.32), HEART_LANDMARKS.lvApex],
      0.014,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(0.56, -0.68, 0.26), new THREE.Vector3(0.72, -0.62, 0.3)],
      0.014,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(0.68, -0.58, 0.08), new THREE.Vector3(0.76, -0.38, -0.08)],
      0.014,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(0.5, -0.64, 0.12), new THREE.Vector3(0.62, -0.44, -0.24)],
      0.014,
      12,
    ),
  ];

  const purkinjeLvAnt = [
    createProgressiveFiber(
      [new THREE.Vector3(0.56, -0.34, 0.32), new THREE.Vector3(0.58, -0.48, 0.48)],
      0.014,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(0.62, -0.3, 0.22), new THREE.Vector3(0.74, -0.28, 0.02)],
      0.014,
      12,
    ),
    createProgressiveFiber(
      [new THREE.Vector3(0.68, -0.24, 0.1), new THREE.Vector3(0.66, -0.06, -0.1)],
      0.014,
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
    lbbTrunk,
    lpf,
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
      new THREE.Vector3(0.7, -0.02, -0.1),
      HEART_LANDMARKS.kentEnd,
    ],
    0.024,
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
      new THREE.Vector3(-0.14, 0.18, 0.06),
      new THREE.Vector3(-0.04, 0.08, 0.1),
      new THREE.Vector3(-0.14, -0.02, 0.02),
      new THREE.Vector3(-0.24, 0.08, -0.04),
    ],
    0xf59e0b,
    0.015,
  );
  const flutterLoop = createReentryLoop(
    [
      new THREE.Vector3(-0.62, 0.44, 0.2),
      new THREE.Vector3(-0.28, 0.36, 0.26),
      new THREE.Vector3(-0.24, 0.08, 0.12),
      new THREE.Vector3(-0.52, 0.06, -0.14),
      new THREE.Vector3(-0.68, 0.28, -0.08),
    ],
    0x38bdf8,
    0.017,
  );
  const vtLoop = createReentryLoop(
    [
      new THREE.Vector3(0.42, -0.42, 0.44),
      new THREE.Vector3(0.64, -0.48, 0.24),
      new THREE.Vector3(0.56, -0.74, 0.32),
      new THREE.Vector3(0.32, -0.66, 0.46),
    ],
    0xf97316,
    0.019,
  );
  root.add(avnrtLoop.group, flutterLoop.group, vtLoop.group);

  // 11. AFib Pulmonary Vein Trigger Sparks
  const afibSparksGroup = new THREE.Group();
  const pvSparkPositions = [
    new THREE.Vector3(0.56, 0.36, -0.3),
    new THREE.Vector3(0.54, 0.18, -0.32),
    new THREE.Vector3(0.12, 0.36, -0.34),
    new THREE.Vector3(-0.48, 0.32, 0.14),
  ];
  const afibSparkMeshes: THREE.Mesh[] = [];
  for (const pos of pvSparkPositions) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 12, 10),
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
    HEART_LANDMARKS.svcEntry,
    new THREE.Vector3(-0.5, 0.56, 0.04),
    new THREE.Vector3(-0.42, 0.16, 0.1),
    new THREE.Vector3(-0.34, -0.26, 0.2),
    HEART_LANDMARKS.rvApex,
  ]);
  const leadMesh = new THREE.Mesh(
    new THREE.TubeGeometry(leadCurve, 36, 0.018, 10, false),
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.42,
      metalness: 0.7,
      roughness: 0.2,
    }),
  );
  leadMesh.renderOrder = 13;
  const paceTip = createNodeMarker(HEART_LANDMARKS.rvApex, 0.068, 0x22d3ee);
  pacemakerGroup.add(leadMesh, paceTip.group);
  pacemakerGroup.visible = false;
  root.add(pacemakerGroup);

  // ------------------------------------------------------------------
  // 13. Invisible Expanded Collider Hitboxes for Comfortable 3D Picking
  // ------------------------------------------------------------------
  const hitboxMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: false,
    colorWrite: false,
  });

  const allPickables: THREE.Mesh[] = [];

  const registerSphereHitbox = (
    parent: THREE.Object3D,
    id: ConductionStructureId,
    radius: number,
    localOffset?: THREE.Vector3,
  ) => {
    const collider = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), hitboxMat);
    if (localOffset) collider.position.copy(localOffset);
    collider.userData.conductionId = id;
    parent.add(collider);
    allPickables.push(collider);
  };

  const registerTubeHitbox = (
    parent: THREE.Object3D,
    id: ConductionStructureId,
    curve: THREE.CatmullRomCurve3,
    radius: number,
    tubularSegs = 16,
    closed = false,
  ) => {
    const collider = new THREE.Mesh(
      new THREE.TubeGeometry(curve, tubularSegs, radius, 6, closed),
      hitboxMat,
    );
    collider.userData.conductionId = id;
    parent.add(collider);
    allPickables.push(collider);
  };

  // Physiological structures
  registerSphereHitbox(saNode.group, 'sa-node', 0.145);
  registerSphereHitbox(avNode.group, 'av-node', 0.145);

  registerTubeHitbox(internodalAnt.mesh, 'atrial-tracts', internodalAnt.curve, 0.065);
  registerTubeHitbox(internodalMid.mesh, 'atrial-tracts', internodalMid.curve, 0.065);
  registerTubeHitbox(internodalPost.mesh, 'atrial-tracts', internodalPost.curve, 0.065);
  registerTubeHitbox(bachmann.mesh, 'atrial-tracts', bachmann.curve, 0.068);

  registerTubeHitbox(hisBundle.mesh, 'his-bundle', hisBundle.curve, 0.075, 12);
  registerTubeHitbox(rbb.mesh, 'rbb', rbb.curve, 0.07, 18);
  registerTubeHitbox(lbbTrunk.mesh, 'lbb', lbbTrunk.curve, 0.075, 10);
  registerTubeHitbox(lpf.mesh, 'lpf', lpf.curve, 0.07, 16);
  registerTubeHitbox(laf.mesh, 'laf', laf.curve, 0.068, 16);

  for (const f of [...purkinjeRv, ...purkinjeLvInf, ...purkinjeLvAnt]) {
    registerTubeHitbox(f.mesh, 'purkinje', f.curve, 0.06, 8);
  }

  // Pathological structures (colliders live under conditional parent groups so hidden = unpickable)
  registerTubeHitbox(kentPathway.mesh, 'kent-pathway', kentPathway.curve, 0.078, 14);
  registerSphereHitbox(blockMarker, 'block-site', 0.165);
  registerSphereHitbox(ectopicMarker.group, 'ectopic-focus', 0.155);
  registerTubeHitbox(avnrtLoop.group, 'ectopic-focus', avnrtLoop.curve, 0.065, 20, true);
  registerTubeHitbox(flutterLoop.group, 'ectopic-focus', flutterLoop.curve, 0.07, 22, true);
  registerTubeHitbox(vtLoop.group, 'ectopic-focus', vtLoop.curve, 0.075, 20, true);
  for (const pos of pvSparkPositions) {
    registerSphereHitbox(afibSparksGroup, 'ectopic-focus', 0.125, pos);
  }
  registerTubeHitbox(pacemakerGroup, 'pacemaker-lead', leadCurve, 0.072, 18);
  registerSphereHitbox(paceTip.group, 'pacemaker-lead', 0.145);

  const isEffectivelyVisible = (obj: THREE.Object3D): boolean => {
    let curr: THREE.Object3D | null = obj;
    while (curr) {
      if (!curr.visible) return false;
      curr = curr.parent;
    }
    return true;
  };

  const getPickables = (): THREE.Object3D[] =>
    allPickables.filter((mesh) => isEffectivelyVisible(mesh));

  let hoveredId: ConductionStructureId | null = null;
  let selectedId: ConductionStructureId | null = null;

  const setInteractionState = (
    nextHovered: ConductionStructureId | null,
    nextSelected: ConductionStructureId | null,
  ) => {
    hoveredId = nextHovered;
    selectedId = nextSelected;
  };

  const getHighlightLevel = (id: ConductionStructureId): number => {
    if (selectedId === id) return 0.56;
    if (hoveredId === id) return 0.3;
    return 0;
  };

  const applyProfile = (profile: Condition3DProfile) => {
    kentPathway.mesh.visible = profile.hasAccessoryPathway;
    pacemakerGroup.visible = profile.hasPacemakerLead;

    // Position anatomical block cross marker calibrated to GLB conduction paths
    blockMarker.visible = profile.blockSite !== 'none';
    if (profile.blockSite === 'av-node') {
      blockMarker.position.copy(HEART_LANDMARKS.avNode).add(new THREE.Vector3(0, -0.02, 0.08));
    } else if (profile.blockSite === 'his-distal') {
      blockMarker.position.copy(HEART_LANDMARKS.hisBifurcation).add(new THREE.Vector3(-0.02, 0.02, 0.06));
    } else if (profile.blockSite === 'av-complete') {
      blockMarker.position.copy(HEART_LANDMARKS.hisStart).add(new THREE.Vector3(0, 0.02, 0.08));
    } else if (profile.blockSite === 'rbb') {
      blockMarker.position.set(-0.04, -0.24, 0.28);
    } else if (profile.blockSite === 'lbb') {
      blockMarker.position.set(0.22, -0.22, 0.24);
    } else if (profile.blockSite === 'laf') {
      blockMarker.position.set(0.38, -0.28, 0.36);
    } else if (profile.blockSite === 'lpf') {
      blockMarker.position.set(0.38, -0.46, 0.2);
    }

    // Ectopic / escape focus location
    ectopicMarker.group.visible =
      profile.ectopicSite !== 'none' && profile.ectopicSite !== 'rv-apex-pacemaker';
    if (profile.ectopicSite === 'av-junction') {
      ectopicMarker.group.position.copy(HEART_LANDMARKS.avNode);
      ectopicMarker.coreMat.color.setHex(0xf59e0b);
      ectopicMarker.haloMat.color.setHex(0xf59e0b);
    } else if (profile.ectopicSite === 'left-atrium') {
      ectopicMarker.group.position.set(0.46, 0.32, -0.24);
      ectopicMarker.coreMat.color.setHex(0x38bdf8);
      ectopicMarker.haloMat.color.setHex(0x38bdf8);
    } else if (profile.ectopicSite === 'rv-freewall') {
      ectopicMarker.group.position.copy(HEART_LANDMARKS.rvFreeWall);
      ectopicMarker.coreMat.color.setHex(0xf97316);
      ectopicMarker.haloMat.color.setHex(0xf97316);
    } else if (profile.ectopicSite === 'lv-apex') {
      ectopicMarker.group.position.set(0.48, -0.68, 0.36);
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
    const saHl = getHighlightLevel('sa-node');
    const saAct = profile.saActive ? prop.saActivity : 0;
    saNode.coreMat.color.setHex(
      saHl > 0.4 ? 0x93c5fd : profile.saActive ? (saAct > 0.1 ? 0x60a5fa : 0x3b82f6) : 0x475569,
    );
    saNode.coreMat.opacity = Math.min(1, (profile.saActive ? 0.55 + saAct * 0.45 : 0.35) + saHl * 0.4);
    saNode.haloMat.opacity = Math.min(1, (profile.saActive ? 0.1 + saAct * 0.65 : 0) + saHl * 0.65);
    const saScale = 1 + saAct * 0.65 + saHl * 0.85;
    saNode.halo.scale.set(saScale, saScale, saScale);

    // 2. AV Node
    const avHl = getHighlightLevel('av-node');
    const avAct = prop.avActivity;
    avNode.coreMat.color.setHex(avHl > 0.4 ? 0xfde68a : avAct > 0.15 ? 0xfbbf24 : 0xd97706);
    avNode.coreMat.opacity = Math.min(1, 0.55 + avAct * 0.45 + avHl * 0.4);
    avNode.haloMat.opacity = Math.min(1, 0.1 + avAct * 0.72 + avHl * 0.65);
    const avScale = 1 + avAct * 0.75 + (profile.blockSite === 'av-node' ? 0.2 : 0) + avHl * 0.85;
    avNode.halo.scale.set(avScale, avScale, avScale);

    // 3. Atrial Tracts
    const atrialHl = getHighlightLevel('atrial-tracts');
    const atrialDim = !profile.saActive;
    const iProg = profile.saActive ? prop.internodalProgress : 0;
    const iInt = profile.saActive ? prop.internodalIntensity : 0;
    const bProg = profile.saActive ? prop.bachmannProgress : 0;
    const bInt = profile.saActive ? prop.bachmannIntensity : 0;

    updateFiber(internodalAnt, iProg, iInt, atrialBlue, inactiveColor, sparkWhiteBlue, atrialDim, atrialHl);
    updateFiber(internodalMid, iProg, iInt, atrialBlue, inactiveColor, sparkWhiteBlue, atrialDim, atrialHl);
    updateFiber(internodalPost, iProg, iInt, atrialBlue, inactiveColor, sparkWhiteBlue, atrialDim, atrialHl);
    updateFiber(bachmann, bProg, bInt, atrialBlue, inactiveColor, sparkWhiteBlue, atrialDim, atrialHl);

    // 4. Bundle of His
    const hisHl = getHighlightLevel('his-bundle');
    const hisDisabled =
      profile.reentryMode === 'vt' ||
      profile.reentryMode === 'vf' ||
      profile.ectopicSite === 'rv-freewall' ||
      profile.hasPacemakerLead;
    const isJunctionalEscape =
      profile.blockSite === 'av-complete' && profile.ectopicSite === 'av-junction';
    const hisProg = hisDisabled ? 0 : prop.hisProgress;
    const hisInt = hisDisabled ? 0 : prop.hisIntensity;
    updateFiber(hisBundle, hisProg, hisInt, avAmber, inactiveColor, sparkGold, hisDisabled, hisHl);

    // 5. Bundle Branches & Purkinje (intact during junctional escape in Complete AV Block -> narrow QRS)
    const rbbHl = getHighlightLevel('rbb');
    const lbbHl = getHighlightLevel('lbb');
    const lpfHl = getHighlightLevel('lpf');
    const lafHl = getHighlightLevel('laf');
    const purkinjeHl = getHighlightLevel('purkinje');
    const bypassHisPurkinje =
      hisDisabled || (profile.blockSite === 'av-complete' && !isJunctionalEscape);
    const rbbProg = bypassHisPurkinje ? 0 : prop.rbbProgress;
    const rbbInt = bypassHisPurkinje ? 0 : prop.rbbIntensity;
    const lbbRawProg = bypassHisPurkinje ? 0 : prop.lbbTrunkProgress;
    const lbbInt = bypassHisPurkinje ? 0 : prop.lbbTrunkIntensity;
    const lbbMainProg = prop.lbbBlocked
      ? Math.min(0.65, lbbRawProg * 2.2)
      : Math.min(1, lbbRawProg * 2.5);
    const lpfProg = prop.lbbBlocked ? 0 : Math.max(0, (lbbRawProg - 0.35) / 0.65);
    const lpfInt = prop.lbbBlocked ? 0 : lbbInt;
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
      rbbHl,
    );
    updateFiber(
      lbbTrunk,
      lbbMainProg,
      lbbInt,
      prop.lbbBlocked ? avAmber : ventRed,
      prop.lbbBlocked ? blockedInactiveColor : inactiveColor,
      sparkGold,
      bypassHisPurkinje,
      lbbHl,
    );
    updateFiber(
      lpf,
      lpfProg,
      lpfInt,
      prop.lpfBlocked ? avAmber : ventRed,
      prop.lbbBlocked || prop.lpfBlocked ? blockedInactiveColor : inactiveColor,
      sparkGold,
      bypassHisPurkinje,
      lpfHl,
    );
    updateFiber(
      laf,
      lafProg,
      lafInt,
      prop.lafBlocked ? avAmber : fascicleOrange,
      prop.lbbBlocked || prop.lafBlocked ? blockedInactiveColor : inactiveColor,
      sparkGold,
      bypassHisPurkinje,
      lafHl,
    );

    const pRvProg = bypassHisPurkinje ? 0 : prop.purkinjeRvProgress;
    const pRvInt = bypassHisPurkinje ? 0 : prop.purkinjeRvIntensity;
    const pLvInfProg = bypassHisPurkinje ? 0 : prop.purkinjeLvInfProgress;
    const pLvInfInt = bypassHisPurkinje ? 0 : prop.purkinjeLvInfIntensity;
    const pLvAntProg = bypassHisPurkinje ? 0 : prop.purkinjeLvAntProgress;
    const pLvAntInt = bypassHisPurkinje ? 0 : prop.purkinjeLvAntIntensity;

    for (const f of purkinjeRv) {
      updateFiber(f, pRvProg, pRvInt, ventRed, inactiveColor, sparkGold, bypassHisPurkinje, purkinjeHl);
    }
    for (const f of purkinjeLvInf) {
      updateFiber(f, pLvInfProg, pLvInfInt, ventRed, inactiveColor, sparkGold, bypassHisPurkinje, purkinjeHl);
    }
    for (const f of purkinjeLvAnt) {
      updateFiber(f, pLvAntProg, pLvAntInt, fascicleOrange, inactiveColor, sparkGold, bypassHisPurkinje, purkinjeHl);
    }

    // 6. WPW Bundle of Kent (fires early during late P / PR -> delta wave!)
    if (profile.hasAccessoryPathway) {
      const kentProg = Math.min(1, Math.max(0, (prop.bachmannProgress - 0.35) / 0.65));
      const kentInt = Math.max(prop.bachmannIntensity, prop.lvWave.intensity * 0.9);
      updateFiber(
        kentPathway,
        kentProg,
        kentInt,
        kentPurple,
        inactiveColor,
        sparkGold,
        false,
        getHighlightLevel('kent-pathway'),
      );
    }

    // 7. Ectopic / Escape focus pulse
    const ectopicHl = getHighlightLevel('ectopic-focus');
    if (ectopicMarker.group.visible) {
      const pulse =
        profile.ectopicSite === 'left-atrium'
          ? Math.max(prop.laWave.intensity, prop.raWave.intensity)
          : profile.ectopicSite === 'av-junction'
            ? prop.avActivity
            : Math.max(prop.rvWave.intensity, prop.lvWave.intensity);
      const s = 0.95 + pulse * 0.95 + ectopicHl * 0.85;
      ectopicMarker.halo.scale.set(s, s, s);
      ectopicMarker.haloMat.opacity = Math.min(1, 0.16 + pulse * 0.7 + ectopicHl * 0.6);
    }

    // 8. Pacemaker RV Apex pacing spark right at QRS onset
    if (profile.hasPacemakerLead) {
      const paceHl = getHighlightLevel('pacemaker-lead');
      const spikePulse = Math.max(prop.rvWave.intensity, prop.lvWave.intensity * 0.6);
      const s = 1.0 + spikePulse * 1.45 + paceHl * 0.9;
      paceTip.halo.scale.set(s, s, s);
      paceTip.haloMat.opacity = Math.min(1, 0.25 + spikePulse * 0.75 + paceHl * 0.5);
      (leadMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.42 + paceHl * 1.3;
    }

    // 9. Animated Re-entry Circuits
    const animateLoop = (loop: { curve: THREE.CatmullRomCurve3; sparks: THREE.Mesh[] }, speed: number) => {
      const sparkScale = 1 + ectopicHl * 0.65;
      for (let i = 0; i < loop.sparks.length; i++) {
        const u = ((cycleProgress * speed + i * 0.5) % 1 + 1) % 1;
        loop.curve.getPointAt(u, loop.sparks[i].position);
        loop.sparks[i].scale.setScalar(sparkScale);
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
        (m.material as THREE.MeshBasicMaterial).opacity = Math.min(1, flicker + ectopicHl * 0.4);
        const sc = 0.7 + flicker * 0.8 + ectopicHl * 0.5;
        m.scale.set(sc, sc, sc);
      }
    }

    // 10. Subtle pulse on Block Cross Marker when impulse hits it
    if (blockMarker.visible) {
      const blockHl = getHighlightLevel('block-site');
      const s = 1 + 0.14 * Math.sin(timeSec * 5.2) + blockHl * 0.45;
      blockMarker.scale.set(s, s, s);
    }
  };

  const dispose = () => {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geometries.add(obj.geometry);
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => materials.add(m));
        } else {
          materials.add(obj.material);
        }
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    root,
    applyProfile,
    getPickables,
    setInteractionState,
    update,
    dispose,
  };
}
