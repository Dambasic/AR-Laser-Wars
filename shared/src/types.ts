export type GameMode = 'ffa' | 'tdm';

export type TeamId = 'alpha' | 'bravo' | 'solo';

export type RoomStatus = 'lobby' | 'loading' | 'active' | 'ended' | 'closed';

export type ScreenId =
  | 'main-menu'
  | 'create-room'
  | 'join-room'
  | 'lobby'
  | 'device-check'
  | 'match-loading'
  | 'arena'
  | 'results';

export interface RoomConfig {
  roomName: string;
  mode: GameMode;
  maxPlayers: number; // 2..8
  durationMinutes: 3 | 5 | 10;
  scoreLimit: 15 | 25 | 50;
  friendlyFire: boolean;
  respawnEnabled: boolean;
}

export interface PlayerSlot {
  slotIndex: number; // 0..7
  id: string;
  callsign: string;
  team: TeamId;
  isHost: boolean;
  isReady: boolean;
  isSimulated: boolean;
  deviceLabel: string;
  connected: boolean;
}

export interface RoomState {
  code: string;
  config: RoomConfig;
  status: RoomStatus;
  players: PlayerSlot[];
  createdAt: string;
  isLocalPreview: boolean;
}

export type PlayerMatchStatus =
  | 'alive'
  | 'eliminated'
  | 'respawning'
  | 'disconnected';

export interface PlayerTrackingTelemetry {
  detectionStatus: 'idle' | 'loading' | 'active' | 'paused' | 'unavailable' | 'error';
  detectedCount: number;
  motionStatus: string;
  trackingQuality: 'good' | 'fair' | 'low' | 'none';
  worldCoordinatesSupported: false;
}

export interface MatchPlayerState {
  id: string;
  callsign: string;
  team: TeamId;
  health: number;
  maxHealth: number;
  ammo: number;
  maxAmmo: number;
  score: number;
  kills: number;
  deaths: number;
  isConnected: boolean;
  isReady: boolean;
  isHost: boolean;
  isReloading: boolean;
  matchStatus: PlayerMatchStatus;
  respawnAtMs: number | null;
  tracking: PlayerTrackingTelemetry | null;
}

export interface TeamScores {
  alpha: number;
  bravo: number;
}

export interface KillFeedEntry {
  id: string;
  timestampMs: number;
  shooterId: string;
  shooterCallsign: string;
  targetId: string;
  targetCallsign: string;
  kind: 'hit' | 'eliminated' | 'respawned';
}

export interface MatchState {
  matchId: string;
  roomCode: string;
  mode: GameMode;
  status: 'loading' | 'active' | 'ended';
  startedAtMs: number;
  endsAtMs: number;
  remainingSeconds: number;
  scoreLimit: number;
  respawnEnabled: boolean;
  teamScores: TeamScores;
  players: MatchPlayerState[];
}

export interface MatchResultPlayerEntry {
  playerId: string;
  callsign: string;
  team: TeamId;
  score: number;
  kills: number;
  deaths: number;
  rank: number;
}

export interface MatchResultSummary {
  matchId: string;
  roomCode: string;
  roomName: string;
  mode: GameMode;
  winnerLabel: string;
  winnerTeam: TeamId | null;
  winnerPlayerId: string | null;
  reason: 'score-limit' | 'time-expired' | 'host-ended' | 'forfeit';
  durationSeconds: number;
  teamScores: TeamScores;
  standings: MatchResultPlayerEntry[];
  endedAt: string;
}

export type BrowserPlatform = 'ios-safari' | 'android-chrome' | 'desktop' | 'other';

export interface DeviceCapabilitySummary {
  isSecureContext: boolean;
  hasCameraApi: boolean;
  hasWebGL: boolean;
  hasWebGL2: boolean;
  hasWasm: boolean;
  hasWebAudio: boolean;
  hasDeviceOrientation: boolean;
  hasDeviceMotion: boolean;
  requiresMotionPermission: boolean;
  userAgentPlatform: BrowserPlatform;
}

export type CheckStatus = 'checking' | 'supported' | 'fallback' | 'unsupported' | 'pending';

export type CameraPermissionStatus =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'no-camera'
  | 'insecure-context'
  | 'error';

export type WebXrArStatus =
  | 'checking'
  | 'supported'
  | 'unsupported-ios'
  | 'unsupported';

export interface ArCompatibilityReport {
  summary: DeviceCapabilitySummary;
  cameraPermission: CameraPermissionStatus;
  cameraDeviceCount: number;
  cameraResolutionLabel: string | null;
  cameraErrorDetail: string | null;
  webXrArStatus: WebXrArStatus;
  motionPermissionStatus:
    | 'not-required'
    | 'prompt-required'
    | 'granted'
    | 'denied'
    | 'unsupported';
  recommendedPipeline:
    | 'webxr-plus-camera'
    | 'camera-imu-mediapipe'
    | 'desktop-preview'
    | 'blocked';
}
