import { useState } from 'react';
import {
  Copy,
  Check,
  Crown,
  Link2,
  UserPlus,
  Trash2,
  ArrowLeftRight,
  Play,
  ShieldCheck,
  Shield,
  Swords,
  Lock,
  Radio,
  Smartphone,
  UserX,
  Power,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  DeviceCapabilitySummary,
  GameMode,
  PlayerSlot,
  RoomState,
  TeamId,
} from '@shared/types';
import type { SocketConnectionState } from '../net/socketClient';
import { TacticalHeader } from '../components/TacticalHeader';
import { getModeLabel } from '../lib/roomUtils';

interface LobbyScreenProps {
  room: RoomState;
  localPlayerId: string;
  capabilities: DeviceCapabilitySummary;
  connectionState: SocketConnectionState;
  lobbyError?: string | null;
  onLeave: () => void;
  onToggleReady: () => void;
  onSwitchTeam: () => void;
  onSetMode: (mode: GameMode) => void;
  onKickPlayer: (targetPlayerId: string) => void;
  onCloseRoom: () => void;
  onAddSimPlayer: () => void;
  onRemoveSimPlayer: (playerId: string) => void;
  onClearSimPlayers: () => void;
  onOpenDeviceCheck: () => void;
  onStartGame: () => void;
}

interface SlotCardProps {
  slotNumber: number;
  player?: PlayerSlot;
  isLocked: boolean;
  isLocal: boolean;
  localIsHost: boolean;
  isLiveRoom: boolean;
  accent: 'blue' | 'red' | 'neutral';
  onRemoveSim?: (id: string) => void;
  onKickPlayer?: (id: string) => void;
}

function SlotCard({
  slotNumber,
  player,
  isLocked,
  isLocal,
  localIsHost,
  isLiveRoom,
  accent,
  onRemoveSim,
  onKickPlayer,
}: SlotCardProps) {
  const padded = String(slotNumber).padStart(2, '0');

  if (isLocked) {
    return (
      <div className="flex min-h-[76px] items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-800/80 bg-slate-950/35 px-4 py-3 opacity-55">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 font-mono text-xs font-bold text-slate-500">
            {padded}
          </span>
          <div>
            <p className="font-mono text-xs font-semibold text-slate-500 uppercase">
              Slot Locked
            </p>
            <p className="text-xs text-slate-600">Disabled by room max limit</p>
          </div>
        </div>
        <Lock className="h-4 w-4 text-slate-600" aria-hidden="true" />
      </div>
    );
  }

  if (!player) {
    return (
      <div className="flex min-h-[76px] items-center justify-between gap-3 rounded-2xl border border-dashed border-slate-700/70 bg-slate-950/50 px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/90 font-mono text-xs font-bold text-slate-400">
            {padded}
          </span>
          <div>
            <p className="font-mono text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Open Slot
            </p>
            <p className="text-xs text-slate-500">Waiting for operator...</p>
          </div>
        </div>
        <span className="rounded-full border border-slate-800 bg-slate-900/80 px-2.5 py-1 font-mono text-[10px] text-slate-500 uppercase">
          Empty
        </span>
      </div>
    );
  }

  const borderTone =
    accent === 'red'
      ? 'border-rose-500/45 bg-gradient-to-r from-rose-500/12 to-slate-950/90'
      : 'border-cyan-400/45 bg-gradient-to-r from-cyan-500/12 to-slate-950/90';

  const slotBadgeTone =
    accent === 'red'
      ? 'border-rose-400/40 bg-rose-500/15 text-rose-200'
      : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200';

  return (
    <div
      className={`flex min-h-[76px] items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition ${borderTone}`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border font-mono text-xs font-bold ${slotBadgeTone}`}
        >
          {padded}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate font-mono text-sm font-bold text-white">
              {player.callsign}
            </p>
            {isLocal ? (
              <span className="rounded-md border border-cyan-300/40 bg-cyan-400/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200 uppercase">
                You
              </span>
            ) : null}
            {player.isHost ? (
              <span
                className="inline-flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200 uppercase"
                title="Room Host"
              >
                <Crown className="h-3 w-3" aria-hidden="true" />
                Host
              </span>
            ) : null}
            {player.isSimulated ? (
              <span className="rounded-md border border-slate-700 bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 uppercase">
                Sim
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
            <Smartphone className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{player.deviceLabel}</span>
            <span className="text-slate-600" aria-hidden="true">
              •
            </span>
            <span
              className={
                player.connected ? 'text-emerald-300' : 'text-amber-300'
              }
            >
              {player.connected ? 'Online' : 'Reconnecting'}
            </span>
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <span
          className={`rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold uppercase ${
            player.isReady
              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
              : 'border-slate-700 bg-slate-900 text-slate-400'
          }`}
        >
          {player.isReady ? 'Ready' : 'Standby'}
        </span>
        {player.isSimulated && onRemoveSim ? (
          <button
            type="button"
            onClick={() => onRemoveSim(player.id)}
            aria-label={`Remove simulated player ${player.callsign}`}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/90 text-slate-400 transition hover:border-rose-400/60 hover:text-rose-300"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
        {isLiveRoom && localIsHost && !isLocal && !player.isSimulated && onKickPlayer ? (
          <button
            type="button"
            onClick={() => onKickPlayer(player.id)}
            aria-label={`Remove ${player.callsign} from room`}
            title="Remove player"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-700/80 bg-slate-900/90 text-slate-400 transition hover:border-rose-400/60 hover:text-rose-300"
          >
            <UserX className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function LobbyScreen({
  room,
  localPlayerId,
  capabilities,
  connectionState,
  lobbyError = null,
  onLeave,
  onToggleReady,
  onSwitchTeam,
  onSetMode,
  onKickPlayer,
  onCloseRoom,
  onAddSimPlayer,
  onRemoveSimPlayer,
  onClearSimPlayers,
  onOpenDeviceCheck,
  onStartGame,
}: LobbyScreenProps) {
  const [copyStatus, setCopyStatus] = useState<string>('');

  const localPlayer = room.players.find((p) => p.id === localPlayerId);
  const localIsHost = Boolean(localPlayer?.isHost);
  const isLiveRoom = !room.isLocalPreview;
  const readyCount = room.players.filter((p) => p.isReady).length;
  const simCount = room.players.filter((p) => p.isSimulated).length;

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus(`${label} copied`);
    } catch {
      setCopyStatus(`${label}: ${text}`);
    }
    window.setTimeout(() => setCopyStatus(''), 2400);
  };

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?room=${room.code}`
      : `?room=${room.code}`;

  const renderTeamRoster = (team: TeamId, label: string, accent: 'blue' | 'red') => {
    const teamPlayers = room.players.filter((p) => p.team === team);
    const slotsPerTeam = 4;
    const enabledForTeam =
      team === 'alpha'
        ? Math.ceil(room.config.maxPlayers / 2)
        : Math.floor(room.config.maxPlayers / 2);

    const headerColor =
      accent === 'red'
        ? 'text-rose-300 border-rose-500/35'
        : 'text-cyan-300 border-cyan-400/35';

    return (
      <section
        aria-label={label}
        className="hud-panel flex flex-col gap-3 rounded-3xl p-4 sm:p-5"
      >
        <div className={`flex items-center justify-between border-b pb-3 ${headerColor}`}>
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4" aria-hidden="true" />
            <h2 className="font-mono text-sm font-extrabold tracking-[0.14em] uppercase">
              {label}
            </h2>
          </div>
          <span className="font-mono text-xs font-bold tabular-nums text-slate-300">
            {teamPlayers.length} / {enabledForTeam}
          </span>
        </div>

        <div className="space-y-2.5">
          {Array.from({ length: slotsPerTeam }, (_, idx) => {
            const player = teamPlayers[idx];
            const isLocked = idx >= enabledForTeam;
            return (
              <SlotCard
                key={`${team}-${idx}`}
                slotNumber={idx + 1}
                player={player}
                isLocked={isLocked}
                isLocal={player?.id === localPlayerId}
                localIsHost={localIsHost}
                isLiveRoom={isLiveRoom}
                accent={accent}
                onRemoveSim={onRemoveSimPlayer}
                onKickPlayer={onKickPlayer}
              />
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <TacticalHeader
        capabilities={capabilities}
        onBack={onLeave}
        backLabel="Leave Room"
        phaseBadge={isLiveRoom ? 'LIVE SOCKET.IO LOBBY' : 'OFFLINE PRACTICE LOBBY'}
      />

      <main className="safe-x mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 pb-32 pt-2 animate-screen-enter">
        {/* Room Summary Header Card */}
        <section className="hud-panel rounded-3xl p-5 sm:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-bold uppercase ${
                    room.config.mode === 'tdm'
                      ? 'border-cyan-400/45 bg-cyan-500/15 text-cyan-200'
                      : 'border-rose-400/45 bg-rose-500/15 text-rose-200'
                  }`}
                >
                  {room.config.mode === 'tdm' ? (
                    <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {getModeLabel(room.config.mode)}
                </span>
                <span className="rounded-full border border-slate-700 bg-slate-900/90 px-3 py-1 font-mono text-[11px] text-slate-300">
                  {room.config.durationMinutes} MIN • {room.config.scoreLimit} PTS
                </span>
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-mono text-[11px] font-semibold text-emerald-300 tabular-nums">
                  {room.players.length} / {room.config.maxPlayers} OPERATORS
                </span>
              </div>
              <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {room.config.roomName}
              </h1>
            </div>

            {/* Private Room Code Box */}
            <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-cyan-400/35 bg-slate-950/90 p-3">
              <div className="px-1.5">
                <p className="font-mono text-[10px] tracking-[0.2em] text-slate-400 uppercase">
                  Room Code
                </p>
                <p className="font-mono text-2xl font-black tracking-[0.22em] text-cyan-300">
                  {room.code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText(room.code, 'Room code')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/60 hover:text-white"
              >
                {copyStatus.includes('code') ? (
                  <Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                )}
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={() => copyText(inviteUrl, 'Invite link')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/60 hover:text-white"
              >
                <Link2 className="h-4 w-4 text-rose-300" aria-hidden="true" />
                <span>Invite</span>
              </button>
            </div>
          </div>

          {/* Connection & Room Mode Status Strip */}
          <div
            role="status"
            aria-live="polite"
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-slate-950/65 px-3.5 py-2.5 text-xs text-slate-300"
          >
            {isLiveRoom ? (
              <span className="flex items-center gap-2">
                {connectionState === 'connected' ? (
                  <Wifi className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                ) : (
                  <WifiOff className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                )}
                <span>
                  <strong
                    className={
                      connectionState === 'connected'
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                    }
                  >
                    {connectionState === 'connected'
                      ? 'Socket.IO Connected:'
                      : 'Connection Interrupted — Reconnecting:'}
                  </strong>{' '}
                  {localIsHost
                    ? 'You are host. Select mode and tap Start Match when ready.'
                    : 'Waiting for host to start the match.'}
                </span>
              </span>
            ) : (
              <span className="flex items-start gap-2">
                <Radio className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                <span>
                  <strong className="text-amber-300">Offline Practice Lobby:</strong>{' '}
                  Local UI preview mode (not connected to Socket.IO server).
                </span>
              </span>
            )}
            {copyStatus ? (
              <span className="font-mono font-semibold text-emerald-300">
                {copyStatus}
              </span>
            ) : null}
          </div>

          {lobbyError ? (
            <p
              role="alert"
              className="mt-3 rounded-xl border border-rose-500/45 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-200"
            >
              {lobbyError}
            </p>
          ) : null}
        </section>

        {/* Lobby Controls Strip */}
        <section
          aria-label="Lobby tools"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            {isLiveRoom && localIsHost ? (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onSetMode(room.config.mode === 'tdm' ? 'ffa' : 'tdm')
                  }
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
                >
                  <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                  <span>
                    Switch Mode to{' '}
                    {room.config.mode === 'tdm' ? 'Free-For-All' : 'Team Battle'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onCloseRoom}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
                >
                  <Power className="h-4 w-4" aria-hidden="true" />
                  <span>Close Room</span>
                </button>
              </>
            ) : !isLiveRoom ? (
              <>
                <button
                  type="button"
                  onClick={onAddSimPlayer}
                  disabled={room.players.length >= room.config.maxPlayers}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20 disabled:opacity-40"
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Simulate Player (+1)</span>
                </button>
                {simCount > 0 ? (
                  <button
                    type="button"
                    onClick={onClearSimPlayers}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-300 transition hover:border-rose-400/50 hover:text-rose-200"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>Clear Sims ({simCount})</span>
                  </button>
                ) : null}
              </>
            ) : (
              <span className="font-mono text-xs text-slate-400">
                Host controls game mode &amp; match start
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {room.config.mode === 'tdm' && localPlayer ? (
              <button
                type="button"
                onClick={onSwitchTeam}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/60"
              >
                <ArrowLeftRight className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                <span>
                  Join {localPlayer.team === 'alpha' ? 'Team Red' : 'Team Blue'}
                </span>
              </button>
            ) : null}
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {readyCount} / {room.players.length} READY
            </span>
          </div>
        </section>

        {/* 8-Slot Roster */}
        {room.config.mode === 'tdm' ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {renderTeamRoster('alpha', 'Team Blue (Alpha)', 'blue')}
            {renderTeamRoster('bravo', 'Team Red (Bravo)', 'red')}
          </div>
        ) : (
          <section
            aria-label="Free-for-all 8 player slots"
            className="hud-panel rounded-3xl p-4 sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Swords className="h-4 w-4 text-rose-300" aria-hidden="true" />
                <h2 className="font-mono text-sm font-extrabold tracking-[0.14em] text-slate-100 uppercase">
                  Arena Roster (8 Slots)
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {room.players.length} / {room.config.maxPlayers} ACTIVE
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {Array.from({ length: 8 }, (_, idx) => {
                const player = room.players.find((p) => p.slotIndex === idx);
                const isLocked = idx >= room.config.maxPlayers;
                return (
                  <SlotCard
                    key={`ffa-${idx}`}
                    slotNumber={idx + 1}
                    player={player}
                    isLocked={isLocked}
                    isLocal={player?.id === localPlayerId}
                    localIsHost={localIsHost}
                    isLiveRoom={isLiveRoom}
                    accent={idx % 2 === 0 ? 'blue' : 'red'}
                    onRemoveSim={onRemoveSimPlayer}
                    onKickPlayer={onKickPlayer}
                  />
                );
              })}
            </div>
          </section>
        )}
      </main>

      {/* Pinned Mobile-First Bottom Action Bar */}
      <div className="safe-bottom safe-x fixed right-0 bottom-0 left-0 z-20 border-t border-slate-800/90 bg-slate-950/92 py-3 backdrop-blur-lg">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 gap-2.5">
            <button
              type="button"
              onClick={onToggleReady}
              aria-pressed={Boolean(localPlayer?.isReady)}
              className={`inline-flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-extrabold tracking-wide uppercase transition ${
                localPlayer?.isReady
                  ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400/50'
              }`}
            >
              <Check className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{localPlayer?.isReady ? 'Ready' : 'Mark Ready'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenDeviceCheck}
              className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-bold tracking-wide text-cyan-200 uppercase transition hover:border-cyan-400/60"
            >
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Device Check</span>
            </button>
          </div>

          {!isLiveRoom || localIsHost ? (
            <button
              type="button"
              onClick={onStartGame}
              className="inline-flex min-h-[52px] flex-1 items-center justify-center gap-2.5 rounded-xl border border-cyan-300/60 bg-gradient-to-r from-cyan-500 to-sky-500 px-6 py-3 text-sm font-black tracking-wider text-slate-950 uppercase transition hover:brightness-110 active:scale-[0.99] sm:max-w-xs glow-blue"
            >
              <Play className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{isLiveRoom ? 'Start Match' : 'Start Practice'}</span>
            </button>
          ) : (
            <div className="inline-flex min-h-[52px] flex-1 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/90 px-5 py-3 font-mono text-xs font-semibold text-amber-200 uppercase sm:max-w-xs">
              Waiting for Host to Start...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
