import crypto from 'node:crypto';
import type { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  CreateRoomPayload,
  FireShotPayload,
  JoinRoomPayload,
  ReconnectRoomPayload,
  RoomJoinedResponse,
  ServerToClientEvents,
  ShotResultPayload,
  SocketAck,
} from '../../shared/src/events.js';
import type {
  GameMode,
  MatchPlayerState,
  MatchResultPlayerEntry,
  MatchResultSummary,
  MatchState,
  PlayerSlot,
  PlayerTrackingTelemetry,
  RoomConfig,
  RoomState,
  TeamId,
  TeamScores,
} from '../../shared/src/types.js';
import type { SupabaseRepository } from './persistence/supabaseRepo.js';

const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const MAX_ROOM_PLAYERS = 8;
const FIRE_COOLDOWN_MS = 220;
const RELOAD_DURATION_MS = 1350;
const DAMAGE_PER_HIT = 25;
const MAX_AMMO = 12;
const MAX_HEALTH = 100;
const RESPAWN_DELAY_MS = 3000;
const MATCH_LOADING_MS = 1600;
const DISCONNECT_GRACE_MS = 20_000;

interface InternalPlayer extends PlayerSlot {
  sessionToken: string;
  socketId: string | null;
  disconnectTimer: NodeJS.Timeout | null;
}

interface InternalMatchPlayer extends MatchPlayerState {
  lastFireAtMs: number;
  seenShotIds: Set<string>;
  reloadTimer: NodeJS.Timeout | null;
  respawnTimer: NodeJS.Timeout | null;
}

interface InternalMatch {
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
  players: Map<string, InternalMatchPlayer>;
  loadingTimer: NodeJS.Timeout | null;
  tickTimer: NodeJS.Timeout | null;
}

interface InternalRoom {
  code: string;
  config: RoomConfig;
  status: RoomState['status'];
  createdAt: string;
  players: InternalPlayer[];
  match: InternalMatch | null;
  lastResult: MatchResultSummary | null;
}

function normalizeCode(raw: string): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

function sanitizeCallsign(raw: string): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 16);
}

function sanitizeRoomName(raw: string): string {
  const cleaned = String(raw ?? '').trim().slice(0, 24);
  return cleaned.length >= 2 ? cleaned : 'SECTOR-01 ARENA';
}

export class RoomManager {
  private readonly rooms = new Map<string, InternalRoom>();
  private readonly socketIndex = new Map<
    string,
    { roomCode: string; playerId: string }
  >();

  constructor(
    private readonly io: Server<ClientToServerEvents, ServerToClientEvents>,
    private readonly repo: SupabaseRepository,
  ) {}

  getRoomCount(): number {
    return this.rooms.size;
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 25; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    return `AR${crypto.randomInt(1000, 9999)}`;
  }

  private toPublicRoom(room: InternalRoom): RoomState {
    return {
      code: room.code,
      config: room.config,
      status: room.status,
      createdAt: room.createdAt,
      isLocalPreview: false,
      players: room.players
        .map((p): PlayerSlot => ({
          slotIndex: p.slotIndex,
          id: p.id,
          callsign: p.callsign,
          team: p.team,
          isHost: p.isHost,
          isReady: p.isReady,
          isSimulated: false,
          deviceLabel: p.deviceLabel,
          connected: p.connected,
        }))
        .sort((a, b) => a.slotIndex - b.slotIndex),
    };
  }

  private toPublicMatch(match: InternalMatch | null): MatchState | null {
    if (!match) return null;
    return {
      matchId: match.matchId,
      roomCode: match.roomCode,
      mode: match.mode,
      status: match.status,
      startedAtMs: match.startedAtMs,
      endsAtMs: match.endsAtMs,
      remainingSeconds: match.remainingSeconds,
      scoreLimit: match.scoreLimit,
      respawnEnabled: match.respawnEnabled,
      teamScores: { ...match.teamScores },
      players: Array.from(match.players.values()).map(
        ({
          lastFireAtMs: _lf,
          seenShotIds: _ss,
          reloadTimer: _rt,
          respawnTimer: _rpt,
          ...pub
        }) => pub,
      ),
    };
  }

  private nextOpenSlot(room: InternalRoom): number {
    const used = new Set(room.players.map((p) => p.slotIndex));
    for (let i = 0; i < room.config.maxPlayers; i++) {
      if (!used.has(i)) return i;
    }
    return -1;
  }

  private pickTeamForJoin(room: InternalRoom): TeamId {
    if (room.config.mode !== 'tdm') return 'solo';
    const alpha = room.players.filter((p) => p.team === 'alpha').length;
    const bravo = room.players.filter((p) => p.team === 'bravo').length;
    const maxAlpha = Math.ceil(room.config.maxPlayers / 2);
    const maxBravo = Math.floor(room.config.maxPlayers / 2);
    if (alpha <= bravo && alpha < maxAlpha) return 'alpha';
    if (bravo < maxBravo) return 'bravo';
    return 'alpha';
  }

  private validateConfig(raw: RoomConfig): RoomConfig {
    const mode: GameMode = raw?.mode === 'ffa' ? 'ffa' : 'tdm';
    const maxPlayers = Math.max(
      2,
      Math.min(MAX_ROOM_PLAYERS, Math.round(Number(raw?.maxPlayers) || 8)),
    );
    const durationMinutes =
      raw?.durationMinutes === 3 || raw?.durationMinutes === 10
        ? raw.durationMinutes
        : 5;
    const scoreLimit =
      raw?.scoreLimit === 15 || raw?.scoreLimit === 50 ? raw.scoreLimit : 25;

    return {
      roomName: sanitizeRoomName(raw?.roomName),
      mode,
      maxPlayers,
      durationMinutes,
      scoreLimit,
      friendlyFire: mode === 'tdm' ? Boolean(raw?.friendlyFire) : false,
      respawnEnabled:
        typeof raw?.respawnEnabled === 'boolean' ? raw.respawnEnabled : true,
    };
  }

  private cleanupSocketBinding(socketId: string): void {
    const prev = this.socketIndex.get(socketId);
    if (prev) {
      this.socketIndex.delete(socketId);
    }
  }

  async createRoom(
    socketId: string,
    payload: CreateRoomPayload,
  ): Promise<SocketAck<RoomJoinedResponse>> {
    const sessionToken = String(payload?.sessionToken ?? '').trim();
    const callsign = sanitizeCallsign(payload?.callsign);
    const deviceLabel = String(payload?.deviceLabel ?? 'Browser').slice(0, 32);

    if (sessionToken.length < 6 || callsign.length < 2) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Valid session token and callsign (2-16 chars) are required.',
      };
    }

    // Leave any prior room bound to this socket
    this.removeSocketFromAnyRoom(socketId);

    const code = this.generateUniqueCode();
    const config = this.validateConfig(payload.config);
    const playerId = `p_${crypto.randomUUID().slice(0, 8)}`;

    const host: InternalPlayer = {
      slotIndex: 0,
      id: playerId,
      sessionToken,
      socketId,
      callsign,
      team: config.mode === 'tdm' ? 'alpha' : 'solo',
      isHost: true,
      isReady: true,
      isSimulated: false,
      deviceLabel,
      connected: true,
      disconnectTimer: null,
    };

    const room: InternalRoom = {
      code,
      config,
      status: 'lobby',
      createdAt: new Date().toISOString(),
      players: [host],
      match: null,
      lastResult: null,
    };

    this.rooms.set(code, room);
    this.socketIndex.set(socketId, { roomCode: code, playerId });

    const sock = this.io.sockets.sockets.get(socketId);
    await sock?.join(code);

    void this.repo
      .upsertPlayer(sessionToken, callsign, deviceLabel)
      .then(() => this.repo.recordRoomCreated(this.toPublicRoom(room), sessionToken));

    return {
      ok: true,
      data: {
        room: this.toPublicRoom(room),
        playerId,
        match: null,
      },
    };
  }

  async joinRoom(
    socketId: string,
    payload: JoinRoomPayload,
  ): Promise<SocketAck<RoomJoinedResponse>> {
    const sessionToken = String(payload?.sessionToken ?? '').trim();
    const code = normalizeCode(payload?.roomCode);
    const callsign = sanitizeCallsign(payload?.callsign);
    const deviceLabel = String(payload?.deviceLabel ?? 'Browser').slice(0, 32);

    if (sessionToken.length < 6 || callsign.length < 2) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Valid session token and callsign (2-16 chars) are required.',
      };
    }

    if (!/^[A-Z0-9]{6}$/.test(code)) {
      return {
        ok: false,
        code: 'INVALID_ROOM_CODE',
        message: 'Room code must be 6 alphanumeric characters.',
      };
    }

    const room = this.rooms.get(code);
    if (!room || room.status === 'closed') {
      return {
        ok: false,
        code: 'ROOM_NOT_FOUND',
        message: `No active room found for code ${code}.`,
      };
    }

    // Check existing session in this room
    const existing = room.players.find((p) => p.sessionToken === sessionToken);
    if (existing) {
      if (existing.connected && existing.socketId && existing.socketId !== socketId) {
        return {
          ok: false,
          code: 'DUPLICATE_SESSION',
          message:
            'This browser session is already active in this room in another tab.',
        };
      }
      return this.attachReconnect(socketId, room, existing, callsign, deviceLabel);
    }

    if (room.status === 'active' || room.status === 'loading') {
      return {
        ok: false,
        code: 'MATCH_IN_PROGRESS',
        message: 'Match is already in progress in this room.',
      };
    }

    if (room.players.length >= room.config.maxPlayers) {
      return {
        ok: false,
        code: 'ROOM_FULL',
        message: `Room ${code} is full (${room.config.maxPlayers}/${room.config.maxPlayers} players).`,
      };
    }

    const slotIndex = this.nextOpenSlot(room);
    if (slotIndex === -1) {
      return {
        ok: false,
        code: 'ROOM_FULL',
        message: `Room ${code} has no open player slots.`,
      };
    }

    this.removeSocketFromAnyRoom(socketId);

    const playerId = `p_${crypto.randomUUID().slice(0, 8)}`;
    const newPlayer: InternalPlayer = {
      slotIndex,
      id: playerId,
      sessionToken,
      socketId,
      callsign,
      team: this.pickTeamForJoin(room),
      isHost: false,
      isReady: false,
      isSimulated: false,
      deviceLabel,
      connected: true,
      disconnectTimer: null,
    };

    room.players.push(newPlayer);
    this.socketIndex.set(socketId, { roomCode: code, playerId });

    const sock = this.io.sockets.sockets.get(socketId);
    await sock?.join(code);

    const pubRoom = this.toPublicRoom(room);
    const pubSlot = pubRoom.players.find((p) => p.id === playerId)!;
    this.io.to(code).emit('room:playerJoined', { roomCode: code, player: pubSlot });
    this.io.to(code).emit('room:state', pubRoom);

    void this.repo.upsertPlayer(sessionToken, callsign, deviceLabel);

    return {
      ok: true,
      data: {
        room: pubRoom,
        playerId,
        match: this.toPublicMatch(room.match),
      },
    };
  }

  async reconnectRoom(
    socketId: string,
    payload: ReconnectRoomPayload,
  ): Promise<SocketAck<RoomJoinedResponse>> {
    const sessionToken = String(payload?.sessionToken ?? '').trim();
    const code = normalizeCode(payload?.roomCode);
    const room = this.rooms.get(code);

    if (!room || room.status === 'closed') {
      return {
        ok: false,
        code: 'ROOM_NOT_FOUND',
        message: 'Room is no longer active.',
      };
    }

    const existing = room.players.find((p) => p.sessionToken === sessionToken);
    if (!existing) {
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        message: 'No matching player session found in this room.',
      };
    }

    return this.attachReconnect(
      socketId,
      room,
      existing,
      existing.callsign,
      existing.deviceLabel,
    );
  }

  private async attachReconnect(
    socketId: string,
    room: InternalRoom,
    player: InternalPlayer,
    callsign: string,
    deviceLabel: string,
  ): Promise<SocketAck<RoomJoinedResponse>> {
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }

    if (player.socketId && player.socketId !== socketId) {
      this.cleanupSocketBinding(player.socketId);
    }

    player.socketId = socketId;
    player.connected = true;
    player.callsign = callsign;
    player.deviceLabel = deviceLabel;

    this.socketIndex.set(socketId, { roomCode: room.code, playerId: player.id });
    const sock = this.io.sockets.sockets.get(socketId);
    await sock?.join(room.code);

    if (room.match) {
      const mp = room.match.players.get(player.id);
      if (mp) {
        mp.isConnected = true;
        if (mp.matchStatus === 'disconnected') {
          mp.matchStatus = mp.health > 0 ? 'alive' : 'eliminated';
        }
        this.io.to(room.code).emit('match:state', this.toPublicMatch(room.match)!);
      }
    }

    const pubRoom = this.toPublicRoom(room);
    this.io.to(room.code).emit('room:playerReconnected', {
      roomCode: room.code,
      playerId: player.id,
      callsign: player.callsign,
    });
    this.io.to(room.code).emit('room:state', pubRoom);

    return {
      ok: true,
      data: {
        room: pubRoom,
        playerId: player.id,
        match: this.toPublicMatch(room.match),
      },
    };
  }

  private getBinding(socketId: string): {
    room: InternalRoom;
    player: InternalPlayer;
  } | null {
    const binding = this.socketIndex.get(socketId);
    if (!binding) return null;
    const room = this.rooms.get(binding.roomCode);
    if (!room) return null;
    const player = room.players.find((p) => p.id === binding.playerId);
    if (!player) return null;
    return { room, player };
  }

  toggleReady(socketId: string, roomCode: string): SocketAck<RoomState> {
    const bound = this.getBinding(socketId);
    if (!bound || bound.room.code !== normalizeCode(roomCode)) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'Not in this room.' };
    }
    if (bound.room.status !== 'lobby') {
      return {
        ok: false,
        code: 'MATCH_IN_PROGRESS',
        message: 'Cannot change ready state while match is active.',
      };
    }

    bound.player.isReady = !bound.player.isReady;
    const pub = this.toPublicRoom(bound.room);
    this.io.to(bound.room.code).emit('room:state', pub);
    return { ok: true, data: pub };
  }

  switchTeam(
    socketId: string,
    roomCode: string,
    requestedTeam?: TeamId,
  ): SocketAck<RoomState> {
    const bound = this.getBinding(socketId);
    if (!bound || bound.room.code !== normalizeCode(roomCode)) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'Not in this room.' };
    }
    if (bound.room.status !== 'lobby') {
      return {
        ok: false,
        code: 'MATCH_IN_PROGRESS',
        message: 'Cannot switch teams during a match.',
      };
    }
    if (bound.room.config.mode !== 'tdm') {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Teams are only used in Team Battle mode.',
      };
    }

    const nextTeam: TeamId =
      requestedTeam === 'alpha' || requestedTeam === 'bravo'
        ? requestedTeam
        : bound.player.team === 'alpha'
          ? 'bravo'
          : 'alpha';

    if (nextTeam === bound.player.team) {
      return { ok: true, data: this.toPublicRoom(bound.room) };
    }

    const maxPerTeam =
      nextTeam === 'alpha'
        ? Math.ceil(bound.room.config.maxPlayers / 2)
        : Math.floor(bound.room.config.maxPlayers / 2);
    const currentCount = bound.room.players.filter(
      (p) => p.team === nextTeam,
    ).length;

    if (currentCount >= maxPerTeam) {
      return {
        ok: false,
        code: 'ROOM_FULL',
        message: `Team ${nextTeam === 'alpha' ? 'Blue' : 'Red'} is already full.`,
      };
    }

    bound.player.team = nextTeam;
    const pub = this.toPublicRoom(bound.room);
    this.io.to(bound.room.code).emit('room:state', pub);
    return { ok: true, data: pub };
  }

  setMode(
    socketId: string,
    roomCode: string,
    mode: GameMode,
  ): SocketAck<RoomState> {
    const bound = this.getBinding(socketId);
    if (!bound || bound.room.code !== normalizeCode(roomCode)) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'Not in this room.' };
    }
    if (!bound.player.isHost) {
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        message: 'Only the room host can change the game mode.',
      };
    }
    if (bound.room.status !== 'lobby') {
      return {
        ok: false,
        code: 'MATCH_IN_PROGRESS',
        message: 'Cannot change mode during a match.',
      };
    }

    const nextMode: GameMode = mode === 'ffa' ? 'ffa' : 'tdm';
    bound.room.config.mode = nextMode;

    if (nextMode === 'ffa') {
      for (const p of bound.room.players) {
        p.team = 'solo';
      }
    } else {
      bound.room.players.forEach((p, idx) => {
        p.team = idx % 2 === 0 ? 'alpha' : 'bravo';
      });
    }

    const pub = this.toPublicRoom(bound.room);
    this.io.to(bound.room.code).emit('room:state', pub);
    return { ok: true, data: pub };
  }

  kickPlayer(
    socketId: string,
    roomCode: string,
    targetPlayerId: string,
  ): SocketAck<null> {
    const bound = this.getBinding(socketId);
    if (!bound || bound.room.code !== normalizeCode(roomCode)) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'Not in this room.' };
    }
    if (!bound.player.isHost) {
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        message: 'Only the host can remove players.',
      };
    }
    if (targetPlayerId === bound.player.id) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Host cannot kick themselves.',
      };
    }

    const targetIdx = bound.room.players.findIndex((p) => p.id === targetPlayerId);
    if (targetIdx === -1) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: 'Target player not found in room.',
      };
    }

    const [removed] = bound.room.players.splice(targetIdx, 1);
    if (removed.disconnectTimer) {
      clearTimeout(removed.disconnectTimer);
    }
    if (removed.socketId) {
      this.cleanupSocketBinding(removed.socketId);
      const targetSock = this.io.sockets.sockets.get(removed.socketId);
      targetSock?.emit('room:kicked', {
        roomCode: bound.room.code,
        reason: 'Removed from room by host.',
      });
      void targetSock?.leave(bound.room.code);
    }

    const pub = this.toPublicRoom(bound.room);
    this.io.to(bound.room.code).emit('room:state', pub);
    return { ok: true, data: null };
  }

  closeRoom(socketId: string, roomCode: string): SocketAck<null> {
    const bound = this.getBinding(socketId);
    if (!bound || bound.room.code !== normalizeCode(roomCode)) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'Not in this room.' };
    }
    if (!bound.player.isHost) {
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        message: 'Only the host can close the room.',
      };
    }

    this.destroyRoom(bound.room, 'Room closed by host.');
    return { ok: true, data: null };
  }

  private destroyRoom(room: InternalRoom, reason: string): void {
    this.clearMatchTimers(room.match);
    room.status = 'closed';

    for (const p of room.players) {
      if (p.disconnectTimer) {
        clearTimeout(p.disconnectTimer);
        p.disconnectTimer = null;
      }
      if (p.socketId) {
        this.cleanupSocketBinding(p.socketId);
        const sock = this.io.sockets.sockets.get(p.socketId);
        void sock?.leave(room.code);
      }
    }

    this.io.to(room.code).emit('room:closed', { roomCode: room.code, reason });
    this.rooms.delete(room.code);
    void this.repo.updateRoomStatus(room.code, 'closed');
  }

  leaveRoom(socketId: string): void {
    this.removeSocketFromAnyRoom(socketId);
  }

  private removeSocketFromAnyRoom(socketId: string): void {
    const bound = this.getBinding(socketId);
    if (!bound) return;

    const { room, player } = bound;
    this.cleanupSocketBinding(socketId);
    const sock = this.io.sockets.sockets.get(socketId);
    void sock?.leave(room.code);

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }

    const idx = room.players.findIndex((p) => p.id === player.id);
    if (idx !== -1) {
      room.players.splice(idx, 1);
    }

    if (room.match) {
      const mp = room.match.players.get(player.id);
      if (mp) {
        if (mp.reloadTimer) clearTimeout(mp.reloadTimer);
        if (mp.respawnTimer) clearTimeout(mp.respawnTimer);
        mp.isConnected = false;
        mp.matchStatus = 'disconnected';
      }
    }

    if (room.players.length === 0) {
      this.destroyRoom(room, 'All players left the room.');
      return;
    }

    if (player.isHost) {
      const nextHost =
        room.players.find((p) => p.connected) ?? room.players[0];
      nextHost.isHost = true;
      nextHost.isReady = true;
      if (room.match) {
        const nextMp = room.match.players.get(nextHost.id);
        if (nextMp) nextMp.isHost = true;
      }
    }

    const pubRoom = this.toPublicRoom(room);
    this.io.to(room.code).emit('room:playerDisconnected', {
      roomCode: room.code,
      playerId: player.id,
      callsign: player.callsign,
    });
    this.io.to(room.code).emit('room:state', pubRoom);
    if (room.match && room.match.status === 'active') {
      this.io.to(room.code).emit('match:state', this.toPublicMatch(room.match)!);
    }
  }

  handleDisconnect(socketId: string): void {
    const bound = this.getBinding(socketId);
    if (!bound) return;

    const { room, player } = bound;
    this.cleanupSocketBinding(socketId);
    player.socketId = null;
    player.connected = false;

    if (room.match) {
      const mp = room.match.players.get(player.id);
      if (mp) {
        mp.isConnected = false;
        mp.matchStatus = 'disconnected';
        this.io.to(room.code).emit('match:state', this.toPublicMatch(room.match)!);
      }
    }

    this.io.to(room.code).emit('room:playerDisconnected', {
      roomCode: room.code,
      playerId: player.id,
      callsign: player.callsign,
    });
    this.io.to(room.code).emit('room:state', this.toPublicRoom(room));

    // Grace period for temporary mobile network drops
    player.disconnectTimer = setTimeout(() => {
      if (player.connected) return;
      const idx = room.players.findIndex((p) => p.id === player.id);
      if (idx !== -1 && room.status === 'lobby') {
        room.players.splice(idx, 1);
        if (room.players.length === 0) {
          this.destroyRoom(room, 'Room expired after players disconnected.');
          return;
        }
        if (player.isHost) {
          const nextHost =
            room.players.find((p) => p.connected) ?? room.players[0];
          nextHost.isHost = true;
          nextHost.isReady = true;
        }
        this.io.to(room.code).emit('room:state', this.toPublicRoom(room));
      }
    }, DISCONNECT_GRACE_MS);
  }

  startMatch(socketId: string, roomCode: string): SocketAck<null> {
    const bound = this.getBinding(socketId);
    if (!bound || bound.room.code !== normalizeCode(roomCode)) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'Not in this room.' };
    }
    if (!bound.player.isHost) {
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        message: 'Only the host can start the match.',
      };
    }
    if (bound.room.status !== 'lobby') {
      return {
        ok: false,
        code: 'MATCH_IN_PROGRESS',
        message: 'Match is already starting or active.',
      };
    }

    const room = bound.room;
    const matchId = `m_${crypto.randomUUID().slice(0, 10)}`;
    const durationSec = room.config.durationMinutes * 60;
    const matchPlayers = new Map<string, InternalMatchPlayer>();

    for (const p of room.players) {
      matchPlayers.set(p.id, {
        id: p.id,
        callsign: p.callsign,
        team: p.team,
        health: MAX_HEALTH,
        maxHealth: MAX_HEALTH,
        ammo: MAX_AMMO,
        maxAmmo: MAX_AMMO,
        score: 0,
        kills: 0,
        deaths: 0,
        isConnected: p.connected,
        isReady: p.isReady,
        isHost: p.isHost,
        isReloading: false,
        matchStatus: p.connected ? 'alive' : 'disconnected',
        respawnAtMs: null,
        tracking: null,
        lastFireAtMs: 0,
        seenShotIds: new Set<string>(),
        reloadTimer: null,
        respawnTimer: null,
      });
    }

    const match: InternalMatch = {
      matchId,
      roomCode: room.code,
      mode: room.config.mode,
      status: 'loading',
      startedAtMs: Date.now(),
      endsAtMs: Date.now() + durationSec * 1000,
      remainingSeconds: durationSec,
      scoreLimit: room.config.scoreLimit,
      respawnEnabled: room.config.respawnEnabled,
      teamScores: { alpha: 0, bravo: 0 },
      players: matchPlayers,
      loadingTimer: null,
      tickTimer: null,
    };

    room.match = match;
    room.status = 'loading';
    void this.repo.updateRoomStatus(room.code, 'loading');

    this.io.to(room.code).emit('room:state', this.toPublicRoom(room));
    this.io.to(room.code).emit('match:loading', {
      roomCode: room.code,
      matchId,
      countdownSeconds: Math.ceil(MATCH_LOADING_MS / 1000),
    });

    match.loadingTimer = setTimeout(() => {
      if (room.status === 'closed' || room.match !== match) return;
      match.status = 'active';
      match.startedAtMs = Date.now();
      match.endsAtMs = match.startedAtMs + durationSec * 1000;
      room.status = 'active';
      void this.repo.updateRoomStatus(room.code, 'active');

      const pubMatch = this.toPublicMatch(match)!;
      this.io.to(room.code).emit('room:state', this.toPublicRoom(room));
      this.io.to(room.code).emit('match:started', pubMatch);

      match.tickTimer = setInterval(() => {
        if (match.status !== 'active') return;
        match.remainingSeconds = Math.max(0, match.remainingSeconds - 1);
        this.io.to(room.code).emit('match:timer', {
          matchId: match.matchId,
          remainingSeconds: match.remainingSeconds,
        });
        if (match.remainingSeconds <= 0) {
          this.finishMatch(room, 'time-expired');
        }
      }, 1000);
    }, MATCH_LOADING_MS);

    return { ok: true, data: null };
  }

  fireShot(
    socketId: string,
    payload: FireShotPayload,
  ): SocketAck<ShotResultPayload> {
    const bound = this.getBinding(socketId);
    if (!bound || bound.room.code !== normalizeCode(payload?.roomCode)) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'Not in this room.' };
    }

    const { room, player } = bound;
    const match = room.match;
    if (!match || match.status !== 'active') {
      return {
        ok: false,
        code: 'MATCH_IN_PROGRESS',
        message: 'No active match in progress.',
      };
    }

    const shooter = match.players.get(player.id);
    if (!shooter || shooter.matchStatus !== 'alive') {
      return {
        ok: false,
        code: 'NOT_ALIVE',
        message: 'Cannot fire while eliminated or respawning.',
      };
    }

    const shotId = String(payload?.shotId ?? '').trim();
    if (!shotId || shooter.seenShotIds.has(shotId)) {
      return {
        ok: false,
        code: 'COOLDOWN',
        message: 'Duplicate or invalid shot submission.',
      };
    }

    if (shooter.isReloading) {
      return {
        ok: false,
        code: 'RELOADING',
        message: 'Cannot fire while reloading.',
      };
    }

    const now = Date.now();
    if (now - shooter.lastFireAtMs < FIRE_COOLDOWN_MS) {
      return {
        ok: false,
        code: 'COOLDOWN',
        message: 'Weapon cooldown active.',
      };
    }

    if (shooter.ammo <= 0) {
      return {
        ok: false,
        code: 'NO_AMMO',
        message: 'Magazine empty. Reload required.',
      };
    }

    shooter.seenShotIds.add(shotId);
    if (shooter.seenShotIds.size > 100) {
      const oldest = shooter.seenShotIds.values().next().value;
      if (oldest) shooter.seenShotIds.delete(oldest);
    }

    shooter.lastFireAtMs = now;
    shooter.ammo -= 1;

    this.io.to(room.code).emit('game:playerFired', {
      shooterId: shooter.id,
      shooterCallsign: shooter.callsign,
      ammoRemaining: shooter.ammo,
    });

    const claimedId = payload.claimedTargetId
      ? String(payload.claimedTargetId)
      : null;

    if (!claimedId) {
      const missResult: ShotResultPayload = {
        shotId,
        shooterId: shooter.id,
        shooterCallsign: shooter.callsign,
        shooterAmmo: shooter.ammo,
        outcome: 'miss',
        targetId: null,
        targetCallsign: null,
        damageApplied: 0,
        targetHealthAfter: null,
        shooterScoreAfter: shooter.score,
        teamScores: { ...match.teamScores },
      };
      this.io.to(room.code).emit('game:shotResult', missResult);
      return { ok: true, data: missResult };
    }

    const target = match.players.get(claimedId);
    if (
      !target ||
      target.id === shooter.id ||
      target.matchStatus !== 'alive' ||
      !target.isConnected
    ) {
      const unavailableResult: ShotResultPayload = {
        shotId,
        shooterId: shooter.id,
        shooterCallsign: shooter.callsign,
        shooterAmmo: shooter.ammo,
        outcome: 'target-unavailable',
        targetId: claimedId,
        targetCallsign: target?.callsign ?? null,
        damageApplied: 0,
        targetHealthAfter: target?.health ?? null,
        shooterScoreAfter: shooter.score,
        teamScores: { ...match.teamScores },
      };
      this.io.to(room.code).emit('game:shotResult', unavailableResult);
      return { ok: true, data: unavailableResult };
    }

    if (
      room.config.mode === 'tdm' &&
      !room.config.friendlyFire &&
      target.team === shooter.team
    ) {
      const ffBlocked: ShotResultPayload = {
        shotId,
        shooterId: shooter.id,
        shooterCallsign: shooter.callsign,
        shooterAmmo: shooter.ammo,
        outcome: 'friendly-fire-blocked',
        targetId: target.id,
        targetCallsign: target.callsign,
        damageApplied: 0,
        targetHealthAfter: target.health,
        shooterScoreAfter: shooter.score,
        teamScores: { ...match.teamScores },
      };
      this.io.to(room.code).emit('game:shotResult', ffBlocked);
      return { ok: true, data: ffBlocked };
    }

    // Apply server-authoritative damage
    target.health = Math.max(0, target.health - DAMAGE_PER_HIT);
    this.io.to(room.code).emit('game:playerHealthChanged', {
      playerId: target.id,
      health: target.health,
      maxHealth: target.maxHealth,
      byPlayerId: shooter.id,
    });

    let outcome: ShotResultPayload['outcome'] = 'hit';

    if (target.health <= 0) {
      outcome = 'eliminated';
      target.deaths += 1;
      shooter.kills += 1;
      shooter.score += 1;
      if (room.config.mode === 'tdm') {
        if (shooter.team === 'alpha') match.teamScores.alpha += 1;
        if (shooter.team === 'bravo') match.teamScores.bravo += 1;
      }

      const respawnAtMs = match.respawnEnabled
        ? Date.now() + RESPAWN_DELAY_MS
        : null;
      target.matchStatus = match.respawnEnabled ? 'respawning' : 'eliminated';
      target.respawnAtMs = respawnAtMs;

      this.io.to(room.code).emit('game:playerEliminated', {
        targetId: target.id,
        targetCallsign: target.callsign,
        shooterId: shooter.id,
        shooterCallsign: shooter.callsign,
        respawnAtMs,
      });

      this.io.to(room.code).emit('game:playerScoreChanged', {
        playerId: shooter.id,
        score: shooter.score,
        kills: shooter.kills,
        deaths: shooter.deaths,
        teamScores: { ...match.teamScores },
      });

      if (match.respawnEnabled) {
        target.respawnTimer = setTimeout(() => {
          if (match.status !== 'active' || !target.isConnected) return;
          target.health = MAX_HEALTH;
          target.ammo = MAX_AMMO;
          target.isReloading = false;
          target.matchStatus = 'alive';
          target.respawnAtMs = null;

          const {
            lastFireAtMs: _lf,
            seenShotIds: _ss,
            reloadTimer: _rt,
            respawnTimer: _rpt,
            ...pubPlayer
          } = target;

          this.io.to(room.code).emit('game:playerRespawned', {
            playerId: target.id,
            callsign: target.callsign,
            player: pubPlayer,
          });
          this.io.to(room.code).emit('match:state', this.toPublicMatch(match)!);
        }, RESPAWN_DELAY_MS);
      }
    }

    const result: ShotResultPayload = {
      shotId,
      shooterId: shooter.id,
      shooterCallsign: shooter.callsign,
      shooterAmmo: shooter.ammo,
      outcome,
      targetId: target.id,
      targetCallsign: target.callsign,
      damageApplied: DAMAGE_PER_HIT,
      targetHealthAfter: target.health,
      shooterScoreAfter: shooter.score,
      teamScores: { ...match.teamScores },
    };

    this.io.to(room.code).emit('game:shotResult', result);
    this.io.to(room.code).emit('match:state', this.toPublicMatch(match)!);

    // Check score limit victory
    if (outcome === 'eliminated') {
      const teamWon =
        room.config.mode === 'tdm' &&
        (match.teamScores.alpha >= match.scoreLimit ||
          match.teamScores.bravo >= match.scoreLimit);
      const soloWon =
        room.config.mode === 'ffa' && shooter.score >= match.scoreLimit;

      if (teamWon || soloWon) {
        this.finishMatch(room, 'score-limit');
      }
    }

    return { ok: true, data: result };
  }

  reloadWeapon(
    socketId: string,
    roomCode: string,
  ): SocketAck<{ reloadDurationMs: number }> {
    const bound = this.getBinding(socketId);
    if (!bound || bound.room.code !== normalizeCode(roomCode)) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'Not in this room.' };
    }

    const match = bound.room.match;
    if (!match || match.status !== 'active') {
      return {
        ok: false,
        code: 'MATCH_IN_PROGRESS',
        message: 'No active match.',
      };
    }

    const mp = match.players.get(bound.player.id);
    if (!mp || mp.matchStatus !== 'alive') {
      return { ok: false, code: 'NOT_ALIVE', message: 'Player is not alive.' };
    }

    if (mp.isReloading || mp.ammo >= MAX_AMMO) {
      return {
        ok: false,
        code: 'RELOADING',
        message: mp.isReloading ? 'Already reloading.' : 'Magazine already full.',
      };
    }

    mp.isReloading = true;
    this.io.to(bound.room.code).emit('match:state', this.toPublicMatch(match)!);

    mp.reloadTimer = setTimeout(() => {
      mp.reloadTimer = null;
      if (match.status !== 'active') return;
      mp.isReloading = false;
      mp.ammo = MAX_AMMO;
      this.io.to(bound.room.code).emit('game:reloadCompleted', {
        playerId: mp.id,
        ammo: mp.ammo,
        maxAmmo: mp.maxAmmo,
      });
      this.io.to(bound.room.code).emit('match:state', this.toPublicMatch(match)!);
    }, RELOAD_DURATION_MS);

    return { ok: true, data: { reloadDurationMs: RELOAD_DURATION_MS } };
  }

  updateTrackingTelemetry(
    socketId: string,
    roomCode: string,
    tracking: PlayerTrackingTelemetry,
  ): void {
    const bound = this.getBinding(socketId);
    if (!bound || bound.room.code !== normalizeCode(roomCode)) return;
    const match = bound.room.match;
    if (!match || match.status !== 'active') return;

    const mp = match.players.get(bound.player.id);
    if (!mp) return;

    // Strictly sanitize & preserve honesty flag (worldCoordinatesSupported: false)
    mp.tracking = {
      detectionStatus: tracking.detectionStatus,
      detectedCount: Math.max(0, Math.min(20, Math.round(tracking.detectedCount || 0))),
      motionStatus: String(tracking.motionStatus ?? 'inactive').slice(0, 40),
      trackingQuality: tracking.trackingQuality,
      worldCoordinatesSupported: false,
    };
  }

  endMatchByHost(socketId: string, roomCode: string): SocketAck<null> {
    const bound = this.getBinding(socketId);
    if (!bound || bound.room.code !== normalizeCode(roomCode)) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'Not in this room.' };
    }
    if (!bound.player.isHost) {
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        message: 'Only the host can end the match early.',
      };
    }
    if (!bound.room.match || bound.room.match.status !== 'active') {
      return {
        ok: false,
        code: 'MATCH_IN_PROGRESS',
        message: 'No active match to end.',
      };
    }

    this.finishMatch(bound.room, 'host-ended');
    return { ok: true, data: null };
  }

  returnToLobby(socketId: string, roomCode: string): SocketAck<RoomState> {
    const bound = this.getBinding(socketId);
    if (!bound || bound.room.code !== normalizeCode(roomCode)) {
      return { ok: false, code: 'UNAUTHORIZED', message: 'Not in this room.' };
    }

    const room = bound.room;
    if (room.status === 'ended') {
      this.clearMatchTimers(room.match);
      room.match = null;
      room.status = 'lobby';
      for (const p of room.players) {
        p.isReady = p.isHost;
      }
      void this.repo.updateRoomStatus(room.code, 'lobby');
      const pub = this.toPublicRoom(room);
      this.io.to(room.code).emit('room:state', pub);
      return { ok: true, data: pub };
    }

    return { ok: true, data: this.toPublicRoom(room) };
  }

  private clearMatchTimers(match: InternalMatch | null): void {
    if (!match) return;
    if (match.loadingTimer) clearTimeout(match.loadingTimer);
    if (match.tickTimer) clearInterval(match.tickTimer);
    for (const p of match.players.values()) {
      if (p.reloadTimer) clearTimeout(p.reloadTimer);
      if (p.respawnTimer) clearTimeout(p.respawnTimer);
    }
  }

  private finishMatch(
    room: InternalRoom,
    reason: MatchResultSummary['reason'],
  ): void {
    const match = room.match;
    if (!match || match.status === 'ended') return;

    this.clearMatchTimers(match);
    match.status = 'ended';
    room.status = 'ended';

    const standings: MatchResultPlayerEntry[] = Array.from(match.players.values())
      .sort((a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths)
      .map((p, idx) => ({
        playerId: p.id,
        callsign: p.callsign,
        team: p.team,
        score: p.score,
        kills: p.kills,
        deaths: p.deaths,
        rank: idx + 1,
      }));

    let winnerLabel = 'Draw';
    let winnerTeam: TeamId | null = null;
    let winnerPlayerId: string | null = null;

    if (room.config.mode === 'tdm') {
      if (match.teamScores.alpha > match.teamScores.bravo) {
        winnerLabel = 'Team Alpha (Blue) Wins';
        winnerTeam = 'alpha';
      } else if (match.teamScores.bravo > match.teamScores.alpha) {
        winnerLabel = 'Team Bravo (Red) Wins';
        winnerTeam = 'bravo';
      } else {
        winnerLabel = 'Team Draw';
      }
    } else if (standings.length > 0) {
      const top = standings[0];
      winnerLabel = `${top.callsign} Wins`;
      winnerPlayerId = top.playerId;
      winnerTeam = 'solo';
    }

    const durationSeconds = Math.max(
      1,
      Math.round((Date.now() - match.startedAtMs) / 1000),
    );

    const summary: MatchResultSummary = {
      matchId: match.matchId,
      roomCode: room.code,
      roomName: room.config.roomName,
      mode: room.config.mode,
      winnerLabel,
      winnerTeam,
      winnerPlayerId,
      reason,
      durationSeconds,
      teamScores: { ...match.teamScores },
      standings,
      endedAt: new Date().toISOString(),
    };

    room.lastResult = summary;

    const sessionByPlayerId = new Map<string, string>();
    for (const p of room.players) {
      sessionByPlayerId.set(p.id, p.sessionToken);
    }

    void this.repo.updateRoomStatus(room.code, 'ended');
    void this.repo.recordMatchCompleted(
      summary,
      new Date(match.startedAtMs).toISOString(),
      sessionByPlayerId,
    );

    this.io.to(room.code).emit('room:state', this.toPublicRoom(room));
    this.io.to(room.code).emit('match:ended', summary);
  }
}
