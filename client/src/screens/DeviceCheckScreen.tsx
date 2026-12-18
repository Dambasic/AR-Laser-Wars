import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Compass,
  Cpu,
  Globe,
  ShieldCheck,
  VideoOff,
  RefreshCw,
  Volume2,
  ScanEye,
} from 'lucide-react';
import type {
  CameraPermissionStatus,
  DeviceCapabilitySummary,
  WebXrArStatus,
} from '@shared/types';
import { TacticalHeader } from '../components/TacticalHeader';
import { formatPlatformLabel } from '../lib/capabilities';
import { checkBackendHealth } from '../lib/runtimeConfig';
import {
  computeRecommendedPipeline,
  probeMediaPipeAvailability,
  probeWebXrAr,
  queryCameraPermissionHint,
  requestCameraProbe,
  requestMotionOrientationPermission,
  stopMediaStream,
} from '../ar/compatibilityProbe';

interface DeviceCheckScreenProps {
  capabilities: DeviceCapabilitySummary;
  returnLabel: string;
  onBack: () => void;
}

type StatusTone = 'ok' | 'warn' | 'fail' | 'neutral';

interface CheckRowProps {
  label: string;
  value: string;
  detail: string;
  tone: StatusTone;
}

function StatusBadge({ tone, label }: { tone: StatusTone; label: string }) {
  const styles: Record<StatusTone, string> = {
    ok: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300',
    warn: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
    fail: 'border-rose-500/50 bg-rose-500/15 text-rose-300',
    neutral: 'border-slate-700 bg-slate-900 text-slate-300',
  };

  const Icon =
    tone === 'ok'
      ? CheckCircle2
      : tone === 'warn'
        ? AlertTriangle
        : tone === 'fail'
          ? XCircle
          : Cpu;

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold uppercase ${styles[tone]}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function CheckRow({ label, value, detail, tone }: CheckRowProps) {
  return (
    <li className="flex flex-col justify-between gap-2 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4 sm:flex-row sm:items-center">
      <div className="min-w-0">
        <p className="text-sm font-bold text-white">{label}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{detail}</p>
      </div>
      <div className="shrink-0">
        <StatusBadge tone={tone} label={value} />
      </div>
    </li>
  );
}

export function DeviceCheckScreen({
  capabilities,
  returnLabel,
  onBack,
}: DeviceCheckScreenProps) {
  const [webXrStatus, setWebXrStatus] = useState<WebXrArStatus>('checking');
  const [mediaPipeStatus, setMediaPipeStatus] = useState<{
    state: 'checking' | 'available' | 'unavailable';
    detail: string;
  }>({
    state: 'checking',
    detail: 'Checking MediaPipe WASM runtime and local person-detection model...',
  });
  const [backendStatus, setBackendStatus] = useState<{
    state: 'checking' | 'online' | 'offline';
    detail: string;
  }>({
    state: 'checking',
    detail: 'Probing Socket.IO backend /health endpoint...',
  });
  const [cameraPermHint, setCameraPermHint] = useState<
    'granted' | 'denied' | 'prompt' | 'unknown'
  >('unknown');
  const [cameraStatus, setCameraStatus] = useState<CameraPermissionStatus>('idle');
  const [cameraDeviceCount, setCameraDeviceCount] = useState<number>(0);
  const [cameraResolution, setCameraResolution] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [motionStatus, setMotionStatus] = useState<
    'not-required' | 'prompt-required' | 'granted' | 'denied' | 'unsupported'
  >(() => {
    if (!capabilities.hasDeviceOrientation) return 'unsupported';
    return capabilities.requiresMotionPermission
      ? 'prompt-required'
      : 'not-required';
  });

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let active = true;
    void probeWebXrAr(capabilities).then((result) => {
      if (active) setWebXrStatus(result);
    });
    void probeMediaPipeAvailability(capabilities).then((res) => {
      if (!active) return;
      setMediaPipeStatus({
        state: res.available ? 'available' : 'unavailable',
        detail: res.detail,
      });
    });
    void checkBackendHealth().then((res) => {
      if (!active) return;
      setBackendStatus({
        state: res.reachable ? 'online' : 'offline',
        detail: res.reachable
          ? `Server online (${res.activeRooms ?? 0} active rooms, Supabase: ${res.supabaseConfigured ? 'configured' : 'in-memory'}).`
          : res.statusText,
      });
    });
    void queryCameraPermissionHint().then((hint) => {
      if (!active) return;
      setCameraPermHint(hint);
      if (hint === 'denied') {
        setCameraStatus('denied');
      }
    });

    return () => {
      active = false;
      stopMediaStream(streamRef.current);
      streamRef.current = null;
    };
  }, [capabilities]);

  const handleTestCamera = async () => {
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setCameraStatus('requesting');
    setCameraError(null);
    const result = await requestCameraProbe(capabilities);
    setCameraStatus(result.status);
    setCameraDeviceCount(result.deviceCount);
    setCameraResolution(result.resolutionLabel);
    setCameraError(result.errorDetail);

    if (result.stream) {
      streamRef.current = result.stream;
      if (videoRef.current) {
        videoRef.current.srcObject = result.stream;
        try {
          await videoRef.current.play();
        } catch {
          // Safari/Chrome autoplay with muted+playsInline usually succeeds; ignore benign race
        }
      }
    }
  };

  const handleStopCamera = () => {
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraStatus('idle');
    setCameraResolution(null);
  };

  const handleRequestMotion = async () => {
    const result = await requestMotionOrientationPermission(capabilities);
    setMotionStatus(result);
  };

  const pipeline = computeRecommendedPipeline(
    capabilities,
    cameraStatus,
    webXrStatus,
  );

  const pipelineLabelMap: Record<typeof pipeline, { title: string; desc: string; tone: StatusTone }> = {
    'webxr-plus-camera': {
      title: 'Android WebXR + getUserMedia() Fallback Ready',
      desc: 'WebXR immersive-ar is reported available on this browser, with getUserMedia() camera + MediaPipe available as a fallback.',
      tone: 'ok',
    },
    'camera-imu-mediapipe': {
      title: 'Browser AR Mode: getUserMedia() Camera + IMU + MediaPipe',
      desc: 'Uses rear getUserMedia() camera video, Three.js overlay, orientation sensors, and planned MediaPipe person detection. Compatible with iPhone Safari & Android Chrome.',
      tone: cameraStatus === 'granted' ? 'ok' : 'warn',
    },
    'desktop-preview': {
      title: 'Desktop Development Mode',
      desc: 'Full WebGL2/Three.js & webcam testing supported for development; real-space play targets iPhone Safari & Android Chrome.',
      tone: 'neutral',
    },
    blocked: {
      title: 'Action Required Before AR Launch',
      desc: 'HTTPS secure context, WebGL, or camera permission is missing/blocked. Review the checks below.',
      tone: 'fail',
    },
  };

  const pipelineInfo = pipelineLabelMap[pipeline];

  const getCameraBadge = (): { label: string; tone: StatusTone } => {
    switch (cameraStatus) {
      case 'granted':
        return { label: 'Granted (Live)', tone: 'ok' };
      case 'requesting':
        return { label: 'Requesting...', tone: 'warn' };
      case 'denied':
        return { label: 'Permission Denied', tone: 'fail' };
      case 'no-camera':
        return { label: 'No Camera Found', tone: 'fail' };
      case 'insecure-context':
        return { label: 'HTTPS Required', tone: 'fail' };
      case 'error':
        return { label: 'Probe Error', tone: 'fail' };
      default:
        if (cameraPermHint === 'granted') {
          return { label: 'Permitted (Tap Test)', tone: 'ok' };
        }
        if (cameraPermHint === 'denied') {
          return { label: 'Blocked in Browser', tone: 'fail' };
        }
        return { label: 'Not Tested Yet', tone: 'warn' };
    }
  };

  const cameraBadge = getCameraBadge();

  const getWebXrBadge = (): { label: string; tone: StatusTone; detail: string } => {
    switch (webXrStatus) {
      case 'checking':
        return {
          label: 'Probing...',
          tone: 'neutral',
          detail: 'Checking navigator.xr.isSessionSupported("immersive-ar")...',
        };
      case 'supported':
        return {
          label: 'Supported',
          tone: 'ok',
          detail:
            'navigator.xr reported immersive-ar support on this device/browser.',
        };
      case 'unsupported-ios':
        return {
          label: 'Unsupported on iPhone Safari',
          tone: 'warn',
          detail:
            'iPhone Safari does not support WebXR immersive-ar. AR Laser Wars uses getUserMedia() camera + Three.js + IMU + MediaPipe instead (never claiming iOS WebXR).',
        };
      default:
        return {
          label: 'Unavailable (Use Camera)',
          tone: 'warn',
          detail:
            'WebXR immersive-ar is not available here. Game uses getUserMedia() camera + Three.js + MediaPipe fallback.',
        };
    }
  };

  const webXrInfo = getWebXrBadge();

  return (
    <div className="flex min-h-dvh flex-col">
      <TacticalHeader
        capabilities={capabilities}
        onBack={onBack}
        backLabel={returnLabel}
        phaseBadge="DEVICE & AR DIAGNOSTICS"
      />

      <main className="safe-x safe-bottom mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 py-4 animate-screen-enter">
        {/* Top Summary Banner */}
        <section className="hud-panel rounded-3xl p-5 sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-cyan-300 uppercase">
                Website-Only Compatibility Probe
              </p>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                Device &amp; AR Readiness Check
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                Verifies getUserMedia() camera permission, browser APIs, and honest AR
                capabilities for {formatPlatformLabel(capabilities.userAgentPlatform)}.
              </p>
            </div>
            <StatusBadge tone={pipelineInfo.tone} label={pipelineInfo.tone === 'ok' ? 'Ready' : pipelineInfo.tone === 'fail' ? 'Blocked' : 'Check Required'} />
          </div>

          <div
            role="status"
            aria-live="polite"
            className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/80 p-4"
          >
            <p className="font-mono text-xs font-bold text-cyan-200 uppercase">
              {pipelineInfo.title}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {pipelineInfo.desc}
            </p>
          </div>
        </section>

        {/* Camera Permission & Live WebRTC Feed Test */}
        <section
          aria-label="Camera permission test"
          className="hud-panel rounded-3xl p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-2.5">
              <Camera className="h-5 w-5 text-cyan-300" aria-hidden="true" />
              <div>
                <h2 className="text-lg font-bold text-white">
                  1. Browser Camera Permission &amp; Stream (getUserMedia)
                </h2>
                <p className="text-xs text-slate-400">
                  Requests rear camera (`facingMode: environment`) via navigator.mediaDevices.getUserMedia().
                </p>
              </div>
            </div>
            <StatusBadge tone={cameraBadge.tone} label={cameraBadge.label} />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Aspect-locked Video Preview (prevents CLS) */}
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className={`h-full w-full object-cover ${
                  cameraStatus === 'granted' ? 'block' : 'hidden'
                }`}
              />
              {cameraStatus !== 'granted' ? (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center">
                  <VideoOff className="h-8 w-8 text-slate-600" aria-hidden="true" />
                  <p className="font-mono text-xs font-semibold text-slate-400 uppercase">
                    Camera Preview Inactive
                  </p>
                  <p className="max-w-xs text-xs text-slate-500">
                    Tap &ldquo;Test Camera Permission&rdquo; to verify live
                    camera video feed via getUserMedia().
                  </p>
                </div>
              ) : (
                <div className="pointer-events-none absolute right-2.5 bottom-2.5 rounded-lg border border-emerald-400/40 bg-slate-950/80 px-2.5 py-1 font-mono text-[10px] text-emerald-300">
                  {cameraResolution ?? 'Live Stream'}
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between gap-4">
              <div className="space-y-2.5 rounded-2xl border border-slate-800/90 bg-slate-950/70 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Detected Video Inputs</span>
                  <span className="font-mono font-bold text-slate-200">
                    {cameraDeviceCount > 0 ? `${cameraDeviceCount} camera(s)` : 'Pending test'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Stream Resolution</span>
                  <span className="font-mono font-bold text-cyan-200">
                    {cameraResolution ?? '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">iOS Safari Inline Video</span>
                  <span className="font-mono font-bold text-emerald-300">
                    playsInline + muted
                  </span>
                </div>
              </div>

              {cameraError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
                >
                  {cameraError}
                </p>
              ) : null}

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleTestCamera}
                  disabled={cameraStatus === 'requesting'}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-cyan-300/60 bg-gradient-to-r from-cyan-500 to-sky-500 px-4 py-2.5 text-sm font-extrabold text-slate-950 transition hover:brightness-110 disabled:opacity-60 glow-blue"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${cameraStatus === 'requesting' ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>
                    {cameraStatus === 'granted'
                      ? 'Retest Camera'
                      : 'Test Camera Permission'}
                  </span>
                </button>
                {cameraStatus === 'granted' ? (
                  <button
                    type="button"
                    onClick={handleStopCamera}
                    className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:border-rose-400/60 hover:text-rose-200"
                  >
                    Stop Stream
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        {/* Browser Support Matrix */}
        <section
          aria-label="Browser support checks"
          className="hud-panel rounded-3xl p-5 sm:p-6"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-800 pb-4">
            <Globe className="h-5 w-5 text-cyan-300" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-bold text-white">
                2. Browser Support &amp; Runtime APIs
              </h2>
              <p className="text-xs text-slate-400">
                Required capabilities for Three.js, WebRTC, and MediaPipe in mobile browsers.
              </p>
            </div>
          </div>

          <ul className="mt-4 space-y-2.5">
            <CheckRow
              label="HTTPS / Secure Context"
              value={capabilities.isSecureContext ? 'Verified' : 'Insecure HTTP'}
              detail={
                capabilities.isSecureContext
                  ? 'window.isSecureContext is true. Camera and sensor APIs are permitted.'
                  : 'Camera access requires HTTPS on mobile devices (or localhost during dev).'
              }
              tone={capabilities.isSecureContext ? 'ok' : 'fail'}
            />
            <CheckRow
              label="Three.js Graphics (WebGL2 / WebGL)"
              value={
                capabilities.hasWebGL2
                  ? 'WebGL2 Ready'
                  : capabilities.hasWebGL
                    ? 'WebGL1 Fallback'
                    : 'Unsupported'
              }
              detail={
                capabilities.hasWebGL2
                  ? 'Hardware-accelerated WebGL2 context available for 3D laser blaster rendering.'
                  : capabilities.hasWebGL
                    ? 'WebGL1 detected; Three.js runs with reduced shader capabilities.'
                    : 'No WebGL context available in this browser.'
              }
              tone={capabilities.hasWebGL2 ? 'ok' : capabilities.hasWebGL ? 'warn' : 'fail'}
            />
            <CheckRow
              label="WebAssembly (MediaPipe Runtime)"
              value={capabilities.hasWasm ? 'Supported' : 'Unavailable'}
              detail={
                capabilities.hasWasm
                  ? 'WASM runtime detected for browser-based MediaPipe person detection.'
                  : 'WebAssembly unavailable; MediaPipe person detection cannot run.'
              }
              tone={capabilities.hasWasm ? 'ok' : 'fail'}
            />
            <CheckRow
              label="MediaPipe Tasks Vision (Person Detection)"
              value={
                mediaPipeStatus.state === 'checking'
                  ? 'Checking...'
                  : mediaPipeStatus.state === 'available'
                    ? 'Available'
                    : 'Unavailable'
              }
              detail={mediaPipeStatus.detail}
              tone={
                mediaPipeStatus.state === 'available'
                  ? 'ok'
                  : mediaPipeStatus.state === 'checking'
                    ? 'neutral'
                    : 'fail'
              }
            />
            <CheckRow
              label="WebAudio SFX Engine"
              value={capabilities.hasWebAudio ? 'Supported' : 'Unavailable'}
              detail="Synthesized laser blaster & hit feedback audio without external asset lag."
              tone={capabilities.hasWebAudio ? 'ok' : 'warn'}
            />
            <CheckRow
              label="Multiplayer Server (/health)"
              value={
                backendStatus.state === 'checking'
                  ? 'Probing...'
                  : backendStatus.state === 'online'
                    ? 'Online'
                    : 'Unreachable'
              }
              detail={backendStatus.detail}
              tone={
                backendStatus.state === 'online'
                  ? 'ok'
                  : backendStatus.state === 'checking'
                    ? 'neutral'
                    : 'warn'
              }
            />
          </ul>
        </section>

        {/* AR Capabilities & Honest Tracking Status */}
        <section
          aria-label="AR capabilities"
          className="hud-panel rounded-3xl p-5 sm:p-6"
        >
          <div className="flex items-center gap-2.5 border-b border-slate-800 pb-4">
            <ScanEye className="h-5 w-5 text-rose-300" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-bold text-white">
                3. Available AR Capabilities &amp; Sensors
              </h2>
              <p className="text-xs text-slate-400">
                Honest feature detection — no unsupported WebXR claims or fake tracking.
              </p>
            </div>
          </div>

          <ul className="mt-4 space-y-2.5">
            <CheckRow
              label="WebXR Immersive AR (navigator.xr)"
              value={webXrInfo.label}
              detail={webXrInfo.detail}
              tone={webXrInfo.tone}
            />

            <li className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-bold text-white">
                  <Compass className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                  <span>Device Orientation / Gyroscope Sensors</span>
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                  {motionStatus === 'prompt-required'
                    ? 'iOS Safari requires an explicit user tap to unlock DeviceOrientationEvent.'
                    : motionStatus === 'granted'
                      ? 'Orientation sensor permission granted for aiming continuity.'
                      : motionStatus === 'denied'
                        ? 'Orientation permission denied; touch-aim fallback will be used.'
                        : motionStatus === 'not-required'
                          ? 'DeviceOrientationEvent API exposed without an iOS permission prompt.'
                          : 'No orientation sensor API detected (desktop or restricted browser).'}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {motionStatus === 'prompt-required' ? (
                  <button
                    type="button"
                    onClick={handleRequestMotion}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3.5 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Enable Motion Sensors</span>
                  </button>
                ) : (
                  <StatusBadge
                    tone={
                      motionStatus === 'granted' || motionStatus === 'not-required'
                        ? 'ok'
                        : motionStatus === 'denied'
                          ? 'warn'
                          : 'neutral'
                    }
                    label={
                      motionStatus === 'granted'
                        ? 'Granted'
                        : motionStatus === 'not-required'
                          ? 'Available'
                          : motionStatus === 'denied'
                            ? 'Denied (Fallback)'
                            : 'Not Exposed'
                    }
                  />
                )}
              </div>
            </li>

            <CheckRow
              label="Motion Sensor Hardware (DeviceMotionEvent)"
              value={capabilities.hasDeviceMotion ? 'Exposed' : 'Unavailable'}
              detail={
                capabilities.hasDeviceMotion
                  ? 'DeviceMotionEvent API present (iOS Safari requires user permission alongside DeviceOrientation).'
                  : 'No DeviceMotionEvent sensor exposed in this browser (expected on most desktops).'
              }
              tone={capabilities.hasDeviceMotion ? 'ok' : 'neutral'}
            />

            <CheckRow
              label="Markerless 3D SLAM / Shared World Coordinates"
              value="Not Supported (2D Only)"
              detail="Phase 3 runs 2D MediaPipe person detection + 2D Web Worker optical flow. Accurate 3D world coordinates & cross-device SLAM are NOT available in browser-only Safari/Chrome without WebXR."
              tone="warn"
            />
          </ul>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4">
            <p className="flex items-center gap-2 text-xs text-slate-400">
              <Volume2 className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              <span>
                Website-only architecture • Zero native app installation required.
              </span>
            </p>
            <button
              type="button"
              onClick={onBack}
              className="min-h-[48px] rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-100 transition hover:border-cyan-400/60"
            >
              {returnLabel}
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
