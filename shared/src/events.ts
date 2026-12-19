import type {
  GameMode,
  MatchPlayerState,
  MatchResultSummary,
  MatchState,
  PlayerSlot,
  PlayerTrackingTelemetry,
  RoomConfig,
  RoomState,
  TeamId,
  TeamScores,
} from './types.js';

export interface AckSuccess<T = unknown> {
  ok: true;
  data: T;
}

export interface AckError {
  ok: false;
  code:
    | 'INVALID_INPUT'
    | 'INVALID_ROOM_CODE'
    | 'ROOM_NOT_FOUND'
    | 'ROOM_FULL'
    | 'MATCH_IN_PROGRESS'
    | 'DUPLICATE_SESSION'
    | 'UNAUTHORIZED'
    | 'RATE_LIMITED'
    | 'COOLDOWN'
    | 'RELOADING'
    | 'NO_AMMO'
    | 'NOT_ALIVE'
    | 'SERVER_ERROR';
  message: string;
}

export type SocketAck<T = unknown> = AckSuccess<T> | AckError;

export interface CreateRoomPayload {
  sessionToken: string;
  callsign: string;
  deviceLabel: string;
  config: RoomConfig;
}

export interface JoinRoomPayload {
  sessionToken: string;
  roomCode: string;
  callsign: string;
  deviceLabel: string;
}

export interface ReconnectRoomPayload {
  sessionToken: string;
  roomCode: string;
}

export interface RoomJoinedResponse {
  room: RoomState;
  playerId: string;
  match: MatchState | null;
}

export interface FireShotPayload {
  roomCode: string;
  shotId: string;
  claimedTargetId: string | null;
  hadPersonDetection: boolean;
  detectionConfidence: number | null;
}

export interface ShotResultPayload {
  shotId: string;
  shooterId: string;
  shooterCallsign: string;
  shooterAmmo: number;
  outcome:
    | 'hit'
    | 'eliminated'
    | 'miss'
    | 'friendly-fire-blocked'
    | 'target-unavailable';
  targetId: string | null;
  targetCallsign: string | null;
  damageApplied: number;
  targetHealthAfter: number | null;
  shooterScoreAfter: number;
  teamScores: TeamScores;
}

export interface ClientToServerEvents {
  'room:create': (
    payload: CreateRoomPayload,
    cb: (res: SocketAck<RoomJoinedResponse>) => void,
  ) => void;
  'room:join': (
    payload: JoinRoomPayload,
    cb: (res: SocketAck<RoomJoinedResponse>) => void,
  ) => void;
  'room:reconnect': (
    payload: ReconnectRoomPayload,
    cb: (res: SocketAck<RoomJoinedResponse>) => void,
  ) => void;
  'room:leave': (
    payload: { roomCode: string },
    cb?: (res: SocketAck<null>) => void,
  ) => void;
  'lobby:toggleReady': (
    payload: { roomCode: string },
    cb?: (res: SocketAck<RoomState>) => void,
  ) => void;
  'lobby:switchTeam': (
    payload: { roomCode: string; team?: TeamId },
    cb?: (res: SocketAck<RoomState>) => void,
  ) => void;
  'lobby:setMode': (
    payload: { roomCode: string; mode: GameMode },
    cb?: (res: SocketAck<RoomState>) => void,
  ) => void;
  'lobby:kickPlayer': (
    payload: { roomCode: string; targetPlayerId: string },
    cb?: (res: SocketAck<null>) => void,
  ) => void;
  'lobby:closeRoom': (
    payload: { roomCode: string },
    cb?: (res: SocketAck<null>) => void,
  ) => void;
  'lobby:startMatch': (
    payload: { roomCode: string },
    cb?: (res: SocketAck<null>) => void,
  ) => void;
  'game:fire': (
    payload: FireShotPayload,
    cb?: (res: SocketAck<ShotResultPayload>) => void,
  ) => void;
  'game:reload': (
    payload: { roomCode: string },
    cb?: (res: SocketAck<{ reloadDurationMs: number }>) => void,
  ) => void;
  'game:trackingUpdate': (payload: {
    roomCode: string;
    tracking: PlayerTrackingTelemetry;
  }) => void;
  'game:endMatch': (
    payload: { roomCode: string },
    cb?: (res: SocketAck<null>) => void,
  ) => void;
  'match:returnToLobby': (
    payload: { roomCode: string },
    cb?: (res: SocketAck<RoomState>) => void,
  ) => void;
}

export interface ServerToClientEvents {
  'room:state': (room: RoomState) => void;
  'room:playerJoined': (payload: { roomCode: string; player: PlayerSlot }) => void;
  'room:playerDisconnected': (payload: {
    roomCode: string;
    playerId: string;
    callsign: string;
  }) => void;
  'room:playerReconnected': (payload: {
    roomCode: string;
    playerId: string;
    callsign: string;
  }) => void;
  'room:kicked': (payload: { roomCode: string; reason: string }) => void;
  'room:closed': (payload: { roomCode: string; reason: string }) => void;
  'match:loading': (payload: {
    roomCode: string;
    matchId: string;
    countdownSeconds: number;
  }) => void;
  'match:started': (match: MatchState) => void;
  'match:state': (match: MatchState) => void;
  'match:timer': (payload: {
    matchId: string;
    remainingSeconds: number;
  }) => void;
  'game:playerFired': (payload: {
    shooterId: string;
    shooterCallsign: string;
    ammoRemaining: number;
  }) => void;
  'game:shotResult': (payload: ShotResultPayload) => void;
  'game:playerHealthChanged': (payload: {
    playerId: string;
    health: number;
    maxHealth: number;
    byPlayerId: string | null;
  }) => void;
  'game:playerEliminated': (payload: {
    targetId: string;
    targetCallsign: string;
    shooterId: string;
    shooterCallsign: string;
    respawnAtMs: number | null;
  }) => void;
  'game:playerRespawned': (payload: {
    playerId: string;
    callsign: string;
    player: MatchPlayerState;
  }) => void;
  'game:playerScoreChanged': (payload: {
    playerId: string;
    score: number;
    kills: number;
    deaths: number;
    teamScores: TeamScores;
  }) => void;
  'game:reloadCompleted': (payload: {
    playerId: string;
    ammo: number;
    maxAmmo: number;
  }) => void;
  'match:ended': (summary: MatchResultSummary) => void;
}
