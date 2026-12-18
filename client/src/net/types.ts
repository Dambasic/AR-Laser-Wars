import type { RoomConfig, RoomState } from '@shared/types';

export interface CreateRoomParams {
  callsign: string;
  config: RoomConfig;
  deviceLabel: string;
}

export interface JoinRoomParams {
  callsign: string;
  roomCode: string;
  deviceLabel: string;
}

/**
 * Modular room transport contract.
 * Phase 1 uses LocalPreviewTransport; Phase 3 swaps in SocketIoRoomTransport
 * without changing UI screens.
 */
export interface RoomTransport {
  readonly kind: 'local-preview' | 'socket-io';
  createRoom(params: CreateRoomParams): RoomState;
  joinRoom(params: JoinRoomParams): RoomState;
  toggleReady(room: RoomState, playerId: string): RoomState;
  switchTeam(room: RoomState, playerId: string): RoomState;
  addSimulatedPlayer(room: RoomState): RoomState;
  removeSimulatedPlayer(room: RoomState, playerId: string): RoomState;
  clearSimulatedPlayers(room: RoomState): RoomState;
}
