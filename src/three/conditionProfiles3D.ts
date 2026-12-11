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

  /** Short clinical 3D focus note displayed in subtle badge when relevant. */
  mechanismTag: string;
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
  mechanismTag: 'Konduksi Sinus Fisiologis',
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
  'normal-sinus-rhythm': makeProfile({
    mechanismTag: 'SA → AV → His–Purkinje Normal',
  }),

  // 2. Kelainan Aksis & Pembesaran Ruang Jantung
  'p-pulmonale': makeProfile({
    raScale: 1.24,
    mechanismTag: 'Pembesaran Atrium Kanan (Vektor P Inferior-Anterior)',
  }),
  'p-mitrale': makeProfile({
    laScale: 1.24,
    mechanismTag: 'Pembesaran Atrium Kiri (Vektor P Terminal Posterior-Kiri)',
  }),
  lvh: makeProfile({
    lvScale: 1.2,
    mechanismTag: 'Hipertrofi LV (Vektor QRS Besar Kiri-Posterior + Strain)',
  }),
  rvh: makeProfile({
    rvScale: 1.24,
    mechanismTag: 'Hipertrofi RV (Pergeseran Vektor QRS Kanan-Anterior)',
  }),
  lad: makeProfile({
    blockSite: 'laf',
    mechanismTag: 'Blok Fasikulus Anterior Kiri → Deviasi Aksis Kiri-Superior',
  }),
  rad: makeProfile({
    blockSite: 'lpf',
    mechanismTag: 'Blok Fasikulus Posterior Kiri → Deviasi Aksis Kanan-Inferior',
  }),

  // 3. Konduksi Intraventrikel & Pre-eksitasi
  rbbb: makeProfile({
    blockSite: 'rbb',
    mechanismTag: 'Blok RBB → Aktivasi RV Lambat Trans-Septal (Kanan-Anterior)',
  }),
  lbbb: makeProfile({
    blockSite: 'lbb',
    mechanismTag: 'Blok LBB → Aktivasi LV Lambat Kanan-ke-Kiri (Kiri-Posterior)',
  }),
  lafb: makeProfile({
    blockSite: 'laf',
    mechanismTag: 'Blok LAF → Gelombang LV Menyapu Inferior → Superior-Kiri',
  }),
  lpfb: makeProfile({
    blockSite: 'lpf',
    mechanismTag: 'Blok LPF → Gelombang LV Menyapu Superior → Inferior-Kanan',
  }),
  wpw: makeProfile({
    hasAccessoryPathway: true,
    mechanismTag: 'Jalur Aksesori Kent → Pre-eksitasi Ventrikel (Gelombang Delta)',
  }),

  // 4. Iskemia, Infark & Perikardial
  nstemi: makeProfile({
    myocardialZone: 'subendocardial-nstemi',
    mechanismTag: 'Iskemia Subendokardial LV → Vektor Jejas ST ke Endokardium',
  }),
  stemi: makeProfile({
    myocardialZone: 'anterior-stemi',
    mechanismTag: 'Infark Transmural Anterior LV → Vektor Jejas ST Anterior-Kiri',
  }),
  'chronic-mi': makeProfile({
    myocardialZone: 'anterior-scar',
    mechanismTag: 'Jaringan Parut Infark Anterior (Jendela Listrik / Q Patologis)',
  }),
  pericarditis: makeProfile({
    myocardialZone: 'epicardial-pericarditis',
    mechanismTag: 'Inflamasi Epikardial Difus → Vektor ST Elevasi Difus',
  }),
  'pericardial-effusion': makeProfile({
    myocardialZone: 'pericardial-effusion',
    mechanismTag: 'Cairan Perikardial Masif → Redaman Voltase Vektor 3D',
  }),

  // 5. Bradiaritmia & Blok AV
  'sinus-arrest': makeProfile({
    saActive: false,
    ectopicSite: 'av-junction',
    mechanismTag: 'SA Node Henti → Pacemaker Escape AV Junction',
  }),
  'av-block-1': makeProfile({
    blockSite: 'av-node',
    mechanismTag: 'Perlambatan Konduksi AV Node (Interval PR Memanjang)',
  }),
  'mobitz-1': makeProfile({
    blockSite: 'av-node',
    mechanismTag: 'Kelelahan Progresif AV Node (Wenckebach / Mobitz I)',
  }),
  'mobitz-2': makeProfile({
    blockSite: 'his-distal',
    mechanismTag: 'Blok Infranodal His–Purkinje Intermiten (Mobitz II)',
  }),
  'av-block-3': makeProfile({
    blockSite: 'av-complete',
    ectopicSite: 'lv-apex',
    mechanismTag: 'Blok AV Total → Disosiasi Atrium & Escape Ventrikel',
  }),

  // 6. Takiaritmia
  pac: makeProfile({
    saActive: false,
    ectopicSite: 'left-atrium',
    mechanismTag: 'Fokus Ektopik Atrium Prematur (Arah Vektor P Berubah)',
  }),
  pvc: makeProfile({
    saActive: false,
    ectopicSite: 'rv-freewall',
    mechanismTag: 'Fokus Ektopik Ventrikel → Rambatan Miokard Lambat & Lebar',
  }),
  psvt: makeProfile({
    saActive: false,
    reentryMode: 'avnrt',
    mechanismTag: 'Sirkuit Re-entry Mikro AV Node (AVNRT)',
  }),
  'atrial-flutter': makeProfile({
    saActive: false,
    reentryMode: 'atrial-flutter',
    mechanismTag: 'Sirkuit Makro-Reentry Istmus Kavotrikuspid RA (2:1)',
  }),
  'atrial-fibrillation': makeProfile({
    saActive: false,
    reentryMode: 'afib',
    mechanismTag: 'Gelombang Mikro Kacau Vena Pulmonalis & Bi-Atrium',
  }),
  vt: makeProfile({
    saActive: false,
    ectopicSite: 'lv-apex',
    reentryMode: 'vt',
    mechanismTag: 'Re-entry Ventrikel Cepat Monomorfik (QRS Lebar)',
  }),
  vf: makeProfile({
    saActive: false,
    reentryMode: 'vf',
    mechanismTag: 'Turbulensi Multi-Wavelet Ventrikel Kacau (Tanpa QRS)',
  }),

  // 7. Metabolik, Obat & Pacemaker
  hyperkalemia: makeProfile({
    metabolicMode: 'hyperkalemia',
    mechanismTag: 'Hiperkalemia → Konduksi Melambat & Repolarisasi T Runcing',
  }),
  hypokalemia: makeProfile({
    metabolicMode: 'hypokalemia',
    mechanismTag: 'Hipokalemia → Repolarisasi Memanjang + Gelombang U',
  }),
  'long-qt-syndrome': makeProfile({
    metabolicMode: 'long-qt',
    mechanismTag: 'Long QT → Fase Plateau & Repolarisasi Ventrikel Memanjang',
  }),
  'brugada-syndrome': makeProfile({
    myocardialZone: 'brugada-rvot',
    mechanismTag: 'Sindrom Brugada → Gradien Epikardial RVOT (V1–V2 Coved ST)',
  }),
  digoxin: makeProfile({
    metabolicMode: 'digoxin',
    mechanismTag: 'Efek Digoksin → Perlambatan AV & ST Scooping',
  }),
  pacemaker: makeProfile({
    hasPacemakerLead: true,
    ectopicSite: 'rv-apex-pacemaker',
    mechanismTag: 'Elektroda Pacemaker di Apeks RV → Pacing Spike & Pola LBBB',
  }),
};

export function getCondition3DProfile(condition: EcgCondition): Condition3DProfile {
  return CONDITION_PROFILES_3D[condition.id] ?? DEFAULT_PROFILE;
}
