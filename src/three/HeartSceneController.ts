import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { EcgCondition, LeadId, LeadWaveParams } from '../data/ecgConditions';
import { getBeatStageWindows } from '../utils/ecgWaveform';
import { computeHeartPropagation } from '../utils/heartPropagation';
import { getCondition3DProfile } from './conditionProfiles3D';
import { createConductionSystem3DRig } from './conductionSystem3D';
import type { Dipole3DSample, LeadProjectionResult } from './leadVectors3D';
import { computeDipole3DAtTime, computeLeadProjection } from './leadVectors3D';
import { createProceduralHeartRig, HEART_LANDMARKS } from './proceduralHeartGeometry';
import type { VectorLayerVisibility } from './vectorOverlays3D';
import { createVectorOverlays3DRig } from './vectorOverlays3D';

export type CameraPresetId =
  | 'anterior'
  | 'left-lateral'
  | 'inferior'
  | 'horizontal'
  | 'reset';

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { position: THREE.Vector3; target: THREE.Vector3; up: THREE.Vector3 }
> = {
  reset: {
    position: new THREE.Vector3(0.42, 0.24, 5.18),
    target: new THREE.Vector3(0.02, -0.06, 0),
    up: new THREE.Vector3(0, 1, 0),
  },
  anterior: {
    position: new THREE.Vector3(0, 0.02, 5.25),
    target: new THREE.Vector3(0, -0.06, 0),
    up: new THREE.Vector3(0, 1, 0),
  },
  'left-lateral': {
    position: new THREE.Vector3(5.2, 0.04, 0.35),
    target: new THREE.Vector3(0, -0.06, 0),
    up: new THREE.Vector3(0, 1, 0),
  },
  inferior: {
    position: new THREE.Vector3(0.04, -5.05, 1.35),
    target: new THREE.Vector3(0, -0.06, 0),
    up: new THREE.Vector3(0, 0, 1),
  },
  horizontal: {
    position: new THREE.Vector3(0.1, 4.95, 1.45),
    target: new THREE.Vector3(0, -0.06, 0),
    up: new THREE.Vector3(0, 0, -1),
  },
};

export interface HeartSceneStateInput {
  condition: EcgCondition;
  leadParams: LeadWaveParams;
  selectedLead: LeadId;
  cycleProgress: number;
  stripTimeMs: number;
  visibility: VectorLayerVisibility;
}

export interface LiveTelemetrySnapshot {
  dipole: Dipole3DSample;
  projection: LeadProjectionResult;
  mechanismTag: string;
}

export class HeartSceneController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private resizeObserver: ResizeObserver;

  private heartRig = createProceduralHeartRig();
  private conductionRig = createConductionSystem3DRig();
  private vectorRig = createVectorOverlays3DRig();

  private rafId = 0;
  private startTime = performance.now();
  private lastConditionId = '';

  private latestState: HeartSceneStateInput | null = null;

  // Smooth camera transition state
  private transitionActive = false;
  private transitionStart = 0;
  private transitionDurationMs = 520;
  private camFromPos = new THREE.Vector3();
  private camToPos = new THREE.Vector3();
  private targetFrom = new THREE.Vector3();
  private targetTo = new THREE.Vector3();

  private onTelemetry?: (snapshot: LiveTelemetrySnapshot) => void;
  private lastTelemetryTime = 0;

  constructor(
    container: HTMLElement,
    onTelemetry?: (snapshot: LiveTelemetrySnapshot) => void,
  ) {
    this.container = container;
    this.onTelemetry = onTelemetry;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 50);
    this.camera.position.copy(CAMERA_PRESETS.reset.position);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    container.appendChild(this.renderer.domElement);

    // Balanced studio lighting for translucent glass heart clarity
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 1.15);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    keyLight.position.set(3.8, 4.5, 5.2);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.95);
    rimLight.position.set(-4.2, 2.2, -3.5);
    this.scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xfda4af, 0.55);
    fillLight.position.set(2.5, -3.5, 2.0);
    this.scene.add(fillLight);

    // Add anatomical heart, internal conduction, and 3D vector rigs
    this.scene.add(this.heartRig.root);
    this.scene.add(this.conductionRig.root);
    this.scene.add(this.vectorRig.root);

    // OrbitControls: smooth orbit, zoom, pan
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(CAMERA_PRESETS.reset.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.7;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 9.5;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.transitionActive = false;
    });

    // Responsive sizing
    this.resizeObserver = new ResizeObserver(() => {
      const w = Math.max(1, this.container.clientWidth);
      const h = Math.max(1, this.container.clientHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    });
    this.resizeObserver.observe(container);

    this.startLoop();
  }

  public setState(next: HeartSceneStateInput): void {
    this.latestState = next;
    this.vectorRig.setVisibility(next.visibility);

    if (next.condition.id !== this.lastConditionId) {
      this.lastConditionId = next.condition.id;
      const profile = getCondition3DProfile(next.condition);
      this.heartRig.applyProfile(profile);
      this.conductionRig.applyProfile(profile);
      this.vectorRig.setCondition(next.condition);
    }
  }

  public setCameraPreset(presetId: CameraPresetId): void {
    const preset = CAMERA_PRESETS[presetId];
    this.camFromPos.copy(this.camera.position);
    this.camToPos.copy(preset.position);
    this.targetFrom.copy(this.controls.target);
    this.targetTo.copy(preset.target);
    this.camera.up.set(0, 1, 0);
    this.transitionStart = performance.now();
    this.transitionActive = true;
  }

  private startLoop(): void {
    const tick = (now: number) => {
      this.rafId = window.requestAnimationFrame(tick);

      if (this.transitionActive) {
        const u = Math.min(1, (now - this.transitionStart) / this.transitionDurationMs);
        const eased = 1 - Math.pow(1 - u, 3);
        this.camera.position.lerpVectors(this.camFromPos, this.camToPos, eased);
        this.controls.target.lerpVectors(this.targetFrom, this.targetTo, eased);
        if (u >= 1) {
          this.transitionActive = false;
        }
      }

      this.controls.update();

      if (this.latestState) {
        this.renderElectrophysiologyFrame(this.latestState, now);
      }

      this.renderer.render(this.scene, this.camera);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  private renderElectrophysiologyFrame(state: HeartSceneStateInput, now: number): void {
    const { condition, leadParams, selectedLead, cycleProgress, stripTimeMs } = state;
    const profile = getCondition3DProfile(condition);
    const timeSec = (now - this.startTime) / 1000;

    // 1. Conduction & myocardial propagation synchronized with cycleProgress
    const prop = computeHeartPropagation(condition, leadParams, cycleProgress);
    this.conductionRig.update(prop, profile, cycleProgress, timeSec);

    // Determine anatomically faithful 3D wavefront origins per condition
    let raOrigin = HEART_LANDMARKS.saNode;
    let laOrigin = new THREE.Vector3(0.14, 0.66, -0.16);
    let rvOrigin = new THREE.Vector3(-0.18, -0.72, 0.42);
    let lvOrigin = new THREE.Vector3(0.44, -0.82, 0.14);
    let rvSlow = prop.rvWave.isSlowSpread;
    let lvSlow = prop.lvWave.isSlowSpread;

    if (profile.ectopicSite === 'left-atrium') {
      laOrigin = new THREE.Vector3(0.54, 0.56, -0.22);
      raOrigin = new THREE.Vector3(-0.08, 0.54, -0.06);
    } else if (profile.ectopicSite === 'av-junction') {
      raOrigin = HEART_LANDMARKS.avNode;
      laOrigin = HEART_LANDMARKS.avNode;
    }

    if (profile.blockSite === 'rbb') {
      rvOrigin = HEART_LANDMARKS.septumMid;
      rvSlow = true;
    } else if (profile.blockSite === 'lbb') {
      lvOrigin = HEART_LANDMARKS.septumMid;
      lvSlow = true;
    } else if (profile.blockSite === 'laf') {
      lvOrigin = new THREE.Vector3(0.48, -0.92, -0.04);
      lvSlow = true;
    } else if (profile.blockSite === 'lpf') {
      lvOrigin = new THREE.Vector3(0.68, -0.24, 0.14);
      lvSlow = true;
    } else if (profile.hasAccessoryPathway) {
      lvOrigin = HEART_LANDMARKS.kentEnd;
      lvSlow = true;
    } else if (profile.ectopicSite === 'rv-freewall') {
      rvOrigin = HEART_LANDMARKS.rvFreeWall;
      lvOrigin = HEART_LANDMARKS.septumMid;
      rvSlow = true;
      lvSlow = true;
    } else if (profile.hasPacemakerLead) {
      rvOrigin = HEART_LANDMARKS.rvApex;
      lvOrigin = HEART_LANDMARKS.septumMid;
      rvSlow = true;
      lvSlow = true;
    } else if (profile.ectopicSite === 'lv-apex' || profile.reentryMode === 'vt') {
      lvOrigin = new THREE.Vector3(0.46, -0.78, 0.24);
      rvOrigin = HEART_LANDMARKS.septumMid;
      rvSlow = true;
      lvSlow = true;
    }

    // For atrial ectopic / retrograde rhythms, still allow visible chamber sweep
    const raSpread = profile.reentryMode === 'afib' ? 0 : prop.raWave.spread;
    const laSpread = profile.reentryMode === 'afib' ? 0 : prop.laWave.spread;
    const rvSpread = profile.reentryMode === 'vf' ? 0 : prop.rvWave.spread;
    const lvSpread = profile.reentryMode === 'vf' ? 0 : prop.lvWave.spread;

    this.heartRig.updateWavefronts({
      raSpread,
      raIntensity: profile.reentryMode === 'afib' ? 0 : prop.raWave.intensity,
      raOrigin,
      laSpread,
      laIntensity: profile.reentryMode === 'afib' ? 0 : prop.laWave.intensity,
      laOrigin,
      rvSpread,
      rvIntensity: profile.reentryMode === 'vf' ? 0 : prop.rvWave.intensity,
      rvOrigin,
      rvSlow,
      lvSpread,
      lvIntensity: profile.reentryMode === 'vf' ? 0 : prop.lvWave.intensity,
      lvOrigin,
      lvSlow,
      stPlateauIntensity: prop.stPlateauIntensity,
      repolProgress: prop.repolProgress,
      repolIntensity: prop.repolIntensity,
      timeSec,
      profile,
    });

    // 2. Compute true 3D cardiac dipole & real-time lead projection at exact beat millisecond
    const win = getBeatStageWindows(leadParams, condition.heartRateBpm);
    const timeInBeatMs = (((cycleProgress % 1) + 1) % 1) * win.cycleMs;
    const dipole = computeDipole3DAtTime(condition, timeInBeatMs, stripTimeMs);
    const projection = computeLeadProjection(condition, dipole, selectedLead, timeInBeatMs);

    this.vectorRig.update(dipole, projection, selectedLead);

    // Throttle React telemetry badge callback cleanly (~20 Hz) for zero React overhead
    if (this.onTelemetry && now - this.lastTelemetryTime > 48) {
      this.lastTelemetryTime = now;
      this.onTelemetry({
        dipole,
        projection,
        mechanismTag: profile.mechanismTag,
      });
    }
  }

  public dispose(): void {
    window.cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.heartRig.dispose();
    this.conductionRig.dispose();
    this.vectorRig.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
