import type { ArCompatibilityReport } from '@shared/types';

export type ArTrackingMode = 'none' | 'imu-orientation' | 'webxr-immersive-ar';

export type TrackingState =
  | 'unimplemented'
  | 'idle'
  | 'initializing'
  | 'tracking'
  | 'lost'
  | 'unsupported';

export type PersonDetectionStatus =
  | 'idle'
  | 'loading'
  | 'active'
  | 'paused'
  | 'unavailable'
  | 'error';

export interface RawPersonDetection {
  /** Normalized viewport coordinates [0..1] after object-cover projection */
  xMin: number;
  yMin: number;
  width: number;
  height: number;
  confidence: number;
}

export interface TrackedPerson extends RawPersonDetection {
  id: string;
  centerX: number;
  centerY: number;
  status: 'tracked' | 'lost';
  framesTracked: number;
  missedMs: number;
  lastSeenMs: number;
  isCenteredInCrosshair: boolean;
}

export interface PersonDetectionFrame {
  timestampMs: number;
  persons: TrackedPerson[];
  backend: 'mediapipe-gpu' | 'mediapipe-cpu' | 'uninitialized';
  inferenceMs: number;
}

export type CameraMotionStatus =
  | 'inactive'
  | 'active-flow-and-imu'
  | 'active-flow-only'
  | 'active-imu-only'
  | 'insufficient-features'
  | 'unavailable';

export interface CameraMotionEstimate {
  status: CameraMotionStatus;
  /** Estimated normalized 2D screen-space flow per sample */
  flowDx: number;
  flowDy: number;
  featureCount: number;
  imuAlphaDeg: number | null;
  imuBetaDeg: number | null;
  imuGammaDeg: number | null;
  hasImuMotion: boolean;
  /** Always false: browser 6DoF SLAM & cross-device coordinates are not implemented */
  is3DWorldTrackingAvailable: false;
}

export type TrackingQuality = 'good' | 'fair' | 'low' | 'none';

export interface TrackingDebugSnapshot {
  cameraStatus: string;
  detectionStatus: PersonDetectionStatus;
  detectionError: string | null;
  detectionBackend: 'GPU' | 'CPU' | 'none';
  detectionFps: number;
  inferenceMs: number;
  detectedCount: number;
  trackedPersons: TrackedPerson[];
  topConfidence: number;
  trackingStatus: 'active' | 'searching' | 'lost' | 'inactive';
  motionEstimate: CameraMotionEstimate;
  trackingQuality: TrackingQuality;
  worldCoordinatesSupported: false;
  sharedCoordinatesSupported: false;
}

export interface ArTrackingModule {
  readonly mode: ArTrackingMode;
  readonly state: TrackingState;
  init(report?: ArCompatibilityReport): Promise<TrackingState>;
  dispose(): void;
}
