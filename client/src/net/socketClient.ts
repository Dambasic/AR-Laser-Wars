import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  CreateRoomPayload,
  FireShotPayload,
  JoinRoomPayload,
  RoomJoinedResponse,
  ServerToClientEvents,
  ShotResultPayload,
  SocketAck,
} from '@shared/events';
import type {
  GameMode,
  PlayerTrackingTelemetry,
  RoomState,
  TeamId,
} from '@shared/types';
import { getRuntimeConfig } from '../lib/runtimeConfig';

export type SocketConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Manages the Socket.IO client connection separately from camera & Three.js rendering.
 */
export class MultiplayerSocketClient {
  private socket: TypedSocket | null = null;

  getSocket(): TypedSocket | null {
    return this.socket;
  }

  ensureConnected(): Promise<TypedSocket> {
    if (this.socket?.connected) {
      return Promise.resolve(this.socket);
    }

    const cfg = getRuntimeConfig();

    if (!this.socket) {
      this.socket = io(cfg.socketUrl ?? undefined, {
        path: cfg.socketPath,
        transports: cfg.useWebSocketOnly
          ? ['websocket']
          : ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 8,
        reconnectionDelay: 1000,
        timeout: 6000,
      });
    } else if (!this.socket.connected) {
      this.socket.connect();
    }

    const sock = this.socket;
    return new Promise((resolve, reject) => {
      if (sock.connected) {
        resolve(sock);
        return;
      }

      const timeout = window.setTimeout(() => {
        cleanup();
        reject(
          new Error(
            'Unable to reach multiplayer server. Make sure the Node.js Socket.IO backend is running.',
          ),
        );
      }, 5000);

      const onConnect = () => {
        cleanup();
        resolve(sock);
      };

      const onError = (err: Error) => {
        cleanup();
        reject(
          new Error(
            err?.message || 'Unable to connect to multiplayer server.',
          ),
        );
      };

      const cleanup = () => {
        window.clearTimeout(timeout);
        sock.off('connect', onConnect);
        sock.off('connect_error', onError);
      };

      sock.on('connect', onConnect);
      sock.on('connect_error', onError);
    });
  }

  private async emitWithAck<T>(
    invoke: (sock: TypedSocket, done: (res: SocketAck<T>) => void) => void,
  ): Promise<SocketAck<T>> {
    try {
      const sock = await this.ensureConnected();
      return await new Promise<SocketAck<T>>((resolve) => {
        const timer = window.setTimeout(() => {
          resolve({
            ok: false,
            code: 'SERVER_ERROR',
            message: 'Server response timed out.',
          });
        }, 5500);

        invoke(sock, (res) => {
          window.clearTimeout(timer);
          resolve(res);
        });
      });
    } catch (err) {
      return {
        ok: false,
        code: 'SERVER_ERROR',
        message:
          err instanceof Error
            ? err.message
            : 'Multiplayer server unavailable.',
      };
    }
  }

  createRoom(payload: CreateRoomPayload): Promise<SocketAck<RoomJoinedResponse>> {
    return this.emitWithAck((sock, done) => sock.emit('room:create', payload, done));
  }

  joinRoom(payload: JoinRoomPayload): Promise<SocketAck<RoomJoinedResponse>> {
    return this.emitWithAck((sock, done) => sock.emit('room:join', payload, done));
  }

  reconnectRoom(
    sessionToken: string,
    roomCode: string,
  ): Promise<SocketAck<RoomJoinedResponse>> {
    return this.emitWithAck((sock, done) =>
      sock.emit('room:reconnect', { sessionToken, roomCode }, done),
    );
  }

  leaveRoom(roomCode: string): Promise<SocketAck<null>> {
    if (!this.socket?.connected) {
      return Promise.resolve({ ok: true, data: null });
    }
    return this.emitWithAck((sock, done) =>
      sock.emit('room:leave', { roomCode }, done),
    );
  }

  toggleReady(roomCode: string): Promise<SocketAck<RoomState>> {
    return this.emitWithAck((sock, done) =>
      sock.emit('lobby:toggleReady', { roomCode }, done),
    );
  }

  switchTeam(roomCode: string, team?: TeamId): Promise<SocketAck<RoomState>> {
    return this.emitWithAck((sock, done) =>
      sock.emit('lobby:switchTeam', { roomCode, team }, done),
    );
  }

  setMode(roomCode: string, mode: GameMode): Promise<SocketAck<RoomState>> {
    return this.emitWithAck((sock, done) =>
      sock.emit('lobby:setMode', { roomCode, mode }, done),
    );
  }

  kickPlayer(roomCode: string, targetPlayerId: string): Promise<SocketAck<null>> {
    return this.emitWithAck((sock, done) =>
      sock.emit('lobby:kickPlayer', { roomCode, targetPlayerId }, done),
    );
  }

  closeRoom(roomCode: string): Promise<SocketAck<null>> {
    return this.emitWithAck((sock, done) =>
      sock.emit('lobby:closeRoom', { roomCode }, done),
    );
  }

  startMatch(roomCode: string): Promise<SocketAck<null>> {
    return this.emitWithAck((sock, done) =>
      sock.emit('lobby:startMatch', { roomCode }, done),
    );
  }

  fireShot(payload: FireShotPayload): Promise<SocketAck<ShotResultPayload>> {
    return this.emitWithAck((sock, done) => sock.emit('game:fire', payload, done));
  }

  reloadWeapon(
    roomCode: string,
  ): Promise<SocketAck<{ reloadDurationMs: number }>> {
    return this.emitWithAck((sock, done) =>
      sock.emit('game:reload', { roomCode }, done),
    );
  }

  sendTrackingTelemetry(
    roomCode: string,
    tracking: PlayerTrackingTelemetry,
  ): void {
    if (!this.socket?.connected) return;
    this.socket.emit('game:trackingUpdate', { roomCode, tracking });
  }

  endMatch(roomCode: string): Promise<SocketAck<null>> {
    return this.emitWithAck((sock, done) =>
      sock.emit('game:endMatch', { roomCode }, done),
    );
  }

  returnToLobby(roomCode: string): Promise<SocketAck<RoomState>> {
    return this.emitWithAck((sock, done) =>
      sock.emit('match:returnToLobby', { roomCode }, done),
    );
  }
}

export const multiplayerClient = new MultiplayerSocketClient();
