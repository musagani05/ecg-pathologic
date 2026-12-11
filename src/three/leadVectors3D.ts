import * as THREE from 'three';
import type { EcgCondition, LeadId } from '../data/ecgConditions';
import { ALL_LEAD_IDS } from '../data/ecgConditions';
import { getBeatStageWindows, sampleLeadVoltageMv } from '../utils/ecgWaveform';

/**
 * Clinical 3D anatomical coordinate system (Three.js right-handed):
 *   +X = Patient's Left  (Frontal 0°, Lead I)
 *   -X = Patient's Right
 *   +Y = Superior        (Head / Shoulders)
 *   -Y = Inferior        (Feet, Frontal +90°, Lead aVF)
 *   +Z = Anterior        (Chest wall / V1-V2)
 *   -Z = Posterior       (Spine / Back)
 */

export type LeadPlane = 'frontal' | 'precordial';

export interface LeadAxis3D {
  id: LeadId;
  plane: LeadPlane;
  label: string;
  angleLabel: string;
  /** Unit vector pointing from electrical center (0,0,0) toward the positive electrode. */
  direction: THREE.Vector3;
}

function frontalDir(angleDeg: number): THREE.Vector3 {
  const rad = (angleDeg * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(rad), -Math.sin(rad), 0).normalize();
}

function precordialDir(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z).normalize();
}

export const LEAD_AXES_3D: Record<LeadId, LeadAxis3D> = {
  I: {
    id: 'I',
    plane: 'frontal',
    label: 'I',
    angleLabel: '0°',
    direction: frontalDir(0),
  },
  II: {
    id: 'II',
    plane: 'frontal',
    label: 'II',
    angleLabel: '+60°',
    direction: frontalDir(60),
  },
  III: {
    id: 'III',
    plane: 'frontal',
    label: 'III',
    angleLabel: '+120°',
    direction: frontalDir(120),
  },
  aVR: {
    id: 'aVR',
    plane: 'frontal',
    label: 'aVR',
    angleLabel: '−150°',
    direction: frontalDir(-150),
  },
  aVL: {
    id: 'aVL',
    plane: 'frontal',
    label: 'aVL',
    angleLabel: '−30°',
    direction: frontalDir(-30),
  },
  aVF: {
    id: 'aVF',
    plane: 'frontal',
    label: 'aVF',
    angleLabel: '+90°',
    direction: frontalDir(90),
  },
  V1: {
    id: 'V1',
    plane: 'precordial',
    label: 'V1',
    angleLabel: 'Kanan-Anterior',
    direction: precordialDir(-0.36, 0.08, 0.93),
  },
  V2: {
    id: 'V2',
    plane: 'precordial',
    label: 'V2',
    angleLabel: 'Anterior',
    direction: precordialDir(0.08, 0.04, 0.996),
  },
  V3: {
    id: 'V3',
    plane: 'precordial',
    label: 'V3',
    angleLabel: 'Anterior-Kiri',
    direction: precordialDir(0.42, -0.1, 0.9),
  },
  V4: {
    id: 'V4',
    plane: 'precordial',
    label: 'V4',
    angleLabel: 'Apeks',
    direction: precordialDir(0.7, -0.22, 0.68),
  },
  V5: {
    id: 'V5',
    plane: 'precordial',
    label: 'V5',
    angleLabel: 'Anterolateral',
    direction: precordialDir(0.9, -0.2, 0.39),
  },
  V6: {
    id: 'V6',
    plane: 'precordial',
    label: 'V6',
    angleLabel: 'Lateral Kiri',
    direction: precordialDir(0.98, -0.14, -0.12),
  },
};

export const FRONTAL_LEAD_IDS: LeadId[] = ['I', 'II', 'III', 'aVR', 'aVL', 'aVF'];
export const PRECORDIAL_LEAD_IDS: LeadId[] = ['V1', 'V2', 'V3', 'V4', 'V5', 'V6'];

/**
 * Precompute the 3x12 weighted least-squares pseudo-inverse M = (A^T W A)^-1 A^T W
 * (analogous to Inverse Dower / Kors VCG regression) so any 12-lead voltage sample
 * maps cleanly to a lead-independent 3D cardiac dipole vector V(t) in mV.
 */
function buildInverseLeadMatrix(): [number[], number[], number[]] {
  const weights: Record<LeadId, number> = {
    I: 1.0,
    II: 1.0,
    III: 1.0,
    aVR: 0.85,
    aVL: 0.85,
    aVF: 1.0,
    V1: 1.05,
    V2: 1.05,
    V3: 0.95,
    V4: 0.95,
    V5: 0.95,
    V6: 1.0,
  };

  // Compute G = A^T W A (3x3 symmetric positive definite)
  const g = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];

  for (const id of ALL_LEAD_IDS) {
    const d = LEAD_AXES_3D[id].direction;
    const w = weights[id];
    const v = [d.x, d.y, d.z];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        g[r][c] += w * v[r] * v[c];
      }
    }
  }

  // Invert 3x3 matrix G
  const m3 = new THREE.Matrix3().set(
    g[0][0],
    g[0][1],
    g[0][2],
    g[1][0],
    g[1][1],
    g[1][2],
    g[2][0],
    g[2][1],
    g[2][2],
  );
  m3.invert();
  const inv = m3.elements; // column-major

  const gInv = [
    [inv[0], inv[3], inv[6]],
    [inv[1], inv[4], inv[7]],
    [inv[2], inv[5], inv[8]],
  ];

  const rows: [number[], number[], number[]] = [[], [], []];
  for (const id of ALL_LEAD_IDS) {
    const d = LEAD_AXES_3D[id].direction;
    const w = weights[id];
    const u = [d.x * w, d.y * w, d.z * w];
    for (let r = 0; r < 3; r++) {
      rows[r].push(gInv[r][0] * u[0] + gInv[r][1] * u[1] + gInv[r][2] * u[2]);
    }
  }

  return rows;
}

const INVERSE_LEAD_MATRIX = buildInverseLeadMatrix();

export type InstantPhaseKey = 'P' | 'PR' | 'QRS' | 'ST' | 'T' | 'U' | 'TP';

export interface Dipole3DSample {
  /** True 3D cardiac dipole vector in millivolts (mV) in anatomical coordinates. */
  vectorMv: THREE.Vector3;
  /** Visual 3D arrow vector (length-boosted gently so P/ST/T remain legible while keeping exact direction). */
  visualVector: THREE.Vector3;
  /** Scalar magnitude of dipole in mV. */
  magnitudeMv: number;
  /** Visual length multiplier = visualVector.length() / max(eps, magnitudeMv). */
  visualScale: number;
  /** Active electrophysiological sub-phase at this millisecond. */
  phase: InstantPhaseKey;
  /** Hex color harmonized with ECG stages. */
  phaseColor: string;
  /** Compact phase badge label. */
  phaseLabel: string;
  /** Human-readable 3D anatomical vector direction. */
  directionText: string;
  /** Frontal plane electrical axis in degrees (0° = Left, +90° = Inferior). */
  frontalAxisDeg: number | null;
}

export interface LeadProjectionResult {
  leadId: LeadId;
  /** Scalar projection of 3D dipole onto lead axis (mV). */
  projectedMv: number;
  /** Actual ECG trace voltage for this lead at this instant (mV). */
  leadVoltageMv: number;
  /** Footpoint on the lead axis matching visualVector (guarantees exact 90° perpendicular drop-line). */
  visualFootpoint: THREE.Vector3;
  /** Polarity classification for educational display. */
  polarity: 'positive' | 'negative' | 'isoelectric';
  polarityLabel: string;
}

export interface VcgLoopData {
  pPoints: THREE.Vector3[];
  qrsPoints: THREE.Vector3[];
  stPoints: THREE.Vector3[];
  tPoints: THREE.Vector3[];
  fullPoints: THREE.Vector3[];
  cycleMs: number;
}

export const PHASE_COLORS: Record<InstantPhaseKey, string> = {
  P: '#3b82f6',
  PR: '#f59e0b',
  QRS: '#ef4444',
  ST: '#f97316',
  T: '#10b981',
  U: '#14b8a6',
  TP: '#64748b',
};

const PHASE_LABELS: Record<InstantPhaseKey, string> = {
  P: 'Gel. P • Depolarisasi Atrium',
  PR: 'Segmen PR • Perlambatan AV Node',
  QRS: 'QRS • Depolarisasi Ventrikel',
  ST: 'Segmen ST • Plateau / Vektor Jejas',
  T: 'Gel. T • Repolarisasi Ventrikel',
  U: 'Gel. U • Repolarisasi Purkinje',
  TP: 'Diastol Listrik (Istirahat)',
};

/**
 * Maps true dipole magnitude (mV) to scene units (radius ~0..1.75 inside/around heart)
 * using a gentle power curve so small P waves (0.15 mV) and ST injury vectors (0.25 mV)
 * are clearly readable alongside large QRS vectors (1.5-2.5 mV).
 */
export function dipoleMagnitudeToVisualLength(magnitudeMv: number): number {
  if (magnitudeMv < 0.012) return 0;
  const clamped = Math.min(3.5, magnitudeMv);
  return Math.min(1.88, 0.14 + 1.18 * Math.pow(clamped, 0.62));
}

export function describeVectorDirection3D(v: THREE.Vector3, magnitudeMv: number): string {
  if (magnitudeMv < 0.025) {
    return 'Isoelektrik (≈ 0 mV)';
  }
  const dir = v.clone().normalize();
  const parts: string[] = [];

  if (Math.abs(dir.y) >= 0.28) {
    parts.push(dir.y < 0 ? 'Inferior' : 'Superior');
  }
  if (Math.abs(dir.x) >= 0.28) {
    parts.push(dir.x > 0 ? 'Kiri' : 'Kanan');
  }
  if (Math.abs(dir.z) >= 0.28) {
    parts.push(dir.z > 0 ? 'Anterior' : 'Posterior');
  }

  if (parts.length === 0) {
    // Fallback to dominant single axis
    const ax = Math.abs(dir.x);
    const ay = Math.abs(dir.y);
    const az = Math.abs(dir.z);
    if (ay >= ax && ay >= az) return dir.y < 0 ? 'Inferior' : 'Superior';
    if (ax >= ay && ax >= az) return dir.x > 0 ? 'Kiri' : 'Kanan';
    return dir.z > 0 ? 'Anterior' : 'Posterior';
  }

  return parts.join('-');
}

function classifyInstantPhase(
  condition: EcgCondition,
  timeInBeatMs: number,
  dipoleMagMv: number,
): InstantPhaseKey {
  const refParams = condition.leads[condition.defaultLead].params;
  const win = getBeatStageWindows(refParams, condition.heartRateBpm);
  const t = ((timeInBeatMs % win.cycleMs) + win.cycleMs) % win.cycleMs;

  if (t >= win.pStartMs && t <= win.pEndMs) {
    return 'P';
  }
  if (t > win.pEndMs && t < win.qrsStartMs) {
    return 'PR';
  }
  if (t >= win.qrsStartMs && t <= win.jPointMs) {
    return 'QRS';
  }
  if (t > win.jPointMs && t < win.tStartMs) {
    return dipoleMagMv > 0.06 ? 'ST' : 'T';
  }
  if (t >= win.tStartMs && t <= win.tEndMs) {
    return 'T';
  }
  if (t > win.tEndMs && t <= win.uEndMs && win.uEndMs > win.tEndMs + 4) {
    return 'U';
  }
  return 'TP';
}

function rawDipoleMvAtTime(
  condition: EcgCondition,
  timeInBeatMs: number,
  stripTimeMs?: number,
): THREE.Vector3 {
  let vx = 0;
  let vy = 0;
  let vz = 0;

  for (let i = 0; i < ALL_LEAD_IDS.length; i++) {
    const id = ALL_LEAD_IDS[i];
    const mv = sampleLeadVoltageMv(
      condition.leads[id].params,
      timeInBeatMs,
      condition.heartRateBpm,
    );
    vx += INVERSE_LEAD_MATRIX[0][i] * mv;
    vy += INVERSE_LEAD_MATRIX[1][i] * mv;
    vz += INVERSE_LEAD_MATRIX[2][i] * mv;
  }

  // Electrophysiological 3D enhancements for special arrhythmic/paced mechanisms
  // without altering the underlying ECG waveform values.
  const tPhase = (stripTimeMs ?? timeInBeatMs) * 0.01;
  if (condition.id === 'vf') {
    // Chaotic multi-wavelet 3D tumbling dipole
    const wobble = 0.24;
    vx += Math.sin(tPhase * 1.9) * wobble;
    vy += Math.cos(tPhase * 2.3 + 0.8) * wobble;
    vz += Math.sin(tPhase * 2.7 + 1.6) * wobble * 1.1;
  } else if (condition.id === 'atrial-fibrillation') {
    // Subtle fibrillatory f-wave micro-dipole during baseline/atrial phase
    const baseMag = Math.hypot(vx, vy, vz);
    if (baseMag < 0.08) {
      vx += Math.sin(tPhase * 3.1) * 0.055;
      vy += Math.cos(tPhase * 2.7) * 0.045;
      vz += Math.sin(tPhase * 3.7 + 1.1) * 0.055;
    }
  } else if (condition.id === 'atrial-flutter') {
    // Continuous circulating cavotricuspid isthmus macro-reentry atrial dipole
    const refParams = condition.leads[condition.defaultLead].params;
    const win = getBeatStageWindows(refParams, condition.heartRateBpm);
    const t = ((timeInBeatMs % win.cycleMs) + win.cycleMs) % win.cycleMs;
    if (t < win.qrsStartMs || t > win.tEndMs) {
      const ang = (t / 200) * Math.PI * 2;
      vx += Math.cos(ang) * 0.06;
      vy += Math.sin(ang) * 0.09;
      vz += Math.sin(ang + 0.9) * 0.05;
    }
  }

  return new THREE.Vector3(vx, vy, vz);
}

export function computeDipole3DAtTime(
  condition: EcgCondition,
  timeInBeatMs: number,
  stripTimeMs?: number,
): Dipole3DSample {
  const vectorMv = rawDipoleMvAtTime(condition, timeInBeatMs, stripTimeMs);
  const magnitudeMv = vectorMv.length();
  const phase = classifyInstantPhase(condition, timeInBeatMs, magnitudeMv);

  const visualLen = dipoleMagnitudeToVisualLength(magnitudeMv);
  const visualScale = magnitudeMv > 0.0001 ? visualLen / magnitudeMv : 0;
  const visualVector = vectorMv.clone().multiplyScalar(visualScale);

  const frontalMag = Math.hypot(vectorMv.x, vectorMv.y);
  let frontalAxisDeg: number | null = null;
  if (frontalMag >= 0.03) {
    // Standard clinical convention: 0° = +X (Left), +90° = -Y (Inferior)
    frontalAxisDeg = Math.round((Math.atan2(-vectorMv.y, vectorMv.x) * 180) / Math.PI);
  }

  let phaseColor = PHASE_COLORS[phase];
  if (phase === 'ST') {
    phaseColor = '#f97316';
  }

  let phaseLabel = PHASE_LABELS[phase];
  if (condition.id === 'atrial-fibrillation' && phase === 'P') {
    phaseLabel = 'Gel. f • Fibrilasi Atrium (Tanpa P)';
  } else if (condition.id === 'atrial-flutter' && phase === 'P') {
    phaseLabel = 'Gel. F • Sirkuit Flutter Atrium';
  } else if (condition.id === 'vf' && phase === 'QRS') {
    phaseLabel = 'VF • Aktivitas Ventrikel Kacau';
  } else if (condition.id === 'wpw' && phase === 'PR') {
    phaseLabel = 'Gel. Delta • Pre-eksitasi Jalur Kent';
  } else if (condition.id === 'stemi' && phase === 'ST') {
    phaseLabel = 'Elevasi ST • Vektor Jejas Transmural';
  } else if (condition.id === 'nstemi' && phase === 'ST') {
    phaseLabel = 'Depresi ST • Iskemia Subendokardial';
  } else if (condition.id === 'brugada-syndrome' && phase === 'ST') {
    phaseLabel = 'Coved ST • Gradien Epikardial RVOT';
  } else if (condition.id === 'pacemaker' && phase === 'QRS') {
    phaseLabel = 'Pacing RV Apex • Depolarisasi Pacemaker';
  }

  return {
    vectorMv,
    visualVector,
    magnitudeMv,
    visualScale,
    phase,
    phaseColor,
    phaseLabel,
    directionText: describeVectorDirection3D(vectorMv, magnitudeMv),
    frontalAxisDeg,
  };
}

export function computeLeadProjection(
  condition: EcgCondition,
  dipole: Dipole3DSample,
  leadId: LeadId,
  timeInBeatMs: number,
): LeadProjectionResult {
  const axisDir = LEAD_AXES_3D[leadId].direction;
  const projectedMv = dipole.vectorMv.dot(axisDir);
  const leadVoltageMv = sampleLeadVoltageMv(
    condition.leads[leadId].params,
    timeInBeatMs,
    condition.heartRateBpm,
  );

  // Use exact geometric projection of visualVector onto axisDir so the drop-line
  // from dipole arrow tip to lead axis always meets at a true 90° right angle.
  const visualScalar = dipole.visualVector.dot(axisDir);
  const visualFootpoint = axisDir.clone().multiplyScalar(visualScalar);

  let polarity: LeadProjectionResult['polarity'] = 'isoelectric';
  let polarityLabel = 'Isoelektrik (≈ 0)';
  if (leadVoltageMv > 0.03 || (Math.abs(leadVoltageMv) <= 0.03 && projectedMv > 0.04)) {
    polarity = 'positive';
    polarityLabel = 'Positif (+ Mendekati)';
  } else if (
    leadVoltageMv < -0.03 ||
    (Math.abs(leadVoltageMv) <= 0.03 && projectedMv < -0.04)
  ) {
    polarity = 'negative';
    polarityLabel = 'Negatif (− Menjauhi)';
  }

  return {
    leadId,
    projectedMv,
    leadVoltageMv,
    visualFootpoint,
    polarity,
    polarityLabel,
  };
}

/**
 * Samples the complete 3D Vectorcardiogram (VCG) loops (P-loop, QRS-loop, ST-shift, T-loop)
 * in visual 3D space so the comet marker on the loop always coincides with the 3D dipole arrow tip.
 */
export function sampleVcgLoop(condition: EcgCondition): VcgLoopData {
  const refParams = condition.leads[condition.defaultLead].params;
  const win = getBeatStageWindows(refParams, condition.heartRateBpm);

  const pPoints: THREE.Vector3[] = [];
  const qrsPoints: THREE.Vector3[] = [];
  const stPoints: THREE.Vector3[] = [];
  const tPoints: THREE.Vector3[] = [];
  const fullPoints: THREE.Vector3[] = [];

  const stepMs = 3;
  for (let t = 0; t <= win.cycleMs; t += stepMs) {
    const sample = computeDipole3DAtTime(condition, t, t);
    const pt = sample.visualVector.clone();
    fullPoints.push(pt);

    if (t >= win.pStartMs - 4 && t <= win.pEndMs + 4) {
      pPoints.push(pt);
    }
    if (t >= win.qrsStartMs - 3 && t <= win.jPointMs + 3) {
      qrsPoints.push(pt);
    }
    if (t >= win.jPointMs - 2 && t <= win.tStartMs + 4) {
      stPoints.push(pt);
    }
    if (t >= win.tStartMs - 4 && t <= win.uEndMs + 4) {
      tPoints.push(pt);
    }
  }

  return {
    pPoints,
    qrsPoints,
    stPoints,
    tPoints,
    fullPoints,
    cycleMs: win.cycleMs,
  };
}
