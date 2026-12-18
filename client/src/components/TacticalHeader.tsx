import { ArrowLeft, Crosshair, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { DeviceCapabilitySummary } from '@shared/types';
import { formatPlatformLabel } from '../lib/capabilities';

interface TacticalHeaderProps {
  capabilities: DeviceCapabilitySummary;
  onBack?: () => void;
  backLabel?: string;
  phaseBadge?: string;
}

export function TacticalHeader({
  capabilities,
  onBack,
  backLabel = 'Back to menu',
  phaseBadge = 'PHASE 1 • UI & LOBBY',
}: TacticalHeaderProps) {
  const arPrecheckReady =
    capabilities.isSecureContext &&
    capabilities.hasCameraApi &&
    capabilities.hasWebGL2;

  return (
    <header className="safe-top safe-x mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 py-3">
      <div className="flex items-center gap-3">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700/80 bg-slate-900/80 px-3.5 py-2 text-sm font-semibold text-slate-200 transition hover:border-cyan-400/60 hover:text-cyan-200 active:scale-[0.98]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{backLabel}</span>
          </button>
        ) : (
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/40 bg-cyan-500/10 text-cyan-300 glow-blue">
              <Crosshair className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-mono text-[11px] font-semibold tracking-[0.22em] text-cyan-300 uppercase">
                AR Laser Wars
              </p>
              <p className="font-mono text-[10px] tracking-[0.16em] text-slate-400 uppercase">
                {phaseBadge}
              </p>
            </div>
          </div>
        )}
      </div>

      <div
        className="inline-flex items-center gap-2 rounded-full border border-slate-700/70 bg-slate-900/75 px-3 py-1.5 text-xs font-medium text-slate-300"
        title="Browser feature detection summary (no camera permission requested yet)"
      >
        {arPrecheckReady ? (
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
        ) : (
          <AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
        )}
        <span className="font-mono text-[11px]">
          {formatPlatformLabel(capabilities.userAgentPlatform)}
        </span>
        <span className="text-slate-600" aria-hidden="true">
          •
        </span>
        <span
          className={
            arPrecheckReady
              ? 'font-mono text-[11px] text-emerald-300'
              : 'font-mono text-[11px] text-amber-300'
          }
        >
          {arPrecheckReady ? 'WebGL2 + Cam API' : 'Fallback Ready'}
        </span>
      </div>
    </header>
  );
}
