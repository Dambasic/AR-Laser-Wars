import type {
  ArCompatibilityReport,
  CameraPermissionStatus,
  DeviceCapabilitySummary,
  WebXrArStatus,
} from '@shared/types';

type MaybeXrNavigator = {
  xr?: {
    isSessionSupported?: (mode: 'immersive-ar') => Promise<boolean>;
  };
};

/**
 * Checks whether WebXR immersive-ar is genuinely supported by this browser.
 * Never claims WebXR support on iPhone Safari (which does not ship WebXR).
 */
export async function probeWebXrAr(
  summary: DeviceCapabilitySummary,
): Promise<WebXrArStatus> {
  if (typeof navigator === 'undefined') {
    return 'unsupported';
  }

  const xr = (navigator as unknown as MaybeXrNavigator).xr;
  if (!xr || typeof xr.isSessionSupported !== 'function') {
    return summary.userAgentPlatform === 'ios-safari'
      ? 'unsupported-ios'
      : 'unsupported';
  }

  try {
    const supported = await xr.isSessionSupported('immersive-ar');
    if (supported) {
      return 'supported';
    }
    return summary.userAgentPlatform === 'ios-safari'
      ? 'unsupported-ios'
      : 'unsupported';
  } catch {
    return summary.userAgentPlatform === 'ios-safari'
      ? 'unsupported-ios'
      : 'unsupported';
  }
}

/**
 * Attempts a non-prompting Permissions API check where supported.
 * Note: Safari throws TypeError for { name: 'camera' }, which we catch cleanly.
 */
export async function queryCameraPermissionHint(): Promise<
  'granted' | 'denied' | 'prompt' | 'unknown'
> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'camera' as PermissionName,
    });
    if (
      status.state === 'granted' ||
      status.state === 'denied' ||
      status.state === 'prompt'
    ) {
      return status.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export interface CameraTestResult {
  status: CameraPermissionStatus;
  stream: MediaStream | null;
  deviceCount: number;
  resolutionLabel: string | null;
  errorDetail: string | null;
}

export async function requestCameraProbe(
  summary: DeviceCapabilitySummary,
): Promise<CameraTestResult> {
  if (!summary.isSecureContext) {
    return {
      status: 'insecure-context',
      stream: null,
      deviceCount: 0,
      resolutionLabel: null,
      errorDetail:
        'Camera access requires HTTPS (or localhost during development).',
    };
  }

  if (!summary.hasCameraApi || !navigator.mediaDevices?.getUserMedia) {
    return {
      status: 'error',
      stream: null,
      deviceCount: 0,
      resolutionLabel: null,
      errorDetail: 'navigator.mediaDevices.getUserMedia is not available in this browser.',
    };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });

    let deviceCount = 1;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === 'videoinput');
      if (cams.length > 0) {
        deviceCount = cams.length;
      }
    } catch {
      // Ignore enumerateDevices restrictions
    }

    const track = stream.getVideoTracks()[0];
    const settings = track?.getSettings?.();
    const resolutionLabel =
      settings?.width && settings?.height
        ? `${settings.width}×${settings.height}${settings.facingMode ? ` (${settings.facingMode})` : ''}`
        : track?.label || 'Active Video Stream';

    return {
      status: 'granted',
      stream,
      deviceCount,
      resolutionLabel,
      errorDetail: null,
    };
  } catch (err) {
    const error = err as DOMException | Error;
    const name = error?.name ?? 'Error';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return {
        status: 'denied',
        stream: null,
        deviceCount: 0,
        resolutionLabel: null,
        errorDetail:
          'Camera permission was denied. Enable camera access in browser/site settings and retry.',
      };
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return {
        status: 'no-camera',
        stream: null,
        deviceCount: 0,
        resolutionLabel: null,
        errorDetail: 'No camera hardware was detected on this device.',
      };
    }
    return {
      status: 'error',
      stream: null,
      deviceCount: 0,
      resolutionLabel: null,
      errorDetail: error?.message || `Camera probe failed (${name}).`,
    };
  }
}

export function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

export async function requestMotionOrientationPermission(
  summary: DeviceCapabilitySummary,
): Promise<'not-required' | 'granted' | 'denied' | 'unsupported'> {
  if (!summary.hasDeviceOrientation) {
    return 'unsupported';
  }
  if (!summary.requiresMotionPermission) {
    return 'not-required';
  }

  const DeviceOrientationCtor = (
    window as unknown as {
      DeviceOrientationEvent?: {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
    }
  ).DeviceOrientationEvent;

  try {
    const result = await DeviceOrientationCtor?.requestPermission?.();
    return result === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

export function computeRecommendedPipeline(
  summary: DeviceCapabilitySummary,
  cameraPermission: CameraPermissionStatus,
  webXrArStatus: WebXrArStatus,
): ArCompatibilityReport['recommendedPipeline'] {
  if (!summary.isSecureContext || !summary.hasWebGL) {
    return 'blocked';
  }
  if (cameraPermission === 'denied' || cameraPermission === 'insecure-context') {
    return 'blocked';
  }
  if (summary.userAgentPlatform === 'android-chrome' && webXrArStatus === 'supported') {
    return 'webxr-plus-camera';
  }
  if (summary.userAgentPlatform === 'desktop') {
    return 'desktop-preview';
  }
  return 'camera-imu-mediapipe';
}

export interface MediaPipeReadinessResult {
  available: boolean;
  detail: string;
}

let cachedMediaPipeProbe: Promise<MediaPipeReadinessResult> | null = null;

/**
 * Verifies WebAssembly + MediaPipe local WASM/model asset availability without
 * creating a heavy GPU/CPU detector instance prematurely.
 */
export async function probeMediaPipeAvailability(
  summary: DeviceCapabilitySummary,
): Promise<MediaPipeReadinessResult> {
  if (!summary.hasWasm) {
    return {
      available: false,
      detail: 'WebAssembly runtime is unavailable in this browser.',
    };
  }

  if (cachedMediaPipeProbe) {
    return cachedMediaPipeProbe;
  }

  cachedMediaPipeProbe = (async () => {
    try {
      const [wasmResp, modelResp] = await Promise.all([
        fetch('/mediapipe/wasm/vision_wasm_internal.js', { method: 'HEAD' }),
        fetch('/mediapipe/models/efficientdet_lite0.tflite', { method: 'HEAD' }),
      ]);

      if (wasmResp.ok && modelResp.ok) {
        return {
          available: true,
          detail:
            'WASM runtime and EfficientDet-Lite0 person model ready (GPU with CPU fallback).',
        };
      }

      return {
        available: false,
        detail: 'MediaPipe WASM or model assets returned a non-OK HTTP status.',
      };
    } catch {
      cachedMediaPipeProbe = null;
      return {
        available: false,
        detail: 'Unable to reach MediaPipe WASM/model assets.',
      };
    }
  })();

  return cachedMediaPipeProbe;
}
