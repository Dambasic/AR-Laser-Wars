import { useState } from 'react';
import {
  Crosshair,
  Plus,
  LogIn,
  ScanEye,
  Layers,
  Smartphone,
  Users,
  Zap,
  CheckCircle2,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import type { DeviceCapabilitySummary } from '@shared/types';
import { TacticalHeader } from '../components/TacticalHeader';
import { HudDialog } from '../components/HudDialog';

interface MainMenuScreenProps {
  callsign: string;
  capabilities: DeviceCapabilitySummary;
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onOpenDeviceCheck: () => void;
}

export function MainMenuScreen({
  callsign,
  capabilities,
  onCreateRoom,
  onJoinRoom,
  onOpenDeviceCheck,
}: MainMenuScreenProps) {
  const [activeDialog, setActiveDialog] = useState<'guide' | 'roadmap' | null>(
    null,
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <TacticalHeader capabilities={capabilities} />

      <main className="safe-x safe-bottom mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-6 py-4 animate-screen-enter">
        {/* Hero Card */}
        <section className="hud-panel relative overflow-hidden rounded-3xl p-6 sm:p-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-cyan-500/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-rose-500/15 blur-3xl"
          />

          <div className="relative flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/10 px-3 py-1 font-mono text-[11px] font-semibold tracking-[0.16em] text-cyan-200 uppercase">
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                Browser AR • No App Install
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-3 py-1 font-mono text-[11px] font-semibold tracking-[0.16em] text-rose-200 uppercase">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                Up to 8 Players
              </span>
            </div>

            <div>
              <h1 className="text-4xl font-black tracking-tight text-white sm:text-5xl md:text-6xl">
                AR{' '}
                <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-cyan-200 bg-clip-text text-transparent">
                  LASER
                </span>{' '}
                <span className="bg-gradient-to-r from-rose-400 via-red-500 to-rose-300 bg-clip-text text-transparent">
                  WARS
                </span>
              </h1>
              <p className="mt-3 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Turn any shared room, backyard, or warehouse into a live multiplayer
                laser arena directly in your mobile browser—no app download
                required. Battle up to 8 players in Free-For-All or Team Deathmatch.
              </p>
            </div>

            {/* Operator & Quick Specs Strip */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3">
                <p className="font-mono text-[11px] tracking-[0.16em] text-slate-400 uppercase">
                  Active Operator
                </p>
                <p className="mt-1 truncate font-mono text-base font-bold text-cyan-200">
                  {callsign || 'CALLSIGN UNSET'}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3">
                <p className="font-mono text-[11px] tracking-[0.16em] text-slate-400 uppercase">
                  Game Modes
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-100">
                  FFA &amp; 4v4 Team Deathmatch
                </p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3">
                <p className="font-mono text-[11px] tracking-[0.16em] text-slate-400 uppercase">
                  Target Platforms
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-100">
                  iPhone Safari &amp; Android Chrome
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Primary Action Cards */}
        <section aria-label="Match actions" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={onCreateRoom}
            className="group relative flex min-h-[88px] w-full items-center justify-between gap-4 rounded-2xl border border-cyan-400/50 bg-gradient-to-br from-cyan-500/20 via-sky-500/10 to-slate-950 px-6 py-5 text-left transition hover:border-cyan-300 hover:from-cyan-500/30 active:scale-[0.99] glow-blue"
          >
            <div>
              <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-cyan-300 uppercase">
                Host Squad
              </p>
              <p className="mt-1 text-xl font-extrabold tracking-tight text-white">
                Create Room
              </p>
              <p className="mt-0.5 text-sm text-slate-300">
                Configure FFA or TDM &amp; generate a private 6-digit code
              </p>
            </div>
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-cyan-300/40 bg-cyan-400/15 text-cyan-200 transition group-hover:scale-105">
              <Plus className="h-6 w-6" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={onJoinRoom}
            className="group relative flex min-h-[88px] w-full items-center justify-between gap-4 rounded-2xl border border-rose-500/50 bg-gradient-to-br from-rose-500/20 via-red-500/10 to-slate-950 px-6 py-5 text-left transition hover:border-rose-400 hover:from-rose-500/30 active:scale-[0.99] glow-red"
          >
            <div>
              <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-rose-300 uppercase">
                Enter Match
              </p>
              <p className="mt-1 text-xl font-extrabold tracking-tight text-white">
                Join Room
              </p>
              <p className="mt-0.5 text-sm text-slate-300">
                Join an existing private lobby using a 6-character code
              </p>
            </div>
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-rose-400/40 bg-rose-500/15 text-rose-200 transition group-hover:scale-105">
              <LogIn className="h-6 w-6" aria-hidden="true" />
            </span>
          </button>
        </section>

        {/* Secondary Info / Compatibility Actions */}
        <section
          aria-label="Device checks and game info"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          <button
            type="button"
            onClick={onOpenDeviceCheck}
            className="flex min-h-[54px] items-center justify-between gap-3 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 px-5 py-3.5 text-left text-sm font-semibold text-emerald-100 transition hover:border-emerald-300/70 hover:bg-emerald-500/15"
          >
            <span className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-300" aria-hidden="true" />
              <span>Device &amp; AR Check</span>
            </span>
            <span className="font-mono text-xs text-emerald-300">TEST</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveDialog('guide')}
            className="flex min-h-[54px] items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 px-5 py-3.5 text-left text-sm font-semibold text-slate-200 transition hover:border-cyan-400/40 hover:text-white"
          >
            <span className="flex items-center gap-3">
              <ScanEye className="h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />
              <span>How Browser AR Works</span>
            </span>
            <span className="font-mono text-xs text-slate-400">BRIEF</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveDialog('roadmap')}
            className="flex min-h-[54px] items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/75 px-5 py-3.5 text-left text-sm font-semibold text-slate-200 transition hover:border-rose-400/40 hover:text-white"
          >
            <span className="flex items-center gap-3">
              <Layers className="h-5 w-5 shrink-0 text-rose-300" aria-hidden="true" />
              <span>Build Roadmap</span>
            </span>
            <span className="font-mono text-xs text-cyan-300">PHASE 4/4</span>
          </button>
        </section>
      </main>

      {/* Dialog: Browser AR Brief */}
      <HudDialog
        open={activeDialog === 'guide'}
        onClose={() => setActiveDialog(null)}
        title="Website-Only Browser AR Architecture"
        subtitle="Field Operations"
        accent="blue"
      >
        <div className="space-y-4">
          <p className="leading-relaxed text-slate-300">
            AR Laser Wars runs 100% inside mobile and desktop browsers using
            getUserMedia() camera video, Three.js, and modular vision/sensor
            pipelines—no native app install required.
          </p>
          <ol className="space-y-3">
            <li className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <p className="font-mono text-xs font-bold text-cyan-300 uppercase">
                1. Private Lobby (Max 8)
              </p>
              <p className="mt-1 text-slate-300">
                Create or join a private 6-character room code for Free-For-All
                or 4v4 Team Deathmatch.
              </p>
            </li>
            <li className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <p className="font-mono text-xs font-bold text-cyan-300 uppercase">
                2. Device &amp; Camera Readiness
              </p>
              <p className="mt-1 text-slate-300">
                Verifies getUserMedia() camera permission, WebGL2, WASM,
                orientation sensors, and honest WebXR support (using camera +
                IMU + MediaPipe on iPhone Safari).
              </p>
            </li>
            <li className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <p className="font-mono text-xs font-bold text-rose-300 uppercase">
                3. Three.js Blaster &amp; MediaPipe Detection (Phase 2–3)
              </p>
              <p className="mt-1 text-slate-300">
                Virtual 3D laser blaster overlay, MediaPipe person detection,
                and real-time Socket.IO hit/ammo/health sync.
              </p>
            </li>
          </ol>
        </div>
      </HudDialog>

      {/* Dialog: Build Roadmap */}
      <HudDialog
        open={activeDialog === 'roadmap'}
        onClose={() => setActiveDialog(null)}
        title="Phased Development Status"
        subtitle="Website-Only Roadmap"
        accent="red"
      >
        <ul className="space-y-3">
          <li className="flex items-start gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
            <div>
              <p className="font-semibold text-white">
                Phase 1: UI Foundation, 8-Slot Lobby &amp; Device Check (Active)
              </p>
              <p className="mt-0.5 text-xs text-slate-300">
                Home page, Create/Join room flows, 8-player lobby, modular AR/net
                contracts, and live Camera + Browser + AR compatibility diagnostics.
              </p>
            </div>
          </li>
          <li className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <Crosshair className="mt-0.5 h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />
            <div>
              <p className="font-semibold text-slate-100">
                Phase 2: Three.js Blaster HUD, Camera Feed &amp; Shooting (Active)
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                First-person 3D laser blaster over live getUserMedia() camera,
                touch fire/reload controls, and dummy test target.
              </p>
            </div>
          </li>
          <li className="flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <Zap className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" aria-hidden="true" />
            <div>
              <p className="font-semibold text-slate-100">
                Phase 3: Node.js + Socket.IO Real-Time Multiplayer
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                Live private room sync, 8-player combat state, health, ammo, and
                team/FFA scoring.
              </p>
            </div>
          </li>
          <li className="flex items-start gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
            <div>
              <p className="font-semibold text-white">
                Phase 4: Socket.IO Multiplayer &amp; Supabase Persistence (Active)
              </p>
              <p className="mt-0.5 text-xs text-slate-300">
                Real-time 8-player private rooms, server-authoritative combat &amp;
                scoring, match results, and Supabase schema integration.
              </p>
            </div>
          </li>
        </ul>
      </HudDialog>
    </div>
  );
}
