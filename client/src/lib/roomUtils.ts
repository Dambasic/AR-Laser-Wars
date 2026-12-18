import type { GameMode, PlayerSlot, RoomConfig, RoomState, TeamId } from '@shared/types';

// Unambiguous uppercase alphanumeric alphabet (excludes 0/O, 1/I/L)
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

const SIMULATED_CALLSIGNS = [
  'NOVA-7',
  'VIPER-X',
  'SPECTRE',
  'PULSE-9',
  'KESTREL',
  'AETHER',
  'ORION-4',
  'STRIKER',
];

const SIMULATED_DEVICES = [
  'iOS Safari',
  'Android Chrome',
  'iOS Safari',
  'Android Chrome',
];

export function generateRoomCode(length = 6): string {
  let code = '';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    return code;
  }
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function validateCallsign(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length < 2) {
    return 'Callsign must be at least 2 characters.';
  }
  if (trimmed.length > 16) {
    return 'Callsign cannot exceed 16 characters.';
  }
  return null;
}

export function validateRoomCode(raw: string): string | null {
  const normalized = normalizeRoomCode(raw);
  if (normalized.length !== 6) {
    return 'Enter the 6-character private room code (letters & numbers).';
  }
  return null;
}

const CALLSIGN_STORAGE_KEY = 'ar-laser-wars:callsign';

export function loadSavedCallsign(): string {
  try {
    return localStorage.getItem(CALLSIGN_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveCallsign(callsign: string): void {
  try {
    localStorage.setItem(CALLSIGN_STORAGE_KEY, callsign.trim());
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function createInitialRoom(params: {
  callsign: string;
  config: RoomConfig;
  deviceLabel: string;
  code?: string;
  isHost?: boolean;
}): RoomState {
  const {
    callsign,
    config,
    deviceLabel,
    code = generateRoomCode(),
    isHost = true,
  } = params;

  const initialTeam: TeamId = config.mode === 'tdm' ? 'alpha' : 'solo';

  const localPlayer: PlayerSlot = {
    slotIndex: 0,
    id: 'local-player',
    callsign: callsign.trim(),
    team: initialTeam,
    isHost,
    isReady: isHost,
    isSimulated: false,
    deviceLabel,
    connected: true,
  };

  return {
    code,
    config,
    status: 'lobby',
    players: [localPlayer],
    createdAt: new Date().toISOString(),
    isLocalPreview: true,
  };
}

/**
 * Picks the next open slot index (0..maxPlayers-1) and balanced team for TDM.
 */
export function addSimulatedPlayer(room: RoomState): RoomState {
  if (room.players.length >= room.config.maxPlayers) {
    return room;
  }

  const usedSlots = new Set(room.players.map((p) => p.slotIndex));
  let nextSlot = -1;
  for (let i = 0; i < room.config.maxPlayers; i++) {
    if (!usedSlots.has(i)) {
      nextSlot = i;
      break;
    }
  }
  if (nextSlot === -1) return room;

  const usedNames = new Set(room.players.map((p) => p.callsign.toUpperCase()));
  const nextName =
    SIMULATED_CALLSIGNS.find((c) => !usedNames.has(c)) ??
    `UNIT-${nextSlot + 1}`;

  let team: TeamId = 'solo';
  if (room.config.mode === 'tdm') {
    const alphaCount = room.players.filter((p) => p.team === 'alpha').length;
    const bravoCount = room.players.filter((p) => p.team === 'bravo').length;
    const maxPerTeam = Math.ceil(room.config.maxPlayers / 2);
    if (bravoCount <= alphaCount && bravoCount < maxPerTeam) {
      team = 'bravo';
    } else {
      team = alphaCount < maxPerTeam ? 'alpha' : 'bravo';
    }
  }

  const simPlayer: PlayerSlot = {
    slotIndex: nextSlot,
    id: `sim-${Date.now()}-${nextSlot}`,
    callsign: nextName,
    team,
    isHost: false,
    isReady: true,
    isSimulated: true,
    deviceLabel: SIMULATED_DEVICES[nextSlot % SIMULATED_DEVICES.length],
    connected: true,
  };

  return {
    ...room,
    players: [...room.players, simPlayer].sort(
      (a, b) => a.slotIndex - b.slotIndex,
    ),
  };
}

export function getModeLabel(mode: GameMode): string {
  return mode === 'tdm' ? 'Team Battle' : 'Free-For-All';
}

const SESSION_TOKEN_KEY = 'ar-laser-wars:session-token';

/**
 * Per-tab unique session token stored in sessionStorage so opening two tabs
 * on the same browser acts as two distinct multiplayer sessions while tab
 * refreshes preserve identity for reconnection.
 */
export function getOrCreateSessionToken(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (existing && existing.length >= 8) {
      return existing;
    }
    const generated =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? `sess_${crypto.randomUUID()}`
        : `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(SESSION_TOKEN_KEY, generated);
    return generated;
  } catch {
    return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}
