import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type {
  GameMode,
  KillFeedEntry,
  MatchResultSummary,
  MatchState,
  RoomConfig,
  RoomState,
  ScreenId,
} from '@shared/types';
import type { ShotResultPayload } from '@shared/events';
import {
  getOrCreateSessionToken,
  loadSavedCallsign,
  normalizeRoomCode,
  saveCallsign,
} from './lib/roomUtils';
import { detectDeviceCapabilities, formatPlatformLabel } from './lib/capabilities';
import { localPreviewTransport } from './net/localPreviewTransport';
import {
  multiplayerClient,
  type SocketConnectionState,
} from './net/socketClient';
import { MainMenuScreen } from './screens/MainMenuScreen';
import { CreateRoomScreen } from './screens/CreateRoomScreen';
import { JoinRoomScreen } from './screens/JoinRoomScreen';
import { LobbyScreen } from './screens/LobbyScreen';
import { DeviceCheckScreen } from './screens/DeviceCheckScreen';
import { MatchLoadingScreen } from './screens/MatchLoadingScreen';
import { MatchResultsScreen } from './screens/MatchResultsScreen';

const ArenaScreen = lazy(() =>
  import('./screens/ArenaScreen').then((m) => ({ default: m.ArenaScreen })),
);

const PAGE_TITLES: Record<ScreenId, string> = {
  'main-menu': 'AR LASER WARS | Tactical Browser AR Laser Tag',
  'create-room': 'Create Room | AR LASER WARS',
  'join-room': 'Join Room | AR LASER WARS',
  lobby: 'Multiplayer Lobby | AR LASER WARS',
  'device-check': 'Device & AR Compatibility | AR LASER WARS',
  'match-loading': 'Deploying Match | AR LASER WARS',
  arena: 'Arena Combat | AR LASER WARS',
  results: 'Match Results | AR LASER WARS',
};

function readInitialInviteCode(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return normalizeRoomCode(params.get('room') ?? '');
}

export function App() {
  const capabilities = useMemo(() => detectDeviceCapabilities(), []);
  const deviceLabel = formatPlatformLabel(capabilities.userAgentPlatform);
  const sessionToken = useMemo(() => getOrCreateSessionToken(), []);

  const initialInviteCode = useMemo(() => readInitialInviteCode(), []);
  const [screen, setScreen] = useState<ScreenId>(() =>
    initialInviteCode.length === 6 ? 'join-room' : 'main-menu',
  );
  const [deviceCheckReturnScreen, setDeviceCheckReturnScreen] = useState<
    'main-menu' | 'lobby'
  >('main-menu');

  const [callsign, setCallsign] = useState<string>(() => loadSavedCallsign());
  const [room, setRoom] = useState<RoomState | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string>('local-player');
  const [match, setMatch] = useState<MatchState | null>(null);
  const [matchResult, setMatchResult] = useState<MatchResultSummary | null>(null);
  const [loadingCountdown, setLoadingCountdown] = useState<number>(2);
  const [killFeed, setKillFeed] = useState<KillFeedEntry[]>([]);
  const [lastShotResult, setLastShotResult] = useState<ShotResultPayload | null>(null);

  const [connectionState, setConnectionState] =
    useState<SocketConnectionState>('disconnected');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [globalBanner, setGlobalBanner] = useState<string | null>(null);

  const activeRoomRef = useRef<RoomState | null>(null);
  activeRoomRef.current = room;

  useEffect(() => {
    if (screen === 'lobby' && room) {
      document.title = `Lobby ${room.code} | AR LASER WARS`;
    } else {
      document.title = PAGE_TITLES[screen];
    }
  }, [screen, room]);

  // Attach Socket.IO listeners once socket is initialized
  const bindSocketEvents = () => {
    const sock = multiplayerClient.getSocket();
    if (!sock) return;

    sock.off('connect');
    sock.off('disconnect');
    sock.off('connect_error');
    sock.off('room:state');
    sock.off('room:kicked');
    sock.off('room:closed');
    sock.off('match:loading');
    sock.off('match:started');
    sock.off('match:state');
    sock.off('match:timer');
    sock.off('game:shotResult');
    sock.off('game:playerEliminated');
    sock.off('game:playerRespawned');
    sock.off('match:ended');

    sock.on('connect', () => {
      setConnectionState('connected');
      const curRoom = activeRoomRef.current;
      if (curRoom && !curRoom.isLocalPreview) {
        void multiplayerClient
          .reconnectRoom(sessionToken, curRoom.code)
          .then((ack) => {
            if (ack.ok) {
              setRoom(ack.data.room);
              setLocalPlayerId(ack.data.playerId);
              if (ack.data.match) {
                setMatch(ack.data.match);
              }
            }
          });
      }
    });

    sock.on('disconnect', () => {
      setConnectionState('reconnecting');
    });

    sock.on('connect_error', () => {
      setConnectionState('error');
    });

    sock.on('room:state', (nextRoom) => {
      setRoom(nextRoom);
    });

    sock.on('room:kicked', ({ reason }) => {
      setRoom(null);
      setMatch(null);
      setMatchResult(null);
      setGlobalBanner(reason);
      setScreen('main-menu');
    });

    sock.on('room:closed', ({ reason }) => {
      setRoom(null);
      setMatch(null);
      setMatchResult(null);
      setGlobalBanner(reason);
      setScreen('main-menu');
    });

    sock.on('match:loading', ({ countdownSeconds }) => {
      setLoadingCountdown(countdownSeconds);
      setMatchResult(null);
      setKillFeed([]);
      setLastShotResult(null);
      setScreen('match-loading');
    });

    sock.on('match:started', (startedMatch) => {
      setMatch(startedMatch);
      setScreen('arena');
    });

    sock.on('match:state', (updatedMatch) => {
      setMatch(updatedMatch);
    });

    sock.on('match:timer', ({ matchId, remainingSeconds }) => {
      setMatch((prev) =>
        prev && prev.matchId === matchId
          ? { ...prev, remainingSeconds }
          : prev,
      );
    });

    sock.on('game:shotResult', (shot) => {
      setLastShotResult(shot);
    });

    sock.on('game:playerEliminated', (evt) => {
      setKillFeed((prev) => [
        {
          id: `${Date.now()}-${evt.targetId}`,
          timestampMs: Date.now(),
          shooterId: evt.shooterId,
          shooterCallsign: evt.shooterCallsign,
          targetId: evt.targetId,
          targetCallsign: evt.targetCallsign,
          kind: 'eliminated',
        },
        ...prev.slice(0, 4),
      ]);
    });

    sock.on('game:playerRespawned', (evt) => {
      setKillFeed((prev) => [
        {
          id: `${Date.now()}-respawn-${evt.playerId}`,
          timestampMs: Date.now(),
          shooterId: evt.playerId,
          shooterCallsign: evt.callsign,
          targetId: evt.playerId,
          targetCallsign: evt.callsign,
          kind: 'respawned',
        },
        ...prev.slice(0, 4),
      ]);
    });

    sock.on('match:ended', (summary) => {
      setMatchResult(summary);
      setMatch(null);
      setScreen('results');
    });
  };

  const handleCreateRoom = async (nextCallsign: string, config: RoomConfig) => {
    saveCallsign(nextCallsign);
    setCallsign(nextCallsign);
    setIsSubmitting(true);
    setCreateError(null);
    setGlobalBanner(null);
    setConnectionState('connecting');

    const ack = await multiplayerClient.createRoom({
      sessionToken,
      callsign: nextCallsign,
      deviceLabel,
      config,
    });

    setIsSubmitting(false);
    if (!ack.ok) {
      setConnectionState('error');
      setCreateError(ack.message);
      return;
    }

    bindSocketEvents();
    setConnectionState('connected');
    setRoom(ack.data.room);
    setLocalPlayerId(ack.data.playerId);
    setMatch(ack.data.match);
    setLobbyError(null);
    setScreen('lobby');
  };

  const handleJoinLiveRoom = async (nextCallsign: string, roomCode: string) => {
    saveCallsign(nextCallsign);
    setCallsign(nextCallsign);
    setIsSubmitting(true);
    setJoinError(null);
    setGlobalBanner(null);
    setConnectionState('connecting');

    const ack = await multiplayerClient.joinRoom({
      sessionToken,
      roomCode,
      callsign: nextCallsign,
      deviceLabel,
    });

    setIsSubmitting(false);
    if (!ack.ok) {
      setConnectionState('error');
      setJoinError(ack.message);
      return;
    }

    bindSocketEvents();
    setConnectionState('connected');
    setRoom(ack.data.room);
    setLocalPlayerId(ack.data.playerId);
    setMatch(ack.data.match);
    setLobbyError(null);
    setScreen(ack.data.match?.status === 'active' ? 'arena' : 'lobby');
  };

  const handleJoinOfflinePractice = (nextCallsign: string, roomCode: string) => {
    saveCallsign(nextCallsign);
    setCallsign(nextCallsign);
    setGlobalBanner(null);
    const joined = localPreviewTransport.joinRoom({
      callsign: nextCallsign,
      roomCode,
      deviceLabel,
    });
    setRoom(joined);
    setLocalPlayerId('local-player');
    setMatch(null);
    setMatchResult(null);
    setLobbyError(null);
    setScreen('lobby');
  };

  const handleLeaveRoom = async () => {
    if (room && !room.isLocalPreview) {
      await multiplayerClient.leaveRoom(room.code);
    }
    setRoom(null);
    setMatch(null);
    setMatchResult(null);
    setLobbyError(null);
    setScreen('main-menu');
  };

  const handleToggleReady = async () => {
    if (!room) return;
    if (room.isLocalPreview) {
      setRoom(localPreviewTransport.toggleReady(room, localPlayerId));
      return;
    }
    const ack = await multiplayerClient.toggleReady(room.code);
    if (!ack.ok) setLobbyError(ack.message);
  };

  const handleSwitchTeam = async () => {
    if (!room) return;
    if (room.isLocalPreview) {
      setRoom(localPreviewTransport.switchTeam(room, localPlayerId));
      return;
    }
    const ack = await multiplayerClient.switchTeam(room.code);
    if (!ack.ok) setLobbyError(ack.message);
  };

  const handleSetMode = async (mode: GameMode) => {
    if (!room || room.isLocalPreview) return;
    const ack = await multiplayerClient.setMode(room.code, mode);
    if (!ack.ok) setLobbyError(ack.message);
  };

  const handleKickPlayer = async (targetPlayerId: string) => {
    if (!room || room.isLocalPreview) return;
    const ack = await multiplayerClient.kickPlayer(room.code, targetPlayerId);
    if (!ack.ok) setLobbyError(ack.message);
  };

  const handleCloseRoom = async () => {
    if (!room || room.isLocalPreview) return;
    const ack = await multiplayerClient.closeRoom(room.code);
    if (!ack.ok) {
      setLobbyError(ack.message);
    }
  };

  const handleStartGame = async () => {
    if (!room) return;
    if (room.isLocalPreview) {
      setMatch(null);
      setScreen('arena');
      return;
    }
    setLobbyError(null);
    const ack = await multiplayerClient.startMatch(room.code);
    if (!ack.ok) {
      setLobbyError(ack.message);
    }
  };

  const openDeviceCheckFrom = (origin: 'main-menu' | 'lobby') => {
    setDeviceCheckReturnScreen(origin);
    setScreen('device-check');
  };

  if (screen === 'device-check') {
    const canReturnToLobby = deviceCheckReturnScreen === 'lobby' && Boolean(room);
    return (
      <DeviceCheckScreen
        capabilities={capabilities}
        returnLabel={canReturnToLobby ? 'Back to Lobby' : 'Back to Menu'}
        onBack={() => setScreen(canReturnToLobby ? 'lobby' : 'main-menu')}
      />
    );
  }

  if (screen === 'match-loading' && room) {
    return (
      <MatchLoadingScreen room={room} countdownSeconds={loadingCountdown} />
    );
  }

  if (screen === 'results' && matchResult) {
    return (
      <MatchResultsScreen
        summary={matchResult}
        localPlayerId={localPlayerId}
        onReturnToLobby={async () => {
          if (room && !room.isLocalPreview) {
            const ack = await multiplayerClient.returnToLobby(room.code);
            if (ack.ok) {
              setRoom(ack.data);
            }
          }
          setMatchResult(null);
          setScreen('lobby');
        }}
        onLeaveRoom={() => void handleLeaveRoom()}
      />
    );
  }

  if (screen === 'arena' && room) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-dvh items-center justify-center bg-[#060913] font-mono text-sm text-cyan-300">
            INITIALIZING 3D ARENA ENGINE...
          </div>
        }
      >
        <ArenaScreen
          room={room}
          callsign={callsign || 'OPERATOR'}
          localPlayerId={localPlayerId}
          match={match}
          connectionState={connectionState}
          killFeed={killFeed}
          lastShotResult={lastShotResult}
          onExit={() => {
            if (match && !room.isLocalPreview) {
              void handleLeaveRoom();
            } else {
              setScreen('lobby');
            }
          }}
        />
      </Suspense>
    );
  }

  if (screen === 'create-room') {
    return (
      <CreateRoomScreen
        initialCallsign={callsign}
        capabilities={capabilities}
        isSubmitting={isSubmitting}
        serverError={createError}
        onBack={() => {
          setCreateError(null);
          setScreen('main-menu');
        }}
        onCreate={(cs, cfg) => void handleCreateRoom(cs, cfg)}
      />
    );
  }

  if (screen === 'join-room') {
    return (
      <JoinRoomScreen
        initialCallsign={callsign}
        initialRoomCode={initialInviteCode}
        capabilities={capabilities}
        isSubmitting={isSubmitting}
        serverError={joinError}
        onBack={() => {
          setJoinError(null);
          setScreen('main-menu');
        }}
        onJoinRoom={(cs, code) => void handleJoinLiveRoom(cs, code)}
        onJoinOfflinePractice={handleJoinOfflinePractice}
      />
    );
  }

  if (screen === 'lobby' && room) {
    return (
      <LobbyScreen
        room={room}
        localPlayerId={localPlayerId}
        capabilities={capabilities}
        connectionState={connectionState}
        lobbyError={lobbyError}
        onLeave={() => void handleLeaveRoom()}
        onToggleReady={() => void handleToggleReady()}
        onSwitchTeam={() => void handleSwitchTeam()}
        onSetMode={(m) => void handleSetMode(m)}
        onKickPlayer={(id) => void handleKickPlayer(id)}
        onCloseRoom={() => void handleCloseRoom()}
        onAddSimPlayer={() =>
          setRoom((prev) =>
            prev ? localPreviewTransport.addSimulatedPlayer(prev) : prev,
          )
        }
        onRemoveSimPlayer={(id) =>
          setRoom((prev) =>
            prev ? localPreviewTransport.removeSimulatedPlayer(prev, id) : prev,
          )
        }
        onClearSimPlayers={() =>
          setRoom((prev) =>
            prev ? localPreviewTransport.clearSimulatedPlayers(prev) : prev,
          )
        }
        onOpenDeviceCheck={() => openDeviceCheckFrom('lobby')}
        onStartGame={() => void handleStartGame()}
      />
    );
  }

  return (
    <div className="flex min-h-dvh flex-col">
      {globalBanner ? (
        <div
          role="alert"
          className="safe-x border-b border-amber-400/40 bg-amber-500/15 py-2.5 text-center font-mono text-xs font-semibold text-amber-200"
        >
          {globalBanner}
        </div>
      ) : null}
      <MainMenuScreen
        callsign={callsign}
        capabilities={capabilities}
        onCreateRoom={() => {
          setGlobalBanner(null);
          setScreen('create-room');
        }}
        onJoinRoom={() => {
          setGlobalBanner(null);
          setScreen('join-room');
        }}
        onOpenDeviceCheck={() => openDeviceCheckFrom('main-menu')}
      />
    </div>
  );
}

export default App;
