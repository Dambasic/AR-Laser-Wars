import type { ArCompatibilityReport } from '@shared/types';
import type {
  ArTrackingMode,
  ArTrackingModule,
  CameraMotionEstimate,
  TrackedPerson,
  TrackingDebugSnapshot,
  TrackingQuality,
  TrackingState,
} from './types';
import { PersonDetector } from './PersonDetector';
import { PersonTracker } from './PersonTracker';
import { VisualMotionEstimator } from './VisualMotionEstimator';

/**
 * Coordinates MediaPipe 2D person detection, temporal ID tracking,
 * Web Worker visual optical-flow estimation, and optional IMU orientation sensors.
 *
 * Strictly distinguishes 2D screen-space detections & 2D motion estimates
 * from true 3D world coordinates / SLAM (which are NOT claimed or faked).
 */
export class TrackingManager implements ArTrackingModule {
  private _mode: ArTrackingMode = 'none';
  private _state: TrackingState = 'idle';

  private readonly detector = new PersonDetector();
  private readonly tracker = new PersonTracker();
  private readonly motionEstimator = new VisualMotionEstimator();

  private videoSource: HTMLVideoElement | null = null;
  private cameraStatusLabel = 'Standby';
  private lastInferenceMs = 0;
  private detectionFps = 0;
  private lastFpsSampleAt = 0;
  private inferencesInWindow = 0;

  private imuAlphaDeg: number | null = null;
  private imuBetaDeg: number | null = null;
  private imuGammaDeg: number | null = null;
  private hasImuEvents = false;
  private hasDeviceMotionEvents = false;
  private sensorsBound = false;
  private paused = false;

  get mode(): ArTrackingMode {
    return this._mode;
  }

  get state(): TrackingState {
    return this._state;
  }

  setVideoSource(video: HTMLVideoElement | null, statusLabel = 'Live'): void {
    this.videoSource = video;
    this.cameraStatusLabel = video ? statusLabel : 'Camera Inactive';
  }

  setCameraStatusLabel(label: string): void {
    this.cameraStatusLabel = label;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.detector.setPaused(paused);
  }

  async init(report?: ArCompatibilityReport): Promise<TrackingState> {
    this._state = 'initializing';

    if (report?.webXrArStatus === 'supported') {
      this._mode = 'webxr-immersive-ar';
    } else if (typeof window !== 'undefined' && 'DeviceOrientationEvent' in window) {
      this._mode = 'imu-orientation';
    } else {
      this._mode = 'none';
    }

    this.motionEstimator.init();
    this.bindSensors();

    const detectorReady = await this.detector.init();
    this._state = detectorReady ? 'tracking' : 'unsupported';
    return this._state;
  }

  private bindSensors(): void {
    if (this.sensorsBound || typeof window === 'undefined') return;
    this.sensorsBound = true;
    window.addEventListener('deviceorientation', this.handleDeviceOrientation);
    window.addEventListener('devicemotion', this.handleDeviceMotion);
  }

  private handleDeviceOrientation = (event: DeviceOrientationEvent): void => {
    if (
      event.alpha === null &&
      event.beta === null &&
      event.gamma === null
    ) {
      return;
    }
    this.hasImuEvents = true;
    this.imuAlphaDeg = event.alpha;
    this.imuBetaDeg = event.beta;
    this.imuGammaDeg = event.gamma;
  };

  private handleDeviceMotion = (event: DeviceMotionEvent): void => {
    if (event.rotationRate || event.accelerationIncludingGravity) {
      this.hasDeviceMotionEvents = true;
    }
  };

  update(
    viewportWidth: number,
    viewportHeight: number,
    nowMs: number,
  ): TrackingDebugSnapshot {
    let trackedPersons = this.tracker.getTracks();

    if (!this.paused && this.videoSource) {
      const detResult = this.detector.detect(
        this.videoSource,
        viewportWidth,
        viewportHeight,
        nowMs,
      );

      if (detResult.ranInference) {
        this.lastInferenceMs = detResult.inferenceMs;
        this.inferencesInWindow += 1;
        if (nowMs - this.lastFpsSampleAt >= 1000) {
          this.detectionFps = this.inferencesInWindow;
          this.inferencesInWindow = 0;
          this.lastFpsSampleAt = nowMs;
        }
        trackedPersons = this.tracker.update(detResult.detections, nowMs);
      }

      this.motionEstimator.sample(this.videoSource, nowMs);
    }

    return this.buildSnapshot(trackedPersons);
  }

  getTrackedPersons(): TrackedPerson[] {
    return this.tracker.getTracks();
  }

  getSnapshot(): TrackingDebugSnapshot {
    return this.buildSnapshot(this.tracker.getTracks());
  }

  private buildSnapshot(trackedPersons: TrackedPerson[]): TrackingDebugSnapshot {
    const activePersons = trackedPersons.filter((p) => p.status === 'tracked');
    const lostPersons = trackedPersons.filter((p) => p.status === 'lost');
    const topConfidence = activePersons.reduce(
      (max, p) => Math.max(max, p.confidence),
      0,
    );

    const detStatus = this.detector.getStatus();
    let trackingStatus: TrackingDebugSnapshot['trackingStatus'] = 'inactive';
    if (!this.videoSource || detStatus !== 'active') {
      trackingStatus = 'inactive';
    } else if (activePersons.length > 0) {
      trackingStatus = 'active';
    } else if (lostPersons.length > 0) {
      trackingStatus = 'lost';
    } else {
      trackingStatus = 'searching';
    }

    const flow = this.motionEstimator.getLatest();
    let motionStatus: CameraMotionEstimate['status'] = 'inactive';
    if (!this.videoSource) {
      motionStatus = this.hasImuEvents ? 'active-imu-only' : 'inactive';
    } else if (!flow.workerActive) {
      motionStatus = this.hasImuEvents ? 'active-imu-only' : 'unavailable';
    } else if (flow.insufficientFeatures) {
      motionStatus = this.hasImuEvents ? 'active-imu-only' : 'insufficient-features';
    } else {
      motionStatus = this.hasImuEvents
        ? 'active-flow-and-imu'
        : 'active-flow-only';
    }

    let trackingQuality: TrackingQuality = 'none';
    if (this.videoSource && detStatus === 'active') {
      if (flow.featureCount >= 8 || (activePersons.length > 0 && topConfidence >= 0.65)) {
        trackingQuality = 'good';
      } else if (flow.featureCount >= 4 || activePersons.length > 0) {
        trackingQuality = 'fair';
      } else {
        trackingQuality = 'low';
      }
    }

    return {
      cameraStatus: this.cameraStatusLabel,
      detectionStatus: detStatus,
      detectionError: this.detector.getError(),
      detectionBackend: this.detector.getBackend(),
      detectionFps: this.detectionFps,
      inferenceMs: this.lastInferenceMs,
      detectedCount: activePersons.length,
      trackedPersons,
      topConfidence,
      trackingStatus,
      motionEstimate: {
        status: motionStatus,
        flowDx: flow.flowDx,
        flowDy: flow.flowDy,
        featureCount: flow.featureCount,
        imuAlphaDeg: this.imuAlphaDeg,
        imuBetaDeg: this.imuBetaDeg,
        imuGammaDeg: this.imuGammaDeg,
        hasImuMotion: this.hasImuEvents || this.hasDeviceMotionEvents,
        is3DWorldTrackingAvailable: false,
      },
      trackingQuality,
      worldCoordinatesSupported: false,
      sharedCoordinatesSupported: false,
    };
  }

  dispose(): void {
    if (this.sensorsBound && typeof window !== 'undefined') {
      window.removeEventListener('deviceorientation', this.handleDeviceOrientation);
      window.removeEventListener('devicemotion', this.handleDeviceMotion);
      this.sensorsBound = false;
    }
    this.detector.dispose();
    this.tracker.reset();
    this.motionEstimator.dispose();
    this.videoSource = null;
    this._state = 'unimplemented';
  }
}
