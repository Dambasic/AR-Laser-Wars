import type { DeviceCapabilitySummary } from '@shared/types';

/**
 * Synchronous, non-intrusive browser capability probe.
 * Does NOT request camera or motion permissions; only inspects API presence.
 */
export function detectDeviceCapabilities(): DeviceCapabilitySummary {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isSecureContext: false,
      hasCameraApi: false,
      hasWebGL: false,
      hasWebGL2: false,
      hasWasm: false,
      hasWebAudio: false,
      hasDeviceOrientation: false,
      hasDeviceMotion: false,
      requiresMotionPermission: false,
      userAgentPlatform: 'other',
    };
  }

  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);

  let userAgentPlatform: DeviceCapabilitySummary['userAgentPlatform'] = 'desktop';
  if (isIOS) {
    userAgentPlatform = 'ios-safari';
  } else if (isAndroid) {
    userAgentPlatform = 'android-chrome';
  }

  let hasWebGL = false;
  let hasWebGL2 = false;
  try {
    const canvas = document.createElement('canvas');
    hasWebGL2 = Boolean(
      window.WebGL2RenderingContext && canvas.getContext('webgl2'),
    );
    hasWebGL =
      hasWebGL2 ||
      Boolean(
        window.WebGLRenderingContext &&
          (canvas.getContext('webgl') || canvas.getContext('experimental-webgl')),
      );
  } catch {
    hasWebGL = false;
    hasWebGL2 = false;
  }

  const DeviceOrientationCtor = (
    window as unknown as {
      DeviceOrientationEvent?: {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
    }
  ).DeviceOrientationEvent;

  const hasDeviceOrientation = Boolean(DeviceOrientationCtor);
  const hasDeviceMotion = 'DeviceMotionEvent' in window;
  const requiresMotionPermission =
    typeof DeviceOrientationCtor?.requestPermission === 'function';

  const hasWebAudio = Boolean(
    window.AudioContext ||
      (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext,
  );

  return {
    isSecureContext: Boolean(window.isSecureContext),
    hasCameraApi: Boolean(navigator.mediaDevices?.getUserMedia),
    hasWebGL,
    hasWebGL2,
    hasWasm: typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function',
    hasWebAudio,
    hasDeviceOrientation,
    hasDeviceMotion,
    requiresMotionPermission,
    userAgentPlatform,
  };
}

export function formatPlatformLabel(
  platform: DeviceCapabilitySummary['userAgentPlatform'],
): string {
  switch (platform) {
    case 'ios-safari':
      return 'iPhone / iPad Safari';
    case 'android-chrome':
      return 'Android Chrome';
    case 'desktop':
      return 'Desktop Browser';
    default:
      return 'Mobile Web';
  }
}
