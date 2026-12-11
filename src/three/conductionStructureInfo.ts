import type { EcgCondition } from '../data/ecgConditions';
import type { Condition3DProfile } from './conditionProfiles3D';

export type ConductionStructureId =
  | 'sa-node'
  | 'atrial-tracts'
  | 'av-node'
  | 'his-bundle'
  | 'rbb'
  | 'lbb'
  | 'laf'
  | 'lpf'
  | 'purkinje'
  | 'kent-pathway'
  | 'block-site'
  | 'ectopic-focus'
  | 'pacemaker-lead';

export type StructureStatusTone = 'normal' | 'warning' | 'alert' | 'info';

export interface ConductionStructureResolvedInfo {
  id: ConductionStructureId;
  name: string;
  ecgWaveBadge: string;
  waveAccentColor: string;
  normalFunction: string;
  conditionStatus: string;
  statusTone: StructureStatusTone;
}

interface BaseStructureMeta {
  name: string;
  ecgWaveBadge: string;
  waveAccentColor: string;
  normalFunction: string;
}

const BASE_STRUCTURE_META: Record<ConductionStructureId, BaseStructureMeta> = {
  'sa-node': {
    name: 'Sinoatrial Node (SA Node)',
    ecgWaveBadge: 'Awal Gel. P',
    waveAccentColor: '#3b82f6',
    normalFunction:
      'Pacemaker alami utama jantung yang mencetuskan impuls listrik pertama di Right Atrium (RA).',
  },
  'atrial-tracts': {
    name: "Internodal Tracts & Bachmann's Bundle",
    ecgWaveBadge: 'Gel. P',
    waveAccentColor: '#3b82f6',
    normalFunction:
      'Menghantarkan impuls dari Sinoatrial Node (SA Node) menyebar ke kedua atrium hingga mencapai Atrioventricular Node (AV Node).',
  },
  'av-node': {
    name: 'Atrioventricular Node (AV Node)',
    ecgWaveBadge: 'Segmen PR',
    waveAccentColor: '#f59e0b',
    normalFunction:
      'Menunda impuls sejenak agar atrium selesai memompa darah sebelum ventrikel berkontraksi.',
  },
  'his-bundle': {
    name: 'Bundle of His',
    ecgWaveBadge: 'Akhir PR → QRS',
    waveAccentColor: '#f59e0b',
    normalFunction:
      'Jalur tunggal yang meneruskan impuls dari Atrioventricular Node (AV Node) menembus septum menuju Bundle Branches ventrikel.',
  },
  rbb: {
    name: 'Right Bundle Branch (RBB)',
    ecgWaveBadge: 'Kompleks QRS',
    waveAccentColor: '#ef4444',
    normalFunction:
      'Menghantarkan impuls cepat menyusuri sisi kanan septum untuk mengaktifkan Right Ventricle (RV).',
  },
  lbb: {
    name: 'Left Bundle Branch (LBB)',
    ecgWaveBadge: 'Kompleks QRS',
    waveAccentColor: '#ef4444',
    normalFunction:
      'Batang utama sisi kiri dari Bundle of His yang bercabang menjadi Left Anterior Fascicle (LAF) dan Left Posterior Fascicle (LPF).',
  },
  laf: {
    name: 'Left Anterior Fascicle (LAF)',
    ecgWaveBadge: 'Kompleks QRS',
    waveAccentColor: '#f97316',
    normalFunction:
      'Menyalurkan impuls ke dinding anterior-superior Left Ventricle (LV) untuk menjaga aksis QRS normal.',
  },
  lpf: {
    name: 'Left Posterior Fascicle (LPF)',
    ecgWaveBadge: 'Kompleks QRS',
    waveAccentColor: '#ef4444',
    normalFunction:
      'Menyalurkan impuls ke dinding inferior-posterior Left Ventricle (LV) secara cepat dan sinkron.',
  },
  purkinje: {
    name: 'Purkinje Fibers',
    ecgWaveBadge: 'QRS & Gel. T',
    waveAccentColor: '#ef4444',
    normalFunction:
      'Jaringan subendokardial berkecepatan tinggi yang memicu depolarisasi serentak seluruh miokard ventrikel.',
  },
  'kent-pathway': {
    name: 'Accessory Pathway (Bundle of Kent)',
    ecgWaveBadge: 'Gel. Delta • PR Pendek',
    waveAccentColor: '#c084fc',
    normalFunction:
      'Jalur otot abnormal yang memintas Atrioventricular Node (AV Node) langsung dari atrium ke ventrikel.',
  },
  'block-site': {
    name: 'Conduction Block Site',
    ecgWaveBadge: 'PR / QRS Melebar',
    waveAccentColor: '#f43f5e',
    normalFunction:
      'Titik hambatan atau perlambatan hantaran impuls pada jalur konduksi jantung.',
  },
  'ectopic-focus': {
    name: 'Ectopic Focus / Re-entry Circuit',
    ecgWaveBadge: 'Aritmia / Escape',
    waveAccentColor: '#f97316',
    normalFunction:
      'Sumber impuls abnormal di luar Sinoatrial Node (SA Node) atau sirkuit putaran listrik mandiri (re-entry).',
  },
  'pacemaker-lead': {
    name: 'Transvenous Pacemaker Lead (RV Apex)',
    ecgWaveBadge: 'Pacing Spike • QRS Lebar',
    waveAccentColor: '#22d3ee',
    normalFunction:
      'Kabel pacu jantung transvena yang menghantarkan stimulus listrik buatan langsung ke apeks Right Ventricle (RV).',
  },
};

export function isStructureVisibleForProfile(
  id: ConductionStructureId,
  profile: Condition3DProfile,
): boolean {
  if (id === 'kent-pathway') return profile.hasAccessoryPathway;
  if (id === 'pacemaker-lead') return profile.hasPacemakerLead;
  if (id === 'block-site') return profile.blockSite !== 'none';
  if (id === 'ectopic-focus') {
    return (
      (profile.ectopicSite !== 'none' && profile.ectopicSite !== 'rv-apex-pacemaker') ||
      profile.reentryMode === 'avnrt' ||
      profile.reentryMode === 'atrial-flutter' ||
      profile.reentryMode === 'afib' ||
      profile.reentryMode === 'vt'
    );
  }
  return true;
}

function resolveDynamicStatus(
  id: ConductionStructureId,
  condition: EcgCondition,
  profile: Condition3DProfile,
): { text: string; tone: StructureStatusTone; overrideName?: string; overrideBadge?: string } {
  const cid = condition.id;

  switch (id) {
    case 'sa-node': {
      if (cid === 'sinus-arrest') {
        return {
          text: 'Berhenti sementara pada kondisi ini sehingga digantikan oleh irama escape dari AV Junction.',
          tone: 'alert',
        };
      }
      if (profile.reentryMode === 'afib') {
        return {
          text: 'Tertutup oleh aktivitas fibrilasi kacau bi-atrium (tanpa gelombang P sinus).',
          tone: 'warning',
        };
      }
      if (profile.reentryMode === 'atrial-flutter') {
        return {
          text: 'Diambil alih oleh sirkuit makro-reentry di Right Atrium (RA) yang membentuk gelombang F bergerigi.',
          tone: 'warning',
        };
      }
      if (profile.reentryMode === 'avnrt') {
        return {
          text: 'Didahului sirkuit re-entry cepat di Atrioventricular Node (AV Node) sehingga irama dikendalikan oleh AVNRT.',
          tone: 'warning',
        };
      }
      if (profile.ectopicSite === 'left-atrium') {
        return {
          text: 'Didahului cetusan prematur dari fokus ektopik di Left Atrium (LA) pada PAC.',
          tone: 'warning',
        };
      }
      if (profile.reentryMode === 'vt' || profile.reentryMode === 'vf' || profile.ectopicSite === 'rv-freewall') {
        return {
          text: 'Tidak mengendalikan ventrikel karena fokus atau sirkuit re-entry ventrikel mengambil alih.',
          tone: 'warning',
        };
      }
      if (profile.blockSite === 'av-complete') {
        return {
          text: 'Tetap aktif teratur, namun impulsnya terputus total sebelum mencapai ventrikel.',
          tone: 'info',
        };
      }
      if (profile.hasPacemakerLead) {
        return {
          text: 'Bekerja di latar belakang atau digantikan oleh stimulus buatan dari elektroda apeks RV.',
          tone: 'info',
        };
      }
      return { text: 'Berfungsi normal sebagai pencetus irama sinus pada kondisi ini.', tone: 'normal' };
    }

    case 'atrial-tracts': {
      if (cid === 'p-pulmonale') {
        return {
          text: 'Menghantarkan impuls melintasi Right Atrium (RA) yang membesar sehingga gelombang P tampak tinggi dan lancip.',
          tone: 'info',
        };
      }
      if (cid === 'p-mitrale') {
        return {
          text: "Konduksi melintasi Bachmann's Bundle ke Left Atrium (LA) memanjang sehingga gelombang P tampak bifid.",
          tone: 'info',
        };
      }
      if (profile.reentryMode === 'afib') {
        return {
          text: 'Jalur teratur digantikan oleh gelombang mikro kacau di seluruh dinding atrium.',
          tone: 'alert',
        };
      }
      if (profile.reentryMode === 'atrial-flutter') {
        return {
          text: 'Aktivasi atrium berputar cepat di sirkuit cavotricuspid isthmus (~300/menit).',
          tone: 'warning',
        };
      }
      if (cid === 'sinus-arrest') {
        return {
          text: 'Tidak menerima impuls sinus selama fase henti Sinoatrial Node (SA Node).',
          tone: 'warning',
        };
      }
      if (profile.hasAccessoryPathway) {
        return {
          text: 'Sebagian impuls atrium langsung turun melewati Accessory Pathway (Bundle of Kent) pada WPW.',
          tone: 'info',
        };
      }
      if (profile.metabolicMode === 'hyperkalemia') {
        return {
          text: 'Konduksi atrium melambat sehingga gelombang P mendatar atau melebar.',
          tone: 'warning',
        };
      }
      return { text: 'Menghantarkan depolarisasi atrium secara terkoordinasi pada kondisi ini.', tone: 'normal' };
    }

    case 'av-node': {
      if (cid === 'av-block-1') {
        return {
          text: 'Konduksi melambat secara konsisten pada kondisi ini (interval PR > 200 ms).',
          tone: 'warning',
        };
      }
      if (cid === 'mobitz-1') {
        return {
          text: 'Mengalami kelelahan progresif hingga satu impuls gagal diteruskan (fenomena Wenckebach).',
          tone: 'alert',
        };
      }
      if (cid === 'av-block-3') {
        return {
          text: 'Terblokir total sehingga tidak ada impuls atrium yang masuk ke ventrikel (disosiasi AV).',
          tone: 'alert',
        };
      }
      if (cid === 'sinus-arrest') {
        return {
          text: 'Bertindak sebagai pacemaker cadangan (junctional escape) untuk menjaga denyut ventrikel.',
          tone: 'info',
        };
      }
      if (profile.reentryMode === 'avnrt') {
        return {
          text: 'Menjadi pusat sirkuit re-entry mikro cepat (jalur lambat dan cepat AVNRT).',
          tone: 'alert',
        };
      }
      if (profile.reentryMode === 'afib' || profile.reentryMode === 'atrial-flutter') {
        return {
          text: 'Menyaring impuls atrium berkecepatan tinggi agar tidak semuanya masuk ke ventrikel.',
          tone: 'info',
        };
      }
      if (profile.hasAccessoryPathway) {
        return {
          text: 'Sebagian dipintas oleh Bundle of Kent sehingga ventrikel teraktivasi lebih dini.',
          tone: 'warning',
        };
      }
      if (profile.metabolicMode === 'digoxin') {
        return {
          text: 'Efek vagotonik digoksin memperlambat hantaran AV sehingga interval PR cenderung memanjang.',
          tone: 'info',
        };
      }
      return { text: 'Menunda dan menyalurkan impuls ke Bundle of His secara normal pada kondisi ini.', tone: 'normal' };
    }

    case 'his-bundle': {
      if (cid === 'mobitz-2') {
        return {
          text: 'Mengalami blok infranodal intermiten mendadak tanpa pemanjangan interval PR sebelumnya.',
          tone: 'alert',
        };
      }
      if (cid === 'av-block-3') {
        return {
          text: 'Terputus dari atrium akibat blok AV total, namun tetap menghantarkan irama escape junctional ke ventrikel.',
          tone: 'info',
        };
      }
      if (
        profile.reentryMode === 'vt' ||
        profile.reentryMode === 'vf' ||
        profile.ectopicSite === 'rv-freewall' ||
        profile.hasPacemakerLead
      ) {
        return {
          text: 'Dilewati karena depolarisasi ventrikel dimulai langsung dari miokardium.',
          tone: 'warning',
        };
      }
      return { text: 'Menyalurkan impuls dari AV Node ke Bundle Branches secara normal.', tone: 'normal' };
    }

    case 'rbb': {
      if (profile.blockSite === 'rbb') {
        return {
          text: 'Terblokir pada kondisi ini sehingga aktivasi Right Ventricle (RV) melambat lewat jalur trans-septal (QRS lebar).',
          tone: 'alert',
        };
      }
      if (profile.blockSite === 'lbb') {
        return {
          text: 'Tetap utuh dan mengaktifkan RV lebih dulu sebelum impuls menyebar lambat ke Left Ventricle (LV).',
          tone: 'info',
        };
      }
      if (cid === 'rvh') {
        return {
          text: 'Tetap utuh dan mengaktifkan massa dinding Right Ventricle (RV) yang menebal.',
          tone: 'info',
        };
      }
      if (profile.hasPacemakerLead || profile.ectopicSite === 'rv-freewall' || profile.reentryMode === 'vt' || profile.reentryMode === 'vf') {
        return {
          text: 'Tidak menjadi jalur utama karena aktivasi ventrikel merambat lambat antar-miosit.',
          tone: 'warning',
        };
      }
      return { text: 'Menghantarkan impuls cepat ke Right Ventricle (RV) secara normal pada kondisi ini.', tone: 'normal' };
    }

    case 'lbb': {
      if (profile.blockSite === 'lbb') {
        return {
          text: 'Terblokir total pada batang utama sehingga Left Ventricle (LV) diaktifkan lambat dari kanan ke kiri.',
          tone: 'alert',
        };
      }
      if (profile.blockSite === 'laf') {
        return {
          text: 'Batang utama LBB tetap utuh, namun cabang Left Anterior Fascicle (LAF) di hilirnya terblokir.',
          tone: 'info',
        };
      }
      if (profile.blockSite === 'lpf') {
        return {
          text: 'Batang utama LBB tetap utuh, namun cabang Left Posterior Fascicle (LPF) di hilirnya terblokir.',
          tone: 'info',
        };
      }
      if (cid === 'lvh') {
        return {
          text: 'Tetap utuh dan mengaktifkan massa dinding Left Ventricle (LV) yang menebal (voltase QRS tinggi).',
          tone: 'info',
        };
      }
      if (profile.hasPacemakerLead || profile.ectopicSite === 'rv-freewall' || profile.reentryMode === 'vt' || profile.reentryMode === 'vf') {
        return {
          text: 'Tidak menjadi jalur utama karena depolarisasi menyebar lambat antar-miosit.',
          tone: 'warning',
        };
      }
      return { text: 'Menghantarkan impuls dari Bundle of His menuju LAF dan LPF secara normal.', tone: 'normal' };
    }

    case 'laf': {
      if (profile.blockSite === 'laf') {
        return {
          text: 'Terblokir pada kondisi ini sehingga memicu deviasi aksis kiri-superior (LAFB / LAD).',
          tone: 'alert',
        };
      }
      if (profile.blockSite === 'lbb') {
        return {
          text: 'Tidak teraktivasi secara langsung karena blok berada di batang utama Left Bundle Branch (LBB).',
          tone: 'alert',
        };
      }
      if (profile.blockSite === 'lpf') {
        return {
          text: 'Tetap utuh dan mengaktifkan dinding anterolateral LV lebih dulu sebelum dinding inferior.',
          tone: 'info',
        };
      }
      if (profile.hasPacemakerLead || profile.ectopicSite === 'rv-freewall' || profile.reentryMode === 'vt' || profile.reentryMode === 'vf') {
        return {
          text: 'Dilewati karena depolarisasi ventrikel tidak mengikuti jalur His-Purkinje normal.',
          tone: 'warning',
        };
      }
      return { text: 'Menghantarkan impuls cepat ke dinding anterior-superior LV secara normal.', tone: 'normal' };
    }

    case 'lpf': {
      if (profile.blockSite === 'lpf') {
        return {
          text: 'Terblokir pada kondisi ini sehingga gelombang LV memutar ke inferior-kanan (LPFB / RAD).',
          tone: 'alert',
        };
      }
      if (profile.blockSite === 'lbb') {
        return {
          text: 'Tidak teraktivasi secara langsung karena blok berada di batang utama Left Bundle Branch (LBB).',
          tone: 'alert',
        };
      }
      if (profile.blockSite === 'laf') {
        return {
          text: 'Tetap utuh dan mengaktifkan dinding inferior-posterior LV lebih dulu sebelum menyapu ke superior-kiri.',
          tone: 'info',
        };
      }
      if (profile.hasPacemakerLead || profile.ectopicSite === 'rv-freewall' || profile.reentryMode === 'vt' || profile.reentryMode === 'vf') {
        return {
          text: 'Dilewati karena depolarisasi ventrikel tidak mengikuti jalur His-Purkinje normal.',
          tone: 'warning',
        };
      }
      return { text: 'Menghantarkan impuls cepat ke dinding inferior-posterior LV secara normal.', tone: 'normal' };
    }

    case 'purkinje': {
      if (profile.reentryMode === 'vf') {
        return {
          text: 'Tertutup oleh turbulensi multi-wavelet kacau tanpa depolarisasi ventrikel yang terkoordinasi.',
          tone: 'alert',
        };
      }
      if (profile.metabolicMode === 'hyperkalemia') {
        return {
          text: 'Konduksi melambat dan repolarisasi memendek tajam (gelombang T tinggi dan runcing).',
          tone: 'warning',
        };
      }
      if (profile.metabolicMode === 'hypokalemia') {
        return {
          text: 'Repolarisasi Purkinje Fibers melambat sehingga memunculkan gelombang U yang menonjol.',
          tone: 'warning',
        };
      }
      if (profile.metabolicMode === 'long-qt') {
        return {
          text: 'Fase repolarisasi memanjang secara signifikan, meningkatkan risiko Torsades de Pointes.',
          tone: 'warning',
        };
      }
      if (profile.myocardialZone === 'anterior-stemi' || profile.myocardialZone === 'subendocardial-nstemi') {
        return {
          text: 'Aktivitas listrik di zona iskemik/infark LV terganggu sehingga memicu deviasi segmen ST.',
          tone: 'warning',
        };
      }
      if (profile.myocardialZone === 'anterior-scar') {
        return {
          text: 'Area jaringan parut anterior bersifat sunyi listrik dan membentuk gelombang Q patologis.',
          tone: 'warning',
        };
      }
      if (profile.myocardialZone === 'brugada-rvot') {
        return {
          text: 'Gradien repolarisasi epikardial di Right Ventricular Outflow Tract (RVOT) memicu elevasi ST coved pada V1–V2.',
          tone: 'warning',
        };
      }
      if (profile.myocardialZone === 'pericardial-effusion') {
        return {
          text: 'Konduksi internal berlangsung normal, namun voltase yang terekam teredam oleh cairan perikardial.',
          tone: 'info',
        };
      }
      if (profile.myocardialZone === 'epicardial-pericarditis') {
        return {
          text: 'Inflamasi epikardial difus menimbulkan arus jejas berupa elevasi ST di banyak lead.',
          tone: 'warning',
        };
      }
      if (profile.blockSite === 'rbb' || profile.blockSite === 'lbb' || profile.hasPacemakerLead || profile.reentryMode === 'vt') {
        return {
          text: 'Aktivasi miokard berlangsung lebih lambat dan asinkron (QRS melebar ≥ 120 ms).',
          tone: 'warning',
        };
      }
      return { text: 'Menyebarkan impuls cepat dan serentak ke seluruh miokard ventrikel.', tone: 'normal' };
    }

    case 'kent-pathway':
      return {
        text: 'Aktif pada WPW, memicu pre-eksitasi ventrikel dini (PR pendek dan gelombang Delta).',
        tone: 'alert',
      };

    case 'block-site': {
      const map: Record<Condition3DProfile['blockSite'], { name: string; badge: string; text: string }> = {
        none: { name: 'Conduction Block Site', badge: 'Blok', text: 'Tidak ada blok aktif.' },
        'av-node': {
          name: 'AV Node Block',
          badge: 'PR Memanjang',
          text:
            cid === 'mobitz-1'
              ? 'Kelelahan progresif pada Atrioventricular Node (AV Node) hingga satu denyut terhenti (Mobitz I / Wenckebach).'
              : 'Perlambatan hantaran di Atrioventricular Node (AV Node) menghasilkan interval PR memanjang konsisten.',
        },
        'his-distal': {
          name: 'Distal Bundle of His Block',
          badge: 'Mobitz II',
          text: 'Hambatan infranodal intermiten yang menyebabkan gelombang P mendadak tidak diikuti kompleks QRS.',
        },
        'av-complete': {
          name: 'Complete AV Block (3rd Degree)',
          badge: 'Disosiasi AV',
          text: 'Impuls atrium terputus total sehingga ventrikel berdenyut mandiri lewat irama escape.',
        },
        rbb: {
          name: 'Right Bundle Branch Block (RBBB)',
          badge: 'RBBB • QRS Lebar',
          text: 'Hantaran pada Right Bundle Branch (RBB) terhenti sehingga RV diaktifkan terlambat dari septum.',
        },
        lbb: {
          name: 'Left Bundle Branch Block (LBBB)',
          badge: 'LBBB • QRS Lebar',
          text: 'Hantaran pada Left Bundle Branch (LBB) terhenti sehingga LV diaktifkan lambat dari kanan ke kiri.',
        },
        laf: {
          name: 'Left Anterior Fascicular Block (LAFB)',
          badge: 'LAFB • Aksis Kiri',
          text: 'Impuls memutar dari inferior ke superior-kiri dan memicu deviasi aksis kiri.',
        },
        lpf: {
          name: 'Left Posterior Fascicular Block (LPFB)',
          badge: 'LPFB • Aksis Kanan',
          text: 'Impuls memutar dari anterolateral ke inferior-kanan dan memicu deviasi aksis kanan.',
        },
      };
      const entry = map[profile.blockSite];
      return {
        text: entry.text,
        tone: 'alert',
        overrideName: entry.name,
        overrideBadge: entry.badge,
      };
    }

    case 'ectopic-focus': {
      if (profile.reentryMode === 'avnrt') {
        return {
          text: 'Sirkuit re-entry mikro di AV Node berputar cepat dan menghasilkan takikardia QRS sempit.',
          tone: 'alert',
          overrideName: 'AVNRT Re-entry Circuit',
          overrideBadge: 'PSVT • QRS Sempit',
        };
      }
      if (profile.reentryMode === 'atrial-flutter') {
        return {
          text: 'Sirkuit makro-reentry di Right Atrium (RA) menghasilkan gelombang F bergerigi yang teratur.',
          tone: 'alert',
          overrideName: 'RA Macro-Reentry Circuit',
          overrideBadge: 'Gel. F (Flutter)',
        };
      }
      if (profile.reentryMode === 'afib') {
        return {
          text: 'Cetusan cepat multipel di muara pulmonary veins memicu fibrilasi atrium kacau.',
          tone: 'alert',
          overrideName: 'Pulmonary Vein Trigger Focus',
          overrideBadge: 'Gel. f • Irreguler',
        };
      }
      if (profile.reentryMode === 'vt') {
        return {
          text: 'Sirkuit re-entry di Left Ventricle (LV) memicu takikardia cepat dengan kompleks QRS lebar.',
          tone: 'alert',
          overrideName: 'Ventricular Re-entry Circuit (VT)',
          overrideBadge: 'VT • QRS Lebar',
        };
      }
      if (profile.ectopicSite === 'av-junction') {
        return {
          text:
            cid === 'av-block-3'
              ? 'Pacemaker escape AV Junction di bawah blok AV total menjaga denyut ventrikel (QRS sempit 42 bpm).'
              : 'Pacemaker cadangan AV Junction mengambil alih denyut saat Sinoatrial Node (SA Node) berhenti.',
          tone: 'info',
          overrideName: 'AV Junctional Escape Focus',
          overrideBadge: 'Irama Escape',
        };
      }
      if (profile.ectopicSite === 'left-atrium') {
        return {
          text: 'Fokus prematur di Left Atrium (LA) mencetuskan gelombang P lebih dini dengan morfologi berbeda.',
          tone: 'warning',
          overrideName: 'Left Atrial Ectopic Focus (PAC)',
          overrideBadge: 'PAC • Gel. P Prematur',
        };
      }
      if (profile.ectopicSite === 'rv-freewall') {
        return {
          text: 'Cetusan prematur dari dinding RV menyebar lambat antar-sel sehingga menghasilkan QRS lebar prematur.',
          tone: 'alert',
          overrideName: 'Ventricular Ectopic Focus (PVC)',
          overrideBadge: 'PVC • QRS Lebar',
        };
      }
      return {
        text: 'Fokus escape di Left Ventricle (LV) menjaga denyut lambat saat blok AV total.',
        tone: 'alert',
        overrideName: 'Ventricular Escape Focus',
        overrideBadge: 'Escape QRS Lebar',
      };
    }

    case 'pacemaker-lead':
      return {
        text: 'Aktif memacu apeks Right Ventricle (RV), memunculkan pacing spike vertikal diikuti QRS lebar pola LBBB.',
        tone: 'info',
      };
  }
}

export function getConductionStructureInfo(
  id: ConductionStructureId,
  condition: EcgCondition,
  profile: Condition3DProfile,
): ConductionStructureResolvedInfo {
  const base = BASE_STRUCTURE_META[id];
  const dynamic = resolveDynamicStatus(id, condition, profile);

  return {
    id,
    name: dynamic.overrideName ?? base.name,
    ecgWaveBadge: dynamic.overrideBadge ?? base.ecgWaveBadge,
    waveAccentColor: base.waveAccentColor,
    normalFunction: base.normalFunction,
    conditionStatus: dynamic.text,
    statusTone: dynamic.tone,
  };
}
