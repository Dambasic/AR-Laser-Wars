import type { DeviceCapabilitySummary, WebXrArStatus } from '@shared/types';
import type { TrackingDebugSnapshot } from '../ar/types';

interface TrackingDebugPanelProps {
  debug: TrackingDebugSnapshot;
  capabilities: DeviceCapabilitySummary;
  webXrStatus: WebXrArStatus;
  showOverlays: boolean;
  showDummyTarget: boolean;
  onToggleOverlays: () => void;
  onToggleDummyTarget: () => void;
}

export function TrackingDebugPanel({
  debug,
  capabilities,
  webXrStatus,
  showOverlays,
  showDummyTarget,
  onToggleOverlays,
  onToggleDummyTarget,
}: TrackingDebugPanelProps) {
  const qualityColor =
    debug.trackingQuality === 'good'
      ? 'text-emerald-300 border-emerald-400/50 bg-emerald-500/15'
      : debug.trackingQuality === 'fair'
        ? 'text-cyan-200 border-cyan-400/50 bg-cyan-500/15'
        : debug.trackingQuality === 'low'
          ? 'text-amber-200 border-amber-400/50 bg-amber-500/15'
          : 'text-slate-400 border-slate-700 bg-slate-900';

  const motionLabelMap: Record<typeof debug.motionEstimate.status, string> = {
    'active-flow-and-imu': '2D Optical Flow + IMU',
    'active-flow-only': '2D Optical Flow Only',
    'active-imu-only': 'IMU Sensors Only',
    'insufficient-features': 'Insufficient Texture',
    unavailable: 'Motion Unavailable',
    inactive: 'Inactive',
  };

  return (
    <aside
      aria-label="Tracking debug diagnostics"
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto w-[min(92vw,23rem)] rounded-2xl border border-cyan-400/35 bg-slate-950/88 p-3.5 text-[11px] text-slate-200 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
        <span className="font-mono text-[10px] font-bold tracking-[0.16em] text-cyan-300 uppercase">
          Tracking Telemetry (2D)
        </span>
        <span
          className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${qualityColor}`}
        >
          Quality: {debug.trackingQuality}
        </span>
      </div>

      <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono">
        <div>
          <dt className="text-[10px] text-slate-500 uppercase">Camera</dt>
          <dd className="truncate font-semibold text-slate-100">
            {debug.cameraStatus}
          </dd>
        </div>

        <div>
          <dt className="text-[10px] text-slate-500 uppercase">Person Detector</dt>
          <dd className="truncate font-semibold text-cyan-200">
            {debug.detectionStatus.toUpperCase()}
            {debug.detectionBackend !== 'none' ? ` (${debug.detectionBackend})` : ''}
          </dd>
        </div>

        <div>
          <dt className="text-[10px] text-slate-500 uppercase">People Detected</dt>
          <dd className="font-semibold text-white tabular-nums">
            {debug.detectedCount} ({debug.detectionFps} FPS /{' '}
            {debug.inferenceMs > 0 ? `${Math.round(debug.inferenceMs)}ms` : '—'})
          </dd>
        </div>

        <div>
          <dt className="text-[10px] text-slate-500 uppercase">Confidence</dt>
          <dd className="font-semibold text-emerald-300 tabular-nums">
            {debug.topConfidence > 0
              ? `${Math.round(debug.topConfidence * 100)}%`
              : '—'}
          </dd>
        </div>

        <div>
          <dt className="text-[10px] text-slate-500 uppercase">Tracking Status</dt>
          <dd className="font-semibold text-amber-200 uppercase">
            {debug.trackingStatus}
          </dd>
        </div>

        <div>
          <dt className="text-[10px] text-slate-500 uppercase">Camera Motion</dt>
          <dd className="truncate font-semibold text-slate-200">
            {motionLabelMap[debug.motionEstimate.status]}
          </dd>
        </div>

        <div className="col-span-2">
          <dt className="text-[10px] text-slate-500 uppercase">
            2D Flow / Features / IMU
          </dt>
          <dd className="text-slate-300 tabular-nums">
            dx {debug.motionEstimate.flowDx.toFixed(3)}, dy{' '}
            {debug.motionEstimate.flowDy.toFixed(3)} • {debug.motionEstimate.featureCount} pts
            {debug.motionEstimate.imuAlphaDeg !== null
              ? ` • α${Math.round(debug.motionEstimate.imuAlphaDeg)}°`
              : ' • IMU off'}
          </dd>
        </div>

        <div className="col-span-2">
          <dt className="text-[10px] text-slate-500 uppercase">Capabilities</dt>
          <dd className="text-[10px] text-slate-400">
            WebGL2:{capabilities.hasWebGL2 ? 'Y' : 'N'} • WASM:
            {capabilities.hasWasm ? 'Y' : 'N'} • WebXR:
            {webXrStatus === 'supported' ? 'Y' : 'N'} • Orient:
            {capabilities.hasDeviceOrientation ? 'Y' : 'N'} • Motion:
            {capabilities.hasDeviceMotion ? 'Y' : 'N'}
          </dd>
        </div>
      </dl>

      {debug.detectionError ? (
        <p className="mt-2 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-[10px] text-rose-200">
          {debug.detectionError}
        </p>
      ) : null}

      <p className="mt-2 rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[10px] leading-snug text-amber-200">
        Honest Scope: 2D screen-space detections &amp; 2D flow only. 3D world SLAM
        and cross-device shared coordinates are not active.
      </p>

      <div className="mt-2.5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onToggleOverlays}
          className="min-h-[38px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[10px] font-bold text-cyan-200 uppercase hover:border-cyan-400/60"
        >
          Overlays: {showOverlays ? 'Shown' : 'Hidden'}
        </button>
        <button
          type="button"
          onClick={onToggleDummyTarget}
          className="min-h-[38px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[10px] font-bold text-rose-200 uppercase hover:border-rose-400/60"
        >
          Dummy Target: {showDummyTarget ? 'On' : 'Off'}
        </button>
      </div>
    </aside>
  );
}
