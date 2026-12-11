import type { EcgCondition } from '../data/ecgConditions';

export type AnatomicalBlockSite =
  | 'none'
  | 'av-node'
  | 'his-distal'
  | 'av-complete'
  | 'rbb'
  | 'lbb'
  | 'laf'
  | 'lpf';

export type EctopicOriginSite =
  | 'none'
  | 'av-junction'
  | 'left-atrium'
  | 'rv-freewall'
  | 'lv-apex'
  | 'rv-apex-pacemaker';

export type ReentryCircuitMode =
  | 'none'
  | 'avnrt'
  | 'atrial-flutter'
  | 'afib'
  | 'vt'
  | 'vf';

export type MyocardialZoneMode =
  | 'none'
  | 'anterior-stemi'
  | 'subendocardial-nstemi'
  | 'anterior-scar'
  | 'epicardial-pericarditis'
  | 'pericardial-effusion'
  | 'brugada-rvot';

export type MetabolicEffectMode =
  | 'none'
  | 'hyperkalemia'
  | 'hypokalemia'
  | 'long-qt'
  | 'digoxin';

export interface Condition3DProfile {
  /** Subtle anatomical chamber proportion adjustments (1.0 = normal). */
  raScale: number;
  laScale: number;
  rvScale: number;
  lvScale: number;

  /** Whether SA node fires normally as the primary pacemaker. */
  saActive: boolean;
  /** Whether the Bundle of Kent accessory pathway bridges atrium -> ventricle (WPW). */
  hasAccessoryPathway: boolean;
  /** Whether a transvenous RV-apex pacemaker lead is rendered and firing. */
  hasPacemakerLead: boolean;

  /** Explicit anatomical block marker site. */
  blockSite: AnatomicalBlockSite;
  /** Ectopic/escape origin spark location. */
  ectopicSite: EctopicOriginSite;
  /** Special arrhythmia/re-entry visual pattern. */
  reentryMode: ReentryCircuitMode;
  /** Distinct myocardial territory / pericardial highlight. */
  myocardialZone: MyocardialZoneMode;
  /** Metabolic / channel / drug repolarization modulation. */
  metabolicMode: MetabolicEffectMode;
}

const DEFAULT_PROFILE: Condition3DProfile = {
  raScale: 1,
  laScale: 1,
  rvScale: 1,
  lvScale: 1,
  saActive: true,
  hasAccessoryPathway: false,
  hasPacemakerLead: false,
  blockSite: 'none',
  ectopicSite: 'none',
  reentryMode: 'none',
  myocardialZone: 'none',
  metabolicMode: 'none',
};

function makeProfile(overrides: Partial<Condition3DProfile>): Condition3DProfile {
  return { ...DEFAULT_PROFILE, ...overrides };
}

/**
 * Explicit 3D electrophysiology profile for EVERY SINGLE ONE of the 35 conditions
 * in `src/data/ecgConditions.ts`.
 */
export const CONDITION_PROFILES_3D: Record<string, Condition3DProfile> = {
  // 1. Fisiologi Normal
  'normal-sinus-rhythm': makeProfile({}),

  // 2. Kelainan Aksis & Pembesaran Ruang Jantung
  'p-pulmonale': makeProfile({
    raScale: 1.24,
  }),
  'p-mitrale': makeProfile({
    laScale: 1.24,
  }),
  lvh: makeProfile({
    lvScale: 1.2,
  }),
  rvh: makeProfile({
    rvScale: 1.24,
  }),
  lad: makeProfile({
    blockSite: 'laf',
  }),
  rad: makeProfile({
    blockSite: 'lpf',
  }),

  // 3. Konduksi Intraventrikel & Pre-eksitasi
  rbbb: makeProfile({
    blockSite: 'rbb',
  }),
  lbbb: makeProfile({
    blockSite: 'lbb',
  }),
  lafb: makeProfile({
    blockSite: 'laf',
  }),
  lpfb: makeProfile({
    blockSite: 'lpf',
  }),
  wpw: makeProfile({
    hasAccessoryPathway: true,
  }),

  // 4. Iskemia, Infark & Perikardial
  nstemi: makeProfile({
    myocardialZone: 'subendocardial-nstemi',
  }),
  stemi: makeProfile({
    myocardialZone: 'anterior-stemi',
  }),
  'chronic-mi': makeProfile({
    myocardialZone: 'anterior-scar',
  }),
  pericarditis: makeProfile({
    myocardialZone: 'epicardial-pericarditis',
  }),
  'pericardial-effusion': makeProfile({
    myocardialZone: 'pericardial-effusion',
  }),

  // 5. Bradiaritmia & Blok AV
  'sinus-arrest': makeProfile({
    saActive: false,
    ectopicSite: 'av-junction',
  }),
  'av-block-1': makeProfile({
    blockSite: 'av-node',
  }),
  'mobitz-1': makeProfile({
    blockSite: 'av-node',
  }),
  'mobitz-2': makeProfile({
    blockSite: 'his-distal',
  }),
  'av-block-3': makeProfile({
    blockSite: 'av-complete',
    ectopicSite: 'av-junction',
  }),

  // 6. Takiaritmia
  pac: makeProfile({
    saActive: false,
    ectopicSite: 'left-atrium',
  }),
  pvc: makeProfile({
    saActive: false,
    ectopicSite: 'rv-freewall',
  }),
  psvt: makeProfile({
    saActive: false,
    reentryMode: 'avnrt',
  }),
  'atrial-flutter': makeProfile({
    saActive: false,
    reentryMode: 'atrial-flutter',
  }),
  'atrial-fibrillation': makeProfile({
    saActive: false,
    reentryMode: 'afib',
  }),
  vt: makeProfile({
    saActive: false,
    ectopicSite: 'lv-apex',
    reentryMode: 'vt',
  }),
  vf: makeProfile({
    saActive: false,
    reentryMode: 'vf',
  }),

  // 7. Metabolik, Obat & Pacemaker
  hyperkalemia: makeProfile({
    metabolicMode: 'hyperkalemia',
  }),
  hypokalemia: makeProfile({
    metabolicMode: 'hypokalemia',
  }),
  'long-qt-syndrome': makeProfile({
    metabolicMode: 'long-qt',
  }),
  'brugada-syndrome': makeProfile({
    myocardialZone: 'brugada-rvot',
  }),
  digoxin: makeProfile({
    metabolicMode: 'digoxin',
  }),
  pacemaker: makeProfile({
    hasPacemakerLead: true,
    ectopicSite: 'rv-apex-pacemaker',
  }),
};

export function getCondition3DProfile(condition: EcgCondition): Condition3DProfile {
  return CONDITION_PROFILES_3D[condition.id] ?? DEFAULT_PROFILE;
}
