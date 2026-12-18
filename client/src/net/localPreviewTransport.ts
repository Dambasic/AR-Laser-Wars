import type { RoomState } from '@shared/types';
import {
  addSimulatedPlayer as addSim,
  createInitialRoom,
} from '../lib/roomUtils';
import type { CreateRoomParams, JoinRoomParams, RoomTransport } from './types';

export class LocalPreviewTransport implements RoomTransport {
  readonly kind = 'local-preview' as const;

  createRoom(params: CreateRoomParams): RoomState {
    return createInitialRoom({
      callsign: params.callsign,
      config: params.config,
      deviceLabel: params.deviceLabel,
      isHost: true,
    });
  }

  joinRoom(params: JoinRoomParams): RoomState {
    const joined = createInitialRoom({
      callsign: params.callsign,
      code: params.roomCode,
      deviceLabel: params.deviceLabel,
      isHost: false,
      config: {
        roomName: `ROOM ${params.roomCode}`,
        mode: 'tdm',
        maxPlayers: 8,
        durationMinutes: 5,
        scoreLimit: 25,
        friendlyFire: false,
        respawnEnabled: true,
      },
    });

    return {
      ...joined,
      players: [
        {
          slotIndex: 0,
          id: 'sim-host',
          callsign: 'ALPHA-HOST',
          team: 'alpha',
          isHost: true,
          isReady: true,
          isSimulated: true,
          deviceLabel: 'iOS Safari',
          connected: true,
        },
        {
          ...joined.players[0],
          slotIndex: 1,
          team: 'bravo',
          isReady: false,
        },
      ],
    };
  }

  toggleReady(room: RoomState, playerId: string): RoomState {
    return {
      ...room,
      players: room.players.map((p) =>
        p.id === playerId ? { ...p, isReady: !p.isReady } : p,
      ),
    };
  }

  switchTeam(room: RoomState, playerId: string): RoomState {
    if (room.config.mode !== 'tdm') return room;
    const target = room.players.find((p) => p.id === playerId);
    if (!target) return room;

    const nextTeam = target.team === 'alpha' ? 'bravo' : 'alpha';
    const maxPerTeam =
      nextTeam === 'alpha'
        ? Math.ceil(room.config.maxPlayers / 2)
        : Math.floor(room.config.maxPlayers / 2);
    const currentInTeam = room.players.filter((p) => p.team === nextTeam).length;
    if (currentInTeam >= maxPerTeam) {
      return room;
    }

    return {
      ...room,
      players: room.players.map((p) =>
        p.id === playerId ? { ...p, team: nextTeam } : p,
      ),
    };
  }

  addSimulatedPlayer(room: RoomState): RoomState {
    return addSim(room);
  }

  removeSimulatedPlayer(room: RoomState, playerId: string): RoomState {
    return {
      ...room,
      players: room.players.filter((p) => p.id !== playerId),
    };
  }

  clearSimulatedPlayers(room: RoomState): RoomState {
    return {
      ...room,
      players: room.players.filter((p) => !p.isSimulated),
    };
  }
}

export const localPreviewTransport = new LocalPreviewTransport();
