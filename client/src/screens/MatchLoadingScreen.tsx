import { Crosshair, Shield, Swords } from 'lucide-react';
import type { RoomState } from '@shared/types';
import { getModeLabel } from '../lib/roomUtils';

interface MatchLoadingScreenProps {
  room: RoomState;
  countdownSeconds: number;
}

export function MatchLoadingScreen({
  room,
  countdownSeconds,
}: MatchLoadingScreenProps) {
  return (
    <div className="safe-top safe-bottom safe-x flex min-h-dvh flex-col items-center justify-center p-4 animate-screen-enter">
      <div className="hud-panel w-full max-w-lg rounded-3xl p-6 text-center sm:p-8">
        <div className="mx-auto inline-flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-400/50 bg-cyan-500/15 text-cyan-300 glow-blue">
          <Crosshair className="h-8 w-8 animate-spin" aria-hidden="true" />
        </div>

        <p className="mt-4 font-mono text-xs font-semibold tracking-[0.22em] text-cyan-300 uppercase">
          Room {room.code} • Synchronizing Match
        </p>
        <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
          Deploying to Arena...
        </h1>
        <p className="mt-2 text-sm text-slate-300">
          {getModeLabel(room.config.mode)} • {room.players.length} Operators •{' '}
          {room.config.durationMinutes} min / {room.config.scoreLimit} pts
        </p>

        <div className="mt-5 flex items-center justify-center gap-2 font-mono text-xs text-slate-400">
          {room.config.mode === 'tdm' ? (
            <Shield className="h-4 w-4 text-cyan-300" aria-hidden="true" />
          ) : (
            <Swords className="h-4 w-4 text-rose-300" aria-hidden="true" />
          )}
          <span>Server clock starts in ~{countdownSeconds}s</span>
        </div>

        <div className="mt-5 h-2 w-full overflow-hidden rounded-full border border-slate-800 bg-slate-950">
          <div className="h-full w-2/3 animate-pulse rounded-full bg-gradient-to-r from-cyan-400 to-rose-400" />
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2 text-left">
          {room.players.map((p) => (
            <div
              key={p.id}
              className={`rounded-xl border px-3 py-2 font-mono text-xs ${
                p.team === 'bravo'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-100'
                  : 'border-cyan-400/40 bg-cyan-500/10 text-cyan-100'
              }`}
            >
              <p className="truncate font-bold">{p.callsign}</p>
              <p className="text-[10px] text-slate-400 uppercase">
                {p.team === 'bravo'
                  ? 'Team Red'
                  : p.team === 'alpha'
                    ? 'Team Blue'
                    : 'Solo'}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
