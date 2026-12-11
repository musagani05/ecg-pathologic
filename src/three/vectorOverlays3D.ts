import * as THREE from 'three';
import type { EcgCondition, LeadId } from '../data/ecgConditions';
import type { Dipole3DSample, LeadProjectionResult } from './leadVectors3D';
import {
  FRONTAL_LEAD_IDS,
  LEAD_AXES_3D,
  PHASE_COLORS,
  PRECORDIAL_LEAD_IDS,
  sampleVcgLoop,
} from './leadVectors3D';

export interface VectorLayerVisibility {
  showElectricalVector: boolean;
  showLeadProjection: boolean;
  showFrontalLeads: boolean;
  showPrecordialLeads: boolean;
}

export interface VectorOverlays3DRig {
  root: THREE.Group;
  setCondition: (condition: EcgCondition) => void;
  setVisibility: (vis: VectorLayerVisibility) => void;
  update: (
    dipole: Dipole3DSample,
    projection: LeadProjectionResult,
    selectedLead: LeadId,
  ) => void;
  dispose: () => void;
}

function createTextSprite(
  text: string,
  color: string,
  bgColor: string,
  borderColor: string,
  scale = 0.34,
): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 76;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Rounded pill badge
    const r = 18;
    const x = 10;
    const y = 10;
    const w = canvas.width - 20;
    const h = canvas.height - 20;

    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();

    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    ctx.font = '700 32px Inter, system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale * 1.9, scale * 0.9, 1);
  sprite.renderOrder = 25;
  return sprite;
}

function buildLeadGroup(
  leadIds: LeadId[],
  axisLength: number,
  colorHex: number,
  badgeColor: string,
  badgeBorder: string,
  includeReferenceRing: 'frontal' | 'precordial',
): THREE.Group {
  const group = new THREE.Group();

  // Reference ring in frontal or horizontal plane
  if (includeReferenceRing === 'frontal') {
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a) * axisLength, Math.sin(a) * axisLength, 0));
    }
    const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
    const ringMat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    group.add(new THREE.Line(ringGeo, ringMat));
  } else {
    const arcPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 64; i++) {
      const a = -0.35 + (i / 64) * (Math.PI * 0.85);
      arcPts.push(
        new THREE.Vector3(
          Math.cos(a) * axisLength,
          -0.12,
          Math.sin(a) * axisLength,
        ),
      );
    }
    const arcGeo = new THREE.BufferGeometry().setFromPoints(arcPts);
    const arcMat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });
    group.add(new THREE.Line(arcGeo, arcMat));
  }

  for (const id of leadIds) {
    const axis = LEAD_AXES_3D[id];
    const dir = axis.direction;

    // Positive half-axis (solid)
    const posGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      dir.clone().multiplyScalar(axisLength),
    ]);
    const posLine = new THREE.Line(
      posGeo,
      new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    posLine.renderOrder = 9;

    // Negative half-axis (subtle dashed)
    const negGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      dir.clone().multiplyScalar(-axisLength * 0.72),
    ]);
    const negLine = new THREE.Line(
      negGeo,
      new THREE.LineDashedMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.18,
        dashSize: 0.1,
        gapSize: 0.08,
        depthWrite: false,
      }),
    );
    negLine.computeLineDistances();
    negLine.renderOrder = 8;

    // Positive electrode dot
    const poleMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 12, 10),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.82,
      }),
    );
    poleMesh.position.copy(dir).multiplyScalar(axisLength);
    poleMesh.renderOrder = 15;

    // Crisp billboard label
    const labelSprite = createTextSprite(
      id,
      badgeColor,
      'rgba(15, 23, 42, 0.84)',
      badgeBorder,
      0.26,
    );
    labelSprite.position.copy(dir).multiplyScalar(axisLength + 0.26);

    group.add(posLine, negLine, poleMesh, labelSprite);
  }

  group.visible = false;
  return group;
}

function createVcgLine(points: THREE.Vector3[], colorHex: string, opacity: number): THREE.Line | null {
  if (points.length < 2) return null;
  const geo = new THREE.BufferGeometry().setFromPoints(points);
  const mat = new THREE.LineBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const line = new THREE.Line(geo, mat);
  line.renderOrder = 16;
  return line;
}

export function createVectorOverlays3DRig(): VectorOverlays3DRig {
  const root = new THREE.Group();
  const upAxis = new THREE.Vector3(0, 1, 0);

  // ----------------------------------------------------------------
  // 1. INSTANTANEOUS 3D CARDIAC DIPOLE VECTOR ARROW (Default ON)
  // ----------------------------------------------------------------
  const dipoleGroup = new THREE.Group();

  const originDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.052, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    }),
  );
  originDot.renderOrder = 22;
  dipoleGroup.add(originDot);

  const arrowPivot = new THREE.Group();
  const shaftGeo = new THREE.CylinderGeometry(0.026, 0.032, 1, 16, 1);
  shaftGeo.translate(0, 0.5, 0); // Base at origin, extends along +Y
  const shaftMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 0.72,
    roughness: 0.25,
    metalness: 0.15,
    depthTest: false,
  });
  const shaftMesh = new THREE.Mesh(shaftGeo, shaftMat);
  shaftMesh.renderOrder = 21;

  const headGeo = new THREE.ConeGeometry(0.085, 0.22, 18);
  headGeo.translate(0, 0.11, 0);
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 0.85,
    roughness: 0.2,
    metalness: 0.15,
    depthTest: false,
  });
  const headMesh = new THREE.Mesh(headGeo, headMat);
  headMesh.renderOrder = 22;

  const tipHaloMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const tipHalo = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), tipHaloMat);
  tipHalo.renderOrder = 20;

  arrowPivot.add(shaftMesh, headMesh, tipHalo);
  dipoleGroup.add(arrowPivot);
  dipoleGroup.visible = false;
  root.add(dipoleGroup);

  // ----------------------------------------------------------------
  // 2. 3D VCG LOOP (P-loop, QRS-loop, ST-shift, T-loop + comet bead)
  // ----------------------------------------------------------------
  const vcgGroup = new THREE.Group();
  const vcgLinesContainer = new THREE.Group();
  vcgGroup.add(vcgLinesContainer);

  const cometMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.96,
    depthTest: false,
  });
  const cometBead = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 12), cometMat);
  cometBead.renderOrder = 24;
  vcgGroup.add(cometBead);

  vcgGroup.visible = false;
  root.add(vcgGroup);

  // ----------------------------------------------------------------
  // 3. FRONTAL & PRECORDIAL LEAD GROUPS (Toggleable)
  // ----------------------------------------------------------------
  const frontalGroup = buildLeadGroup(
    FRONTAL_LEAD_IDS,
    2.12,
    0x60a5fa,
    '#dbeafe',
    '#60a5fa',
    'frontal',
  );
  const precordialGroup = buildLeadGroup(
    PRECORDIAL_LEAD_IDS,
    2.02,
    0x34d399,
    '#d1fae5',
    '#34d399',
    'precordial',
  );
  root.add(frontalGroup, precordialGroup);

  // ----------------------------------------------------------------
  // 4. INTERACTIVE FOCUSED LEAD AXIS & REAL-TIME SCALAR PROJECTION
  // ----------------------------------------------------------------
  const focusLeadGroup = new THREE.Group();
  const focusPosGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(1, 0, 0),
  ]);
  const focusPosLine = new THREE.Line(
    focusPosGeo,
    new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    }),
  );
  focusPosLine.renderOrder = 17;

  const focusNegGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(-1, 0, 0),
  ]);
  const focusNegLine = new THREE.Line(
    focusNegGeo,
    new THREE.LineDashedMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.42,
      dashSize: 0.1,
      gapSize: 0.08,
      depthWrite: false,
    }),
  );
  focusNegLine.renderOrder = 16;

  const focusPoleSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.068, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.95,
    }),
  );
  focusPoleSphere.renderOrder = 19;

  // Dynamic projection bar along focused lead axis (origin -> visualFootpoint)
  const projBarPivot = new THREE.Group();
  const projBarGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 12, 1);
  projBarGeo.translate(0, 0.5, 0);
  const projBarMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.92,
    depthTest: false,
  });
  const projBarMesh = new THREE.Mesh(projBarGeo, projBarMat);
  projBarMesh.renderOrder = 21;
  projBarPivot.add(projBarMesh);

  const projFootDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.054, 14, 12),
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.98,
      depthTest: false,
    }),
  );
  projFootDot.renderOrder = 23;

  // Perpendicular drop-line connecting dipole arrow tip -> footpoint on lead axis
  const dropLineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(),
  ]);
  const dropLine = new THREE.Line(
    dropLineGeo,
    new THREE.LineDashedMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.72,
      dashSize: 0.07,
      gapSize: 0.06,
      depthTest: false,
      depthWrite: false,
    }),
  );
  dropLine.renderOrder = 20;

  let focusLabelSprite: THREE.Sprite | null = null;
  let lastFocusedLead: LeadId | null = null;

  focusLeadGroup.add(
    focusPosLine,
    focusNegLine,
    focusPoleSphere,
    projBarPivot,
    projFootDot,
    dropLine,
  );
  focusLeadGroup.visible = false;
  root.add(focusLeadGroup);

  const rebuildFocusedLeadBadge = (leadId: LeadId) => {
    if (focusLabelSprite) {
      focusLeadGroup.remove(focusLabelSprite);
      focusLabelSprite.material.map?.dispose();
      focusLabelSprite.material.dispose();
    }
    focusLabelSprite = createTextSprite(
      `+ ${leadId}`,
      '#e0f2fe',
      'rgba(14, 116, 144, 0.9)',
      '#38bdf8',
      0.32,
    );
    const dir = LEAD_AXES_3D[leadId].direction;
    focusLabelSprite.position.copy(dir).multiplyScalar(2.38);
    focusLeadGroup.add(focusLabelSprite);

    const posAttr = focusPosGeo.attributes.position as THREE.BufferAttribute;
    posAttr.setXYZ(0, 0, 0, 0);
    posAttr.setXYZ(1, dir.x * 2.12, dir.y * 2.12, dir.z * 2.12);
    posAttr.needsUpdate = true;

    const negAttr = focusNegGeo.attributes.position as THREE.BufferAttribute;
    negAttr.setXYZ(0, 0, 0, 0);
    negAttr.setXYZ(1, -dir.x * 1.85, -dir.y * 1.85, -dir.z * 1.85);
    negAttr.needsUpdate = true;
    focusNegLine.computeLineDistances();

    focusPoleSphere.position.copy(dir).multiplyScalar(2.12);
    lastFocusedLead = leadId;
  };

  const setCondition = (condition: EcgCondition) => {
    // Dispose previous VCG loop lines
    while (vcgLinesContainer.children.length > 0) {
      const child = vcgLinesContainer.children[0];
      vcgLinesContainer.remove(child);
      if (child instanceof THREE.Line) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }

    const loopData = sampleVcgLoop(condition);
    const pLine = createVcgLine(loopData.pPoints, PHASE_COLORS.P, 0.92);
    const qrsLine = createVcgLine(loopData.qrsPoints, PHASE_COLORS.QRS, 0.95);
    const stLine = createVcgLine(loopData.stPoints, PHASE_COLORS.ST, 0.85);
    const tLine = createVcgLine(loopData.tPoints, PHASE_COLORS.T, 0.92);

    if (pLine) vcgLinesContainer.add(pLine);
    if (qrsLine) vcgLinesContainer.add(qrsLine);
    if (stLine) vcgLinesContainer.add(stLine);
    if (tLine) vcgLinesContainer.add(tLine);
  };

  let isElectricalVectorVisible = false;

  const setVisibility = (vis: VectorLayerVisibility) => {
    isElectricalVectorVisible = vis.showElectricalVector;
    dipoleGroup.visible = vis.showElectricalVector;
    vcgGroup.visible = vis.showElectricalVector;
    focusLeadGroup.visible = vis.showLeadProjection;
    frontalGroup.visible = vis.showFrontalLeads;
    precordialGroup.visible = vis.showPrecordialLeads;
    if (!isElectricalVectorVisible) {
      dropLine.visible = false;
    }
  };

  const tempDir = new THREE.Vector3();
  const tempQuat = new THREE.Quaternion();
  const tempColor = new THREE.Color();

  const update = (
    dipole: Dipole3DSample,
    projection: LeadProjectionResult,
    selectedLead: LeadId,
  ) => {
    if (selectedLead !== lastFocusedLead) {
      rebuildFocusedLeadBadge(selectedLead);
    }

    const visLen = dipole.visualVector.length();
    tempColor.set(dipole.phaseColor);

    if (visLen > 0.04) {
      arrowPivot.visible = true;
      tempDir.copy(dipole.visualVector).normalize();
      tempQuat.setFromUnitVectors(upAxis, tempDir);
      arrowPivot.quaternion.copy(tempQuat);

      const headLen = Math.min(0.24, Math.max(0.11, visLen * 0.28));
      const shaftLen = Math.max(0.01, visLen - headLen);

      shaftMesh.scale.set(1, shaftLen, 1);
      headMesh.position.set(0, shaftLen, 0);
      const headScale = headLen / 0.22;
      headMesh.scale.set(headScale, headScale, headScale);
      tipHalo.position.set(0, visLen, 0);

      shaftMat.color.copy(tempColor);
      shaftMat.emissive.copy(tempColor);
      headMat.color.copy(tempColor);
      headMat.emissive.copy(tempColor);
      tipHaloMat.color.copy(tempColor);
    } else {
      arrowPivot.visible = false;
    }

    // Comet dot on VCG loop
    cometBead.position.copy(dipole.visualVector);
    cometMat.color.copy(tempColor);

    // Real-time scalar projection along focused lead axis + 90° drop line
    const foot = projection.visualFootpoint;
    const footLen = foot.length();

    const projColorHex =
      projection.polarity === 'positive'
        ? 0x38bdf8
        : projection.polarity === 'negative'
          ? 0xf43f5e
          : 0x94a3b8;
    projBarMat.color.setHex(projColorHex);
    (projFootDot.material as THREE.MeshBasicMaterial).color.setHex(projColorHex);

    if (footLen > 0.035) {
      projBarPivot.visible = true;
      projFootDot.visible = true;
      tempDir.copy(foot).normalize();
      tempQuat.setFromUnitVectors(upAxis, tempDir);
      projBarPivot.quaternion.copy(tempQuat);
      projBarMesh.scale.set(1, footLen, 1);
      projFootDot.position.copy(foot);
    } else {
      projBarPivot.visible = false;
      projFootDot.visible = false;
    }

    if (isElectricalVectorVisible && visLen > 0.04) {
      dropLine.visible = true;
      const dropPos = dropLineGeo.attributes.position as THREE.BufferAttribute;
      dropPos.setXYZ(
        0,
        dipole.visualVector.x,
        dipole.visualVector.y,
        dipole.visualVector.z,
      );
      dropPos.setXYZ(1, foot.x, foot.y, foot.z);
      dropPos.needsUpdate = true;
      dropLine.computeLineDistances();
    } else {
      dropLine.visible = false;
    }
  };

  const dispose = () => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      } else if (obj instanceof THREE.Sprite) {
        obj.material.map?.dispose();
        obj.material.dispose();
      }
    });
  };

  return {
    root,
    setCondition,
    setVisibility,
    update,
    dispose,
  };
}
