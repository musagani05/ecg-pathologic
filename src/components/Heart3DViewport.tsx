import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  EcgCondition,
  LeadId,
  LeadWaveParams,
  StageId,
} from '../data/ecgConditions';
import { getCondition3DProfile } from '../three/conditionProfiles3D';
import type { ConductionStructureId } from '../three/conductionStructureInfo';
import {
  getConductionStructureInfo,
  isStructureVisibleForProfile,
} from '../three/conductionStructureInfo';
import type { CameraPresetId } from '../three/HeartSceneController';
import { HeartSceneController } from '../three/HeartSceneController';
import type { VectorLayerVisibility } from '../three/vectorOverlays3D';

export interface Heart3DViewportProps {
  condition: EcgCondition;
  leadParams: LeadWaveParams;
  selectedLead: LeadId;
  cycleProgress: number;
  stripTimeMs: number;
  activeStage: StageId | null;
}

const CAMERA_PRESET_BUTTONS: Array<{ id: CameraPresetId; label: string; title: string }> = [
  { id: 'anterior', label: 'Anterior', title: 'Pandangan Frontal (Anterior)' },
  { id: 'left-lateral', label: 'Lateral Kiri', title: 'Pandangan Samping Kiri (V6)' },
  { id: 'inferior', label: 'Inferior', title: 'Pandangan Bawah (aVF)' },
  { id: 'horizontal', label: 'Horizontal', title: 'Bidang Prekordial (V1–V6)' },
  { id: 'reset', label: 'Reset', title: 'Reset sudut pandang 3D' },
];

export function Heart3DViewport({
  condition,
  leadParams,
  selectedLead,
  cycleProgress,
  stripTimeMs,
  activeStage,
}: Heart3DViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<HeartSceneController | null>(null);

  // Clean default view: 3D Translucent Heart + Conduction only;
  // all vector & lead overlays start OFF (progressive disclosure).
  const [visibility, setVisibility] = useState<VectorLayerVisibility>({
    showElectricalVector: false,
    showLeadProjection: false,
    showFrontalLeads: false,
    showPrecordialLeads: false,
  });
  const [activePreset, setActivePreset] = useState<CameraPresetId>('reset');
  const [selectedStructureId, setSelectedStructureId] =
    useState<ConductionStructureId | null>(null);

  const stageMeta = activeStage ? condition.stages[activeStage] : null;
  const conditionProfile = useMemo(() => getCondition3DProfile(condition), [condition]);

  const activeStructureId =
    selectedStructureId && isStructureVisibleForProfile(selectedStructureId, conditionProfile)
      ? selectedStructureId
      : null;

  const selectedStructureInfo = useMemo(
    () =>
      activeStructureId
        ? getConductionStructureInfo(activeStructureId, condition, conditionProfile)
        : null,
    [activeStructureId, condition, conditionProfile],
  );

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const controller = new HeartSceneController(mount, (structureId) => {
      setSelectedStructureId(structureId);
    });
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Allow dismissing the structure popover with Escape
  useEffect(() => {
    if (!activeStructureId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedStructureId(null);
        controllerRef.current?.setSelectedStructure(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeStructureId]);

  const handleCloseStructurePopover = () => {
    setSelectedStructureId(null);
    controllerRef.current?.setSelectedStructure(null);
  };

  // Push latest synchronized playback & layer state into Three.js controller without recreating scene
  useEffect(() => {
    controllerRef.current?.setState({
      condition,
      leadParams,
      selectedLead,
      cycleProgress,
      stripTimeMs,
      visibility,
    });
  }, [condition, leadParams, selectedLead, cycleProgress, stripTimeMs, visibility]);

  const handleCameraPreset = (presetId: CameraPresetId) => {
    setActivePreset(presetId);
    controllerRef.current?.setCameraPreset(presetId);
  };

  const toggleLayer = (key: keyof VectorLayerVisibility) => {
    setVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <section
      className="visual-card"
      aria-label="Visualisasi 3D Anatomi, Konduksi, dan Vektor Jantung"
    >
      <header className="visual-card-header">
        <div>
          <span className="visual-eyebrow">ANATOMI & JALUR LISTRIK 3D</span>
          <h2 className="visual-title">Konduksi & Vektor Jantung 3D</h2>
        </div>
        {stageMeta ? (
          <span
            className="active-stage-chip"
            style={{
              backgroundColor: stageMeta.softBg,
              color: stageMeta.accentColor,
              borderColor: `${stageMeta.accentColor}44`,
            }}
          >
            Tahap {stageMeta.id}: {stageMeta.heartProcessTitle}
          </span>
        ) : (
          <span className="active-stage-chip neutral">Fase Istirahat (Diastol Listrik)</span>
        )}
      </header>

      <div className="heart-3d-viewport">
        {/* WebGL Three.js Canvas Mount */}
        <div
          ref={mountRef}
          className="heart-3d-canvas-host"
          role="img"
          aria-label={`Model 3D interaktif jantung dan vektor listrik untuk ${condition.name}`}
        />

        {/* Top-Left: Minimalist Click-to-Inspect Conduction Structure Popover */}
        {selectedStructureInfo && (
          <div
            className="hud-structure-popover"
            role="dialog"
            aria-label={`Informasi struktur ${selectedStructureInfo.name}`}
          >
            <div className="hud-structure-header">
              <div className="hud-structure-title-group">
                <h3 className="hud-structure-name">{selectedStructureInfo.name}</h3>
                <span
                  className="hud-structure-wave-badge"
                  style={{
                    borderColor: `${selectedStructureInfo.waveAccentColor}55`,
                    color: selectedStructureInfo.waveAccentColor,
                  }}
                >
                  <span
                    className="hud-structure-wave-dot"
                    style={{ backgroundColor: selectedStructureInfo.waveAccentColor }}
                    aria-hidden="true"
                  />
                  {selectedStructureInfo.ecgWaveBadge}
                </span>
              </div>
              <button
                type="button"
                className="hud-structure-close"
                aria-label="Tutup info struktur"
                onClick={handleCloseStructurePopover}
              >
                ×
              </button>
            </div>
            <p className="hud-structure-fn">{selectedStructureInfo.normalFunction}</p>
            <p className={`hud-structure-status tone-${selectedStructureInfo.statusTone}`}>
              {selectedStructureInfo.conditionStatus}
            </p>
          </div>
        )}

        {/* Top-Right: Compact Clinical Camera Presets */}
        <div className="hud-camera-bar" role="group" aria-label="Preset sudut kamera klinis">
          {CAMERA_PRESET_BUTTONS.map((btn) => (
            <button
              key={btn.id}
              type="button"
              className={`hud-pill-btn ${activePreset === btn.id ? 'active' : ''}`}
              title={btn.title}
              onClick={() => handleCameraPreset(btn.id)}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {/* Bottom-Left: Compact Orientation Hint */}
        <div className="hud-orientation-hint" aria-hidden="true">
          <span>Putar: Seret • Zoom: Scroll • Klik jalur konduksi</span>
        </div>

        {/* Bottom-Center / Right: Compact Floating Layer Toggles */}
        <div className="hud-layer-bar" role="group" aria-label="Lapisan visualisasi 3D">
          <button
            type="button"
            className={`hud-toggle-btn ${visibility.showElectricalVector ? 'active' : ''}`}
            aria-pressed={visibility.showElectricalVector}
            title="Tampilkan panah arah listrik jantung & jejak 3D-nya"
            onClick={() => toggleLayer('showElectricalVector')}
          >
            Arah &amp; Jejak Listrik
          </button>
          <button
            type="button"
            className={`hud-toggle-btn ${visibility.showLeadProjection ? 'active' : ''}`}
            aria-pressed={visibility.showLeadProjection}
            title="Tampilkan sumbu Lead aktif & bayangan proyeksinya (positif/negatif)"
            onClick={() => toggleLayer('showLeadProjection')}
          >
            Proyeksi Lead
          </button>
          <button
            type="button"
            className={`hud-toggle-btn ${visibility.showFrontalLeads ? 'active' : ''}`}
            aria-pressed={visibility.showFrontalLeads}
            title="Tampilkan 6 sumbu lead bidang frontal (I, II, III, aVR, aVL, aVF)"
            onClick={() => toggleLayer('showFrontalLeads')}
          >
            Frontal Leads
          </button>
          <button
            type="button"
            className={`hud-toggle-btn ${visibility.showPrecordialLeads ? 'active' : ''}`}
            aria-pressed={visibility.showPrecordialLeads}
            title="Tampilkan 6 sumbu lead bidang horizontal (V1–V6)"
            onClick={() => toggleLayer('showPrecordialLeads')}
          >
            Precordial Leads
          </button>
        </div>
      </div>

      <p className="visual-footer-caption">
        {stageMeta
          ? stageMeta.heartStatusCaption
          : `Model 3D menunjukkan konduksi internal & proyeksi vektor real-time ke Lead ${selectedLead}. Putar jantung untuk mengamati arah 3D (Anterior–Posterior, Kanan–Kiri, Superior–Inferior).`}
      </p>
    </section>
  );
}
