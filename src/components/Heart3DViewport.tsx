import { useEffect, useRef, useState } from 'react';
import type {
  EcgCondition,
  LeadId,
  LeadWaveParams,
  StageId,
} from '../data/ecgConditions';
import type {
  CameraPresetId,
  LiveTelemetrySnapshot,
} from '../three/HeartSceneController';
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

interface TelemetryBadgeState {
  phaseColor: string;
  phaseLabel: string;
  directionText: string;
  frontalAxisDeg: number | null;
  magnitudeStr: string;
  leadId: LeadId;
  leadMvStr: string;
  polarity: 'positive' | 'negative' | 'isoelectric';
  polarityLabel: string;
  mechanismTag: string;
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
  const lastTelemetryKeyRef = useRef<string>('');

  // Minimalist default view: 3D Heart + Conduction + Dipole + Focused Lead + Learning Cues ON;
  // VCG Loop, Frontal Leads, Precordial Leads OFF by default (progressive disclosure).
  const [visibility, setVisibility] = useState<VectorLayerVisibility>({
    showVcgLoop: false,
    showFrontalLeads: false,
    showPrecordialLeads: false,
  });
  const [showLearningCues, setShowLearningCues] = useState<boolean>(true);
  const [activePreset, setActivePreset] = useState<CameraPresetId>('reset');
  const [telemetry, setTelemetry] = useState<TelemetryBadgeState | null>(null);

  const stageMeta = activeStage ? condition.stages[activeStage] : null;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const handleTelemetry = (snap: LiveTelemetrySnapshot) => {
      const leadMv = snap.projection.leadVoltageMv;
      const leadMvStr = `${leadMv >= 0 ? '+' : ''}${leadMv.toFixed(2)} mV`;
      const magStr = `${snap.dipole.magnitudeMv.toFixed(2)} mV`;
      const key = `${snap.dipole.phaseLabel}|${snap.dipole.directionText}|${snap.dipole.frontalAxisDeg ?? 'n'}|${magStr}|${snap.projection.leadId}|${leadMvStr}|${snap.mechanismTag}`;

      if (key === lastTelemetryKeyRef.current) return;
      lastTelemetryKeyRef.current = key;

      setTelemetry({
        phaseColor: snap.dipole.phaseColor,
        phaseLabel: snap.dipole.phaseLabel,
        directionText: snap.dipole.directionText,
        frontalAxisDeg: snap.dipole.frontalAxisDeg,
        magnitudeStr: magStr,
        leadId: snap.projection.leadId,
        leadMvStr,
        polarity: snap.projection.polarity,
        polarityLabel: snap.projection.polarityLabel,
        mechanismTag: snap.mechanismTag,
      });
    };

    const controller = new HeartSceneController(mount, handleTelemetry);
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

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

        {/* Top-Left: Subtle Learning Cue Badge */}
        {showLearningCues && telemetry && (
          <div className="hud-learning-cue" aria-live="polite">
            <div className="hud-cue-phase-row">
              <span
                className="hud-phase-dot"
                style={{ backgroundColor: telemetry.phaseColor }}
                aria-hidden="true"
              />
              <span className="hud-phase-text">{telemetry.phaseLabel}</span>
            </div>

            <div className="hud-cue-vector-row">
              <span className="hud-vector-arrow">→</span>
              <span className="hud-vector-dir">{telemetry.directionText}</span>
              {telemetry.frontalAxisDeg !== null && (
                <span className="hud-axis-pill">
                  {telemetry.frontalAxisDeg > 0 ? `+${telemetry.frontalAxisDeg}°` : `${telemetry.frontalAxisDeg}°`}
                </span>
              )}
            </div>

            <div className="hud-cue-proj-row">
              <span className="hud-proj-lead">Lead {telemetry.leadId}:</span>
              <span className={`hud-proj-val ${telemetry.polarity}`}>
                {telemetry.leadMvStr} • {telemetry.polarityLabel}
              </span>
            </div>

            <div className="hud-cue-mech">{telemetry.mechanismTag}</div>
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
          <span>Putar: Seret • Zoom: Scroll</span>
        </div>

        {/* Bottom-Center / Right: Compact Floating Layer Toggles */}
        <div className="hud-layer-bar" role="group" aria-label="Lapisan visualisasi 3D">
          <button
            type="button"
            className={`hud-toggle-btn ${visibility.showVcgLoop ? 'active' : ''}`}
            aria-pressed={visibility.showVcgLoop}
            onClick={() => toggleLayer('showVcgLoop')}
          >
            VCG 3D Loop
          </button>
          <button
            type="button"
            className={`hud-toggle-btn ${visibility.showFrontalLeads ? 'active' : ''}`}
            aria-pressed={visibility.showFrontalLeads}
            onClick={() => toggleLayer('showFrontalLeads')}
          >
            Frontal Leads
          </button>
          <button
            type="button"
            className={`hud-toggle-btn ${visibility.showPrecordialLeads ? 'active' : ''}`}
            aria-pressed={visibility.showPrecordialLeads}
            onClick={() => toggleLayer('showPrecordialLeads')}
          >
            Precordial Leads
          </button>
          <button
            type="button"
            className={`hud-toggle-btn ${showLearningCues ? 'active' : ''}`}
            aria-pressed={showLearningCues}
            onClick={() => setShowLearningCues((prev) => !prev)}
          >
            Learning Cues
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
