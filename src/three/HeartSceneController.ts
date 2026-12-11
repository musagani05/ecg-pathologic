import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { EcgCondition, LeadId, LeadWaveParams } from '../data/ecgConditions';
import { getBeatStageWindows } from '../utils/ecgWaveform';
import { computeHeartPropagation } from '../utils/heartPropagation';
import { getCondition3DProfile } from './conditionProfiles3D';
import type { ConductionStructureId } from './conductionStructureInfo';
import { isStructureVisibleForProfile } from './conductionStructureInfo';
import { createConductionSystem3DRig } from './conductionSystem3D';
import { createHeartModel3DRig, HEART_LANDMARKS } from './heartModel3D';
import { computeDipole3DAtTime, computeLeadProjection } from './leadVectors3D';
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
    target: new THREE.Vector3(0.02, -0.04, 0),
    up: new THREE.Vector3(0, 1, 0),
  },
  anterior: {
    position: new THREE.Vector3(0, 0.02, 5.25),
    target: new THREE.Vector3(0, -0.04, 0),
    up: new THREE.Vector3(0, 1, 0),
  },
  'left-lateral': {
    position: new THREE.Vector3(5.2, 0.04, 0.35),
    target: new THREE.Vector3(0, -0.04, 0),
    up: new THREE.Vector3(0, 1, 0),
  },
  inferior: {
    position: new THREE.Vector3(0.04, -5.05, 1.35),
    target: new THREE.Vector3(0, -0.04, 0),
    up: new THREE.Vector3(0, 0, 1),
  },
  horizontal: {
    position: new THREE.Vector3(0.1, 4.95, 1.45),
    target: new THREE.Vector3(0, -0.04, 0),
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

export class HeartSceneController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private resizeObserver: ResizeObserver;

  private heartRig = createHeartModel3DRig();
  private conductionRig = createConductionSystem3DRig();
  private vectorRig = createVectorOverlays3DRig();

  private rafId = 0;
  private startTime = performance.now();
  private lastConditionId = '';

  private latestState: HeartSceneStateInput | null = null;

  // Reusable origin vectors to avoid per-frame allocations
  private readonly defaultLaOrigin = new THREE.Vector3(0.14, 0.4, -0.14);
  private readonly pacLaOrigin = new THREE.Vector3(0.46, 0.32, -0.24);
  private readonly pacRaOrigin = new THREE.Vector3(-0.12, 0.32, -0.04);
  private readonly lafLvOrigin = new THREE.Vector3(0.46, -0.74, 0.14);
  private readonly lpfLvOrigin = new THREE.Vector3(0.64, -0.22, 0.16);
  private readonly vtLvOrigin = new THREE.Vector3(0.48, -0.68, 0.36);

  // Raycasting & pointer interaction state (click vs OrbitControls drag < 5px)
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private pointerIsDown = false;
  private hoveredStructureId: ConductionStructureId | null = null;
  private selectedStructureId: ConductionStructureId | null = null;
  private onSelectStructure?: (id: ConductionStructureId | null) => void;

  // Smooth camera transition state
  private transitionActive = false;
  private transitionStart = 0;
  private transitionDurationMs = 520;
  private camFromPos = new THREE.Vector3();
  private camToPos = new THREE.Vector3();
  private targetFrom = new THREE.Vector3();
  private targetTo = new THREE.Vector3();

  constructor(
    container: HTMLElement,
    onSelectStructure?: (id: ConductionStructureId | null) => void,
  ) {
    this.container = container;
    this.onSelectStructure = onSelectStructure;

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
    this.renderer.toneMappingExposure = 1.16;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    container.appendChild(this.renderer.domElement);

    // Balanced studio lighting for translucent GLB anatomical clarity & internal conduction contrast
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 1.25);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(3.8, 4.5, 5.2);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 1.05);
    rimLight.position.set(-4.2, 2.2, -3.5);
    this.scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xfda4af, 0.62);
    fillLight.position.set(2.5, -3.5, 2.0);
    this.scene.add(fillLight);

    // Add translucent GLB heart, internal conduction, and 3D vector rigs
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

    // Pointer listeners for 3D conduction picking (distinguishes click vs drag)
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);

    this.startLoop();
  }

  private pickStructureAtClientPos(clientX: number, clientY: number): ConductionStructureId | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.conductionRig.getPickables(), false);
    if (hits.length === 0) return null;

    return (hits[0].object.userData.conductionId as ConductionStructureId | undefined) ?? null;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.pointerIsDown = true;
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.pointerIsDown) {
      if (this.hoveredStructureId !== null) {
        this.hoveredStructureId = null;
        this.conductionRig.setInteractionState(null, this.selectedStructureId);
        this.renderer.domElement.style.cursor = '';
      }
      return;
    }

    const hitId = this.pickStructureAtClientPos(e.clientX, e.clientY);
    if (hitId !== this.hoveredStructureId) {
      this.hoveredStructureId = hitId;
      this.conductionRig.setInteractionState(this.hoveredStructureId, this.selectedStructureId);
      this.renderer.domElement.style.cursor = hitId ? 'pointer' : '';
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (!this.pointerIsDown) return;
    this.pointerIsDown = false;

    const moveDist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    if (moveDist >= 5) return;

    const hitId = this.pickStructureAtClientPos(e.clientX, e.clientY);
    this.selectedStructureId = hitId;
    this.hoveredStructureId = hitId;
    this.conductionRig.setInteractionState(this.hoveredStructureId, this.selectedStructureId);
    this.renderer.domElement.style.cursor = hitId ? 'pointer' : '';
    this.onSelectStructure?.(hitId);
  };

  private handlePointerLeave = (): void => {
    this.pointerIsDown = false;
    if (this.hoveredStructureId !== null) {
      this.hoveredStructureId = null;
      this.conductionRig.setInteractionState(null, this.selectedStructureId);
      this.renderer.domElement.style.cursor = '';
    }
  };

  public setSelectedStructure(id: ConductionStructureId | null): void {
    this.selectedStructureId = id;
    this.conductionRig.setInteractionState(this.hoveredStructureId, this.selectedStructureId);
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

      if (
        this.hoveredStructureId &&
        !isStructureVisibleForProfile(this.hoveredStructureId, profile)
      ) {
        this.hoveredStructureId = null;
        this.renderer.domElement.style.cursor = '';
      }
      if (
        this.selectedStructureId &&
        !isStructureVisibleForProfile(this.selectedStructureId, profile)
      ) {
        this.selectedStructureId = null;
        this.onSelectStructure?.(null);
      }
      this.conductionRig.setInteractionState(this.hoveredStructureId, this.selectedStructureId);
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

    // Determine anatomically faithful 3D wavefront origins calibrated to heart-model.glb
    let raOrigin = HEART_LANDMARKS.saNode;
    let laOrigin = this.defaultLaOrigin;
    let rvOrigin = HEART_LANDMARKS.rvApex;
    let lvOrigin = HEART_LANDMARKS.lvApex;
    let rvSlow = prop.rvWave.isSlowSpread;
    let lvSlow = prop.lvWave.isSlowSpread;

    if (profile.ectopicSite === 'left-atrium') {
      laOrigin = this.pacLaOrigin;
      raOrigin = this.pacRaOrigin;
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
      lvOrigin = this.lafLvOrigin;
      lvSlow = true;
    } else if (profile.blockSite === 'lpf') {
      lvOrigin = this.lpfLvOrigin;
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
      lvOrigin = this.vtLvOrigin;
      rvOrigin = HEART_LANDMARKS.septumMid;
      rvSlow = true;
      lvSlow = true;
    }

    const isAfib = profile.reentryMode === 'afib';
    const isFlutter = profile.reentryMode === 'atrial-flutter';
    const isVf = profile.reentryMode === 'vf';
    const isCompleteAvBlock = profile.blockSite === 'av-complete';

    const raSpread = isAfib ? 0 : prop.raWave.spread;
    const laSpread = isAfib ? 0 : prop.laWave.spread;
    const rvSpread = isVf ? 0 : prop.rvWave.spread;
    const lvSpread = isVf ? 0 : prop.lvWave.spread;

    // 2. Mechano-electrical coupling: derive smooth regional chamber contraction
    //    synchronized with every ECG condition (normal, BBB asynchrony, AV dissociation,
    //    atrial flutter/AFib, VT, VF quivering, sinus arrest, hypertrophy).
    let raContraction = 0;
    let laContraction = 0;
    let atrialQuiver = 0;

    if (isAfib) {
      // No coordinated atrial kick in AFib; continuous chaotic atrial fibrillatory tremor
      atrialQuiver = 0.95;
    } else if (isFlutter) {
      // Rapid ~300 bpm flutter wavelets with low-amplitude mechanical ripple
      const flutterPulse = Math.pow(0.5 + 0.5 * Math.sin(stripTimeMs * 0.0314), 2);
      raContraction = flutterPulse * 0.35;
      laContraction = flutterPulse * 0.28;
      atrialQuiver = 0.45;
    } else if (isCompleteAvBlock) {
      // Complete AV dissociation: atria contract at independent intrinsic sinus rate (~75 bpm)
      const indAtrialPhase = ((stripTimeMs / 800) % 1 + 1) % 1;
      const indKick =
        indAtrialPhase < 0.22
          ? Math.sin((indAtrialPhase / 0.22) * Math.PI)
          : 0;
      raContraction = indKick * 0.78;
      laContraction = indKick * 0.72;
    } else if (profile.saActive || profile.ectopicSite === 'left-atrium') {
      // Coordinated atrial contraction following P-wave depolarization (peaks as wave completes)
      raContraction = Math.min(1, prop.raWave.intensity * (0.35 + 0.65 * prop.raWave.spread));
      laContraction = Math.min(1, prop.laWave.intensity * (0.35 + 0.65 * prop.laWave.spread));
    }

    let rvContraction = 0;
    let lvContraction = 0;
    let ventricularQuiver = 0;

    if (isVf) {
      // Ventricular fibrillation: ineffective mechanical pumping, high-frequency chaotic quiver
      ventricularQuiver = 1.0;
    } else {
      // Mechanical ventricular systole starts with QRS depolarization, peaks during ST plateau,
      // and relaxes smoothly through T-wave repolarization.
      const systolicHold =
        prop.stPlateauIntensity * 0.92 +
        prop.repolIntensity * Math.max(0, 1 - prop.repolProgress * 1.15) * 0.62;

      const rvActive = prop.rvWave.intensity * (0.28 + 0.72 * prop.rvWave.spread);
      const lvActive = prop.lvWave.intensity * (0.28 + 0.72 * prop.lvWave.spread);

      // Preserve asynchronous RV vs LV contraction onset for RBBB, LBBB, PVC, Pacemaker, VT
      rvContraction = Math.min(1, Math.max(rvActive, systolicHold * (rvSlow ? 0.88 : 1)));
      lvContraction = Math.min(1, Math.max(lvActive, systolicHold * (lvSlow ? 0.88 : 1)));

      if (profile.reentryMode === 'vt') {
        // Rapid tachycardic incomplete filling -> brisk slightly shallower excursions
        rvContraction *= 0.82;
        lvContraction *= 0.86;
      }
    }

    this.heartRig.updateWavefronts({
      raSpread,
      raIntensity: isAfib ? 0 : prop.raWave.intensity,
      raOrigin,
      laSpread,
      laIntensity: isAfib ? 0 : prop.laWave.intensity,
      laOrigin,
      rvSpread,
      rvIntensity: isVf ? 0 : prop.rvWave.intensity,
      rvOrigin,
      rvSlow,
      lvSpread,
      lvIntensity: isVf ? 0 : prop.lvWave.intensity,
      lvOrigin,
      lvSlow,
      stPlateauIntensity: prop.stPlateauIntensity,
      repolProgress: prop.repolProgress,
      repolIntensity: prop.repolIntensity,
      raContraction,
      laContraction,
      rvContraction,
      lvContraction,
      atrialQuiver,
      ventricularQuiver,
      timeSec,
      profile,
    });

    // 3. Compute true 3D cardiac dipole & real-time lead projection at exact beat millisecond
    const win = getBeatStageWindows(leadParams, condition.heartRateBpm);
    const timeInBeatMs = (((cycleProgress % 1) + 1) % 1) * win.cycleMs;
    const dipole = computeDipole3DAtTime(condition, timeInBeatMs, stripTimeMs);
    const projection = computeLeadProjection(condition, dipole, selectedLead, timeInBeatMs);

    this.vectorRig.update(dipole, projection, selectedLead);
  }

  public dispose(): void {
    window.cancelAnimationFrame(this.rafId);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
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
