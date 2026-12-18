import { useState } from 'react';
import {
  Activity,
  Crosshair,
  Eye,
  EyeOff,
  Flag,
  LogOut,
  RotateCw,
  Shield,
  Target,
  Trophy,
  Video,
  VideoOff,
  WifiOff,
  Zap,
} from 'lucide-react';
import type {
  DeviceCapabilitySummary,
  KillFeedEntry,
  MatchState,
  TeamId,
  WebXrArStatus,
} from '@shared/types';
import type { CombatHudSnapshot } from '../game/ShootingController';
import type { TrackingDebugSnapshot } from '../ar/types';
import type { SocketConnectionState } from '../net/socketClient';
import { TrackingDebugPanel } from './TrackingDebugPanel';

interface GameHUDProps {
  callsign: string;
  team: TeamId;
  roomCode: string;
  remainingSeconds: number;
  cameraActive: boolean;
  cameraResolution: string | null;
  combat: CombatHudSnapshot;
  trackingDebug: TrackingDebugSnapshot;
  capabilities: DeviceCapabilitySummary;
  webXrStatus: WebXrArStatus;
  showOverlays: boolean;
  showDebugPanel: boolean;
  showDummyTarget: boolean;
  // Multiplayer props (null in offline practice)
  match: MatchState | null;
  localPlayerId: string;
  connectionState: SocketConnectionState;
  selectedTargetId: string | null;
  killFeed: KillFeedEntry[];
  onSelectTarget: (playerId: string | null) => void;
  onEndMatchHost?: () => void;
  onToggleOverlays: () => void;
  onToggleDebugPanel: () => void;
  onToggleDummyTarget: () => void;
  onFire: () => void;
  onReload: () => void;
  onExit: () => void;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function GameHUD({
  callsign,
  team,
  roomCode,
  remainingSeconds,
  cameraActive,
  cameraResolution,
  combat,
  trackingDebug,
  capabilities,
  webXrStatus,
  showOverlays,
  showDebugPanel,
  showDummyTarget,
  match,
  localPlayerId,
  connectionState,
  selectedTargetId,
  killFeed,
  onSelectTarget,
  onEndMatchHost,
  onToggleOverlays,
  onToggleDebugPanel,
  onToggleDummyTarget,
  onFire,
  onReload,
  onExit,
}: GameHUDProps) {
  const [showScoreboard, setShowScoreboard] = useState(false);

  const mpLocal = match?.players.find((p) => p.id === localPlayerId) ?? null;
  const effectiveHealth = mpLocal ? mpLocal.health : combat.health;
  const effectiveMaxHealth = mpLocal ? mpLocal.maxHealth : combat.maxHealth;
  const effectiveAmmo = mpLocal ? mpLocal.ammo : combat.ammo;
  const effectiveMaxAmmo = mpLocal ? mpLocal.maxAmmo : combat.maxAmmo;
  const effectiveScore = mpLocal ? mpLocal.score : combat.score;
  const effectiveReloading = mpLocal ? mpLocal.isReloading : combat.isReloading;
  const effectiveTimer = match ? match.remainingSeconds : remainingSeconds;
  const isEliminated = mpLocal ? mpLocal.matchStatus !== 'alive' : false;

  const isRedTeam = team === 'bravo';
  const accentText = isRedTeam ? 'text-rose-300' : 'text-cyan-300';
  const accentBorder = isRedTeam ? 'border-rose-500/45' : 'border-cyan-400/45';
  const teamLabel =
    team === 'alpha'
      ? 'TEAM BLUE'
      : team === 'bravo'
        ? 'TEAM RED'
        : 'FREE-FOR-ALL';

  const healthPercent = Math.max(
    0,
    Math.min(100, (effectiveHealth / effectiveMaxHealth) * 100),
  );

  const lockedPerson = trackingDebug.trackedPersons.find(
    (p) => p.status === 'tracked' && p.isCenteredInCrosshair,
  );

  const selectableOpponents = (match?.players ?? []).filter((p) => {
    if (p.id === localPlayerId) return false;
    if (!p.isConnected) return false;
    if (match?.mode === 'tdm' && p.team === team) return false;
    return true;
  });

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between select-none">
      {/* 2D Person Detection Bounding Boxes (Screen-Space Only) */}
      {showOverlays ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 overflow-hidden"
        >
          {trackingDebug.trackedPersons.map((person) => {
            const isLost = person.status === 'lost';
            const isLocked = !isLost && person.isCenteredInCrosshair;
            const boxBorder = isLost
              ? 'border-amber-400/75 border-dashed bg-amber-500/5'
              : isLocked
                ? 'border-rose-400 bg-rose-500/10 shadow-[0_0_20px_rgba(255,42,85,0.35)]'
                : 'border-cyan-400/80 bg-cyan-500/5 shadow-[0_0_16px_rgba(0,229,255,0.25)]';
            const tagBg = isLost
              ? 'bg-amber-500/90 text-slate-950'
              : isLocked
                ? 'bg-rose-500 text-white'
                : 'bg-cyan-400 text-slate-950';

            return (
              <div
                key={person.id}
                style={{
                  left: `${person.xMin * 100}%`,
                  top: `${person.yMin * 100}%`,
                  width: `${person.width * 100}%`,
                  height: `${person.height * 100}%`,
                  opacity: isLost ? Math.max(0.25, 1 - person.missedMs / 650) : 1,
                }}
                className={`absolute rounded-lg border-2 transition-[opacity] duration-100 ${boxBorder}`}
              >
                <span
                  className={`absolute -top-5 left-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-extrabold whitespace-nowrap uppercase ${tagBg}`}
                >
                  {person.id} •{' '}
                  {isLost
                    ? 'TARGET LOST'
                    : `${Math.round(person.confidence * 100)}%${isLocked ? ' • LOCK' : ''}`}
                </span>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Top Tactical HUD Bar */}
      <header className="safe-top safe-x relative z-10 flex flex-col gap-2 pt-2">
        {match && connectionState !== 'connected' ? (
          <div
            role="alert"
            className="pointer-events-auto flex items-center justify-center gap-2 rounded-xl border border-amber-400/60 bg-amber-500/20 px-3 py-1.5 font-mono text-xs font-bold text-amber-200 backdrop-blur-md"
          >
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Connection Lost — Attempting to Reconnect...</span>
          </div>
        ) : null}

        <div className="flex items-start justify-between gap-2">
          {/* Left: Player Name & Health */}
          <div
            className={`pointer-events-auto flex min-w-0 max-w-[44%] flex-col gap-1.5 rounded-2xl border ${accentBorder} bg-slate-950/75 px-3 py-2 backdrop-blur-md`}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate font-mono text-xs font-extrabold text-white sm:text-sm">
                {callsign}
              </span>
              <span
                className={`rounded-md border ${accentBorder} bg-slate-900/90 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${accentText}`}
              >
                {teamLabel}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
              <div className="h-2.5 flex-1 overflow-hidden rounded-full border border-slate-700 bg-slate-900">
                <div
                  className={`h-full rounded-full transition-all duration-200 ${
                    effectiveHealth <= 25
                      ? 'bg-gradient-to-r from-rose-500 to-amber-400'
                      : 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                  }`}
                  style={{ width: `${healthPercent}%` }}
                />
              </div>
              <span className="font-mono text-xs font-bold tabular-nums text-emerald-300">
                {effectiveHealth} HP
              </span>
            </div>
          </div>

          {/* Center: Match Timer & Score / Team Scores */}
          <div className="pointer-events-auto flex flex-col items-center rounded-2xl border border-slate-700/80 bg-slate-950/78 px-3 py-1.5 text-center backdrop-blur-md">
            <span className="font-mono text-[10px] tracking-[0.18em] text-slate-400 uppercase">
              {roomCode}
            </span>
            <span className="font-mono text-lg font-black tabular-nums text-white sm:text-xl">
              {formatTimer(effectiveTimer)}
            </span>
            {match && match.mode === 'tdm' ? (
              <div className="flex items-center gap-2 font-mono text-[10px] font-extrabold tabular-nums">
                <span className="text-cyan-300">BLU {match.teamScores.alpha}</span>
                <span className="text-slate-600">vs</span>
                <span className="text-rose-300">RED {match.teamScores.bravo}</span>
              </div>
            ) : (
              <span className="font-mono text-[10px] font-bold tabular-nums text-cyan-300">
                SCORE {effectiveScore}
              </span>
            )}
          </div>

          {/* Right: Exit & Camera Status */}
          <div className="pointer-events-auto flex flex-col items-end gap-1.5">
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onExit}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-500/50 bg-slate-950/80 px-3 py-2 text-xs font-bold text-rose-200 backdrop-blur-md transition hover:border-rose-400 hover:bg-rose-500/20 active:scale-95"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Exit</span>
            </button>
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-800 bg-slate-950/75 px-2 py-0.5 font-mono text-[10px] text-slate-300 backdrop-blur-sm">
              {cameraActive ? (
                <Video className="h-3 w-3 text-emerald-400" aria-hidden="true" />
              ) : (
                <VideoOff className="h-3 w-3 text-amber-400" aria-hidden="true" />
              )}
              <span>
                {cameraActive
                  ? cameraResolution || 'CAM LIVE'
                  : 'CAM-OFF'}
              </span>
            </span>
          </div>
        </div>

        {/* Utility Toggles Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            {match ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setShowScoreboard((v) => !v)}
                aria-pressed={showScoreboard}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1 font-mono text-[10px] font-bold uppercase backdrop-blur-md transition ${
                  showScoreboard
                    ? 'border-amber-400/70 bg-amber-500/20 text-amber-100'
                    : 'border-slate-700/80 bg-slate-950/75 text-slate-300 hover:border-amber-400/50'
                }`}
              >
                <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                <span>Scoreboard ({match.players.length})</span>
              </button>
            ) : null}

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggleDebugPanel}
              aria-pressed={showDebugPanel}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1 font-mono text-[10px] font-bold uppercase backdrop-blur-md transition ${
                showDebugPanel
                  ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100'
                  : 'border-slate-700/80 bg-slate-950/75 text-slate-300 hover:border-cyan-400/50'
              }`}
            >
              <Activity className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
              <span>Tracking Debug</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggleOverlays}
              aria-pressed={showOverlays}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 py-1 font-mono text-[10px] font-bold uppercase backdrop-blur-md transition ${
                showOverlays
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-700/80 bg-slate-950/75 text-slate-400'
              }`}
            >
              {showOverlays ? (
                <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{showOverlays ? 'Overlays On' : 'Overlays Off'}</span>
            </button>

            {match && mpLocal?.isHost && onEndMatchHost ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onEndMatchHost}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-rose-500/45 bg-rose-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-rose-200 uppercase backdrop-blur-md hover:bg-rose-500/25"
              >
                <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>End Match</span>
              </button>
            ) : null}
          </div>

          <span className="rounded-full border border-slate-700/80 bg-slate-950/75 px-2.5 py-1 font-mono text-[10px] text-slate-300 backdrop-blur-sm">
            People: <strong className="text-cyan-200">{trackingDebug.detectedCount}</strong>
            {showDummyTarget ? ' • Dummy Target On' : ''}
          </span>
        </div>

        {/* Collapsible Scoreboard + Kill Feed */}
        {showScoreboard && match ? (
          <aside
            aria-label="Live scoreboard"
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto w-[min(92vw,24rem)] rounded-2xl border border-amber-400/35 bg-slate-950/90 p-3 text-xs backdrop-blur-md"
          >
            <p className="font-mono text-[10px] font-bold tracking-[0.16em] text-amber-300 uppercase">
              Live Match Roster &amp; Scores
            </p>
            <ul className="mt-2 space-y-1.5">
              {[...match.players]
                .sort((a, b) => b.score - a.score || b.kills - a.kills)
                .map((p) => (
                  <li
                    key={p.id}
                    className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 font-mono text-[11px] ${
                      p.id === localPlayerId
                        ? 'border-cyan-400/50 bg-cyan-500/10'
                        : 'border-slate-800 bg-slate-900/70'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          !p.isConnected
                            ? 'bg-amber-400'
                            : p.matchStatus === 'alive'
                              ? 'bg-emerald-400'
                              : 'bg-rose-400'
                        }`}
                      />
                      <span className="truncate font-bold text-white">
                        {p.callsign}
                      </span>
                      <span
                        className={
                          p.team === 'bravo'
                            ? 'text-rose-300'
                            : p.team === 'alpha'
                              ? 'text-cyan-300'
                              : 'text-slate-400'
                        }
                      >
                        {p.team === 'bravo'
                          ? 'RED'
                          : p.team === 'alpha'
                            ? 'BLU'
                            : 'FFA'}
                      </span>
                    </div>
                    <span className="shrink-0 tabular-nums text-slate-200">
                      {p.health}HP • <strong>{p.score}</strong> pts ({p.kills}/{p.deaths})
                    </span>
                  </li>
                ))}
            </ul>
          </aside>
        ) : null}

        {showDebugPanel ? (
          <div className="mt-1">
            <TrackingDebugPanel
              debug={trackingDebug}
              capabilities={capabilities}
              webXrStatus={webXrStatus}
              showOverlays={showOverlays}
              showDummyTarget={showDummyTarget}
              onToggleOverlays={onToggleOverlays}
              onToggleDummyTarget={onToggleDummyTarget}
            />
          </div>
        ) : null}

        {killFeed.length > 0 ? (
          <div className="pointer-events-none flex flex-col items-end gap-1">
            {killFeed.slice(0, 2).map((item) => (
              <span
                key={item.id}
                className="rounded-lg border border-slate-800 bg-slate-950/78 px-2.5 py-1 font-mono text-[10px] text-slate-200 backdrop-blur-sm"
              >
                <strong className="text-cyan-300">{item.shooterCallsign}</strong>{' '}
                {item.kind === 'eliminated'
                  ? 'eliminated'
                  : item.kind === 'respawned'
                    ? 'respawned'
                    : 'hit'}{' '}
                <strong className="text-rose-300">{item.targetCallsign}</strong>
              </span>
            ))}
          </div>
        ) : null}
      </header>

      {/* Center Crosshair, Hit Marker & Eliminated State */}
      <div className="relative flex flex-1 items-center justify-center">
        <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-full border border-amber-400/35 bg-slate-950/75 px-3 py-1 font-mono text-[10px] font-semibold tracking-wider text-amber-200 whitespace-nowrap uppercase backdrop-blur-sm">
          {isEliminated
            ? 'ELIMINATED — RESPAWNING...'
            : lockedPerson
              ? `2D Lock: ${lockedPerson.id} (${Math.round(lockedPerson.confidence * 100)}%)`
              : trackingDebug.trackingStatus === 'lost'
                ? 'Target Lost — Reacquire in View'
                : match
                  ? `Live Match • ${combat.hits} Confirmed Hit${combat.hits === 1 ? '' : 's'}`
                  : `Local Mode • ${combat.hits} Hit${combat.hits === 1 ? '' : 's'}`}
        </div>

        {/* Center Reticle */}
        <div
          aria-hidden="true"
          className={`relative flex items-center justify-center transition-transform duration-100 ${
            combat.muzzleKickActive ? 'scale-125' : 'scale-100'
          }`}
        >
          <div
            className={`h-10 w-10 rounded-full border transition-colors ${
              lockedPerson || selectedTargetId
                ? 'border-rose-400 shadow-[0_0_16px_rgba(255,42,85,0.65)]'
                : 'border-cyan-300/65 shadow-[0_0_12px_rgba(0,229,255,0.45)]'
            }`}
          />
          <div
            className={`absolute h-1.5 w-1.5 rounded-full ${
              lockedPerson || selectedTargetId
                ? 'bg-rose-400 shadow-[0_0_8px_#ff2a55]'
                : 'bg-cyan-200 shadow-[0_0_8px_#00e5ff]'
            }`}
          />
          <div className="absolute -top-2 h-2 w-0.5 bg-cyan-300/80" />
          <div className="absolute -bottom-2 h-2 w-0.5 bg-cyan-300/80" />
          <div className="absolute -left-2 h-0.5 w-2 bg-cyan-300/80" />
          <div className="absolute -right-2 h-0.5 w-2 bg-cyan-300/80" />

          {combat.hitMarkerActive ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="h-11 w-0.5 rotate-45 bg-rose-400 shadow-[0_0_12px_#ff2a55]" />
              <div className="absolute h-11 w-0.5 -rotate-45 bg-rose-400 shadow-[0_0_12px_#ff2a55]" />
            </div>
          ) : null}
        </div>

        {/* Reload / Hit Feedback Pill */}
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2"
        >
          {effectiveReloading ? (
            <div className="flex flex-col items-center gap-1 rounded-xl border border-amber-400/50 bg-slate-950/85 px-4 py-1.5 backdrop-blur-md">
              <span className="font-mono text-[11px] font-bold text-amber-200 uppercase">
                Reloading {Math.round(combat.reloadProgress * 100)}%
              </span>
              <div className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-amber-400 transition-all duration-75"
                  style={{ width: `${Math.round(combat.reloadProgress * 100)}%` }}
                />
              </div>
            </div>
          ) : (
            <span
              className={`rounded-full border px-3 py-1 font-mono text-[11px] font-bold whitespace-nowrap uppercase backdrop-blur-md transition ${
                combat.hitMarkerActive
                  ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                  : 'border-slate-700/70 bg-slate-950/65 text-slate-300'
              }`}
            >
              {combat.lastEventLabel}
            </span>
          )}
        </div>
      </div>

      {/* Bottom Touch Controls + Multiplayer Opponent Lock Bar */}
      <footer className="safe-bottom safe-x relative z-10 flex flex-col gap-2 pb-3">
        {match && selectableOpponents.length > 0 ? (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto rounded-xl border border-slate-800/90 bg-slate-950/78 px-2.5 py-1.5 backdrop-blur-md"
          >
            <span className="flex shrink-0 items-center gap-1 font-mono text-[10px] font-bold text-slate-400 uppercase">
              <Target className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
              <span>Target:</span>
            </span>
            <button
              type="button"
              onClick={() => onSelectTarget(null)}
              className={`min-h-[34px] shrink-0 rounded-lg border px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${
                selectedTargetId === null
                  ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              Free Fire
            </button>
            {selectableOpponents.map((opp) => (
              <button
                key={opp.id}
                type="button"
                onClick={() => onSelectTarget(opp.id)}
                disabled={opp.matchStatus !== 'alive'}
                className={`min-h-[34px] shrink-0 rounded-lg border px-2.5 py-1 font-mono text-[10px] font-bold uppercase disabled:opacity-40 ${
                  selectedTargetId === opp.id
                    ? 'border-rose-400 bg-rose-500/25 text-rose-100'
                    : 'border-slate-700 bg-slate-900 text-slate-200'
                }`}
              >
                {opp.callsign} ({opp.health}HP)
              </button>
            ))}
          </div>
        ) : null}

        <div className="flex items-end justify-between gap-3">
          {/* Bottom-Left: Ammo Counter + Reload */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto flex flex-col gap-2 rounded-2xl border border-slate-700/80 bg-slate-950/80 p-3 backdrop-blur-md"
          >
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-mono text-[10px] font-semibold tracking-[0.16em] text-slate-400 uppercase">
                Energy Cells
              </span>
              <span
                className={`font-mono text-xl font-black tabular-nums ${
                  effectiveAmmo <= 3 ? 'text-rose-400' : 'text-cyan-200'
                }`}
              >
                {effectiveAmmo}
                <span className="text-xs font-semibold text-slate-500">
                  /{effectiveMaxAmmo}
                </span>
              </span>
            </div>

            <div className="grid grid-cols-12 gap-1" aria-hidden="true">
              {Array.from({ length: effectiveMaxAmmo }, (_, idx) => (
                <span
                  key={idx}
                  className={`h-2.5 w-1.5 rounded-sm transition ${
                    idx < effectiveAmmo
                      ? effectiveAmmo <= 3
                        ? 'bg-rose-400 shadow-[0_0_6px_#ff2a55]'
                        : 'bg-cyan-400 shadow-[0_0_6px_#00e5ff]'
                      : 'bg-slate-800'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={onReload}
              disabled={
                effectiveReloading ||
                effectiveAmmo >= effectiveMaxAmmo ||
                isEliminated
              }
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-2 font-mono text-xs font-bold tracking-wider text-amber-200 uppercase transition hover:bg-amber-500/25 active:scale-95 disabled:opacity-40"
            >
              <RotateCw
                className={`h-4 w-4 ${effectiveReloading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{effectiveReloading ? 'Reloading...' : 'Reload (R)'}</span>
            </button>
          </div>

          {/* Bottom-Right: Primary Fire Trigger */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto flex flex-col items-end gap-1.5"
          >
            <span className="rounded-full bg-slate-950/70 px-2 py-0.5 font-mono text-[10px] text-slate-400 backdrop-blur-sm">
              Tap screen or Fire
            </span>
            <button
              type="button"
              disabled={isEliminated}
              onPointerDown={(e) => {
                e.stopPropagation();
                onFire();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onFire();
                }
              }}
              aria-label="Fire laser weapon"
              style={{ touchAction: 'manipulation' }}
              className={`flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-full border-2 font-mono text-xs font-black tracking-wider uppercase shadow-2xl transition active:scale-90 disabled:opacity-45 sm:h-24 sm:w-24 ${
                effectiveReloading || effectiveAmmo === 0 || isEliminated
                  ? 'border-slate-600 bg-slate-900/90 text-slate-400'
                  : isRedTeam
                    ? 'border-rose-300 bg-gradient-to-br from-rose-500 to-red-600 text-white glow-red'
                    : 'border-cyan-200 bg-gradient-to-br from-cyan-400 to-sky-600 text-slate-950 glow-blue'
              }`}
            >
              {effectiveAmmo === 0 ? (
                <Crosshair className="h-6 w-6" aria-hidden="true" />
              ) : (
                <Zap className="h-6 w-6" aria-hidden="true" />
              )}
              <span>FIRE</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
