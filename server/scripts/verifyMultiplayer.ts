import assert from 'node:assert/strict';
import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  RoomJoinedResponse,
  ServerToClientEvents,
  SocketAck,
} from '../../shared/src/events';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const SERVER_URL = 'http://localhost:3001';

function connectClient(): Promise<TestSocket> {
  return new Promise((resolve, reject) => {
    const sock: TestSocket = io(SERVER_URL, {
      transports: ['websocket'],
      reconnection: false,
    });
    const timer = setTimeout(() => reject(new Error('Connect timeout')), 4000);
    sock.on('connect', () => {
      clearTimeout(timer);
      resolve(sock);
    });
    sock.on('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function run(): Promise<void> {
  const clients: TestSocket[] = [];
  for (let i = 0; i < 9; i++) {
    clients.push(await connectClient());
  }

  try {
    // 1. Create room with Client 0 (Host)
    const createRes = await new Promise<SocketAck<RoomJoinedResponse>>((res) =>
      clients[0].emit(
        'room:create',
        {
          sessionToken: 'test-sess-0',
          callsign: 'HOST-1',
          deviceLabel: 'TestRunner',
          config: {
            roomName: 'VERIFY-ARENA',
            mode: 'tdm',
            maxPlayers: 8,
            durationMinutes: 5,
            scoreLimit: 15,
            friendlyFire: false,
            respawnEnabled: true,
          },
        },
        res,
      ),
    );
    assert.equal(createRes.ok, true, 'Room creation should succeed');
    const roomCode = createRes.data.room.code;
    assert.match(roomCode, /^[A-Z0-9]{6}$/);
    console.log('[1/10] Created private room:', roomCode);

    // 2. Invalid room code rejected
    const badRes = await new Promise<SocketAck<RoomJoinedResponse>>((res) =>
      clients[1].emit(
        'room:join',
        {
          sessionToken: 'test-sess-1',
          roomCode: 'ZZZ999',
          callsign: 'BAD-TEST',
          deviceLabel: 'TestRunner',
        },
        res,
      ),
    );
    assert.equal(badRes.ok, false);
    if (!badRes.ok) assert.equal(badRes.code, 'ROOM_NOT_FOUND');
    console.log('[2/10] Invalid room code rejected:', badRes.message);

    // 3. Duplicate session rejected
    const dupRes = await new Promise<SocketAck<RoomJoinedResponse>>((res) =>
      clients[1].emit(
        'room:join',
        {
          sessionToken: 'test-sess-0',
          roomCode,
          callsign: 'DUP-HOST',
          deviceLabel: 'TestRunner',
        },
        res,
      ),
    );
    assert.equal(dupRes.ok, false);
    if (!dupRes.ok) assert.equal(dupRes.code, 'DUPLICATE_SESSION');
    console.log('[3/10] Duplicate session rejected:', dupRes.message);

    // 4. Clients 1..7 join (reaches 8/8 max)
    const playerIds: string[] = [createRes.data.playerId];
    for (let i = 1; i < 8; i++) {
      const joinRes = await new Promise<SocketAck<RoomJoinedResponse>>((res) =>
        clients[i].emit(
          'room:join',
          {
            sessionToken: `test-sess-${i}`,
            roomCode,
            callsign: `OP-${i + 1}`,
            deviceLabel: 'TestRunner',
          },
          res,
        ),
      );
      assert.equal(joinRes.ok, true, `Client ${i + 1} should join`);
      playerIds.push(joinRes.data.playerId);
    }
    console.log('[4/10] 8/8 players joined successfully');

    // 5. 9th client rejected (ROOM_FULL)
    const ninthRes = await new Promise<SocketAck<RoomJoinedResponse>>((res) =>
      clients[8].emit(
        'room:join',
        {
          sessionToken: 'test-sess-8',
          roomCode,
          callsign: 'NINTH',
          deviceLabel: 'TestRunner',
        },
        res,
      ),
    );
    assert.equal(ninthRes.ok, false);
    if (!ninthRes.ok) assert.equal(ninthRes.code, 'ROOM_FULL');
    console.log('[5/10] 9th player rejected:', ninthRes.message);

    // 6. Real-time lobby ready & host kick
    const kickedPromise = new Promise<string>((resolve) => {
      clients[7].once('room:kicked', (p) => resolve(p.reason));
    });
    const kickAck = await new Promise<SocketAck<null>>((res) =>
      clients[0].emit(
        'lobby:kickPlayer',
        { roomCode, targetPlayerId: playerIds[7] },
        res,
      ),
    );
    assert.equal(kickAck.ok, true);
    const kickReason = await kickedPromise;
    console.log('[6/10] Host kick verified:', kickReason);

    // Toggle ready on client 1
    const readyAck = await new Promise<SocketAck<unknown>>((res) =>
      clients[1].emit('lobby:toggleReady', { roomCode }, res),
    );
    assert.equal(readyAck.ok, true);

    // 7. Start Match -> match:loading -> match:started
    const matchStartedPromise = new Promise<void>((resolve) => {
      clients[1].once('match:started', () => resolve());
    });
    const startAck = await new Promise<SocketAck<null>>((res) =>
      clients[0].emit('lobby:startMatch', { roomCode }, res),
    );
    assert.equal(startAck.ok, true);
    await matchStartedPromise;
    console.log('[7/10] Match started & synced across clients');

    // 8. Authoritative combat: rapid fire cooldown + friendly fire block + elimination + respawn
    const targetPlayerId = playerIds[1]; // Op-2 (Team Bravo, since 0=Alpha, 1=Bravo)
    const teammateId = playerIds[2]; // Op-3 (Team Alpha)

    // Friendly fire should be blocked
    const ffRes = await new Promise<SocketAck<any>>((res) =>
      clients[0].emit(
        'game:fire',
        {
          roomCode,
          shotId: 'ff-1',
          claimedTargetId: teammateId,
          hadPersonDetection: false,
          detectionConfidence: null,
        },
        res,
      ),
    );
    assert.equal(ffRes.ok, true);
    assert.equal(ffRes.data.outcome, 'friendly-fire-blocked');

    // Rapid fire inside 220ms must fail cooldown
    const rapidRes = await new Promise<SocketAck<any>>((res) =>
      clients[0].emit(
        'game:fire',
        {
          roomCode,
          shotId: 'rapid-1',
          claimedTargetId: targetPlayerId,
          hadPersonDetection: false,
          detectionConfidence: null,
        },
        res,
      ),
    );
    assert.equal(rapidRes.ok, false);
    if (!rapidRes.ok) assert.equal(rapidRes.code, 'COOLDOWN');

    // 4 valid hits at >=230ms intervals -> elimination -> respawn
    const eliminatedPromise = new Promise<void>((resolve) => {
      clients[1].once('game:playerEliminated', () => resolve());
    });
    const respawnedPromise = new Promise<void>((resolve) => {
      clients[1].once('game:playerRespawned', () => resolve());
    });

    for (let s = 1; s <= 4; s++) {
      await sleep(240);
      const hitRes = await new Promise<SocketAck<any>>((res) =>
        clients[0].emit(
          'game:fire',
          {
            roomCode,
            shotId: `valid-${s}`,
            claimedTargetId: targetPlayerId,
            hadPersonDetection: true,
            detectionConfidence: 0.91,
          },
          res,
        ),
      );
      assert.equal(hitRes.ok, true);
      if (s < 4) {
        assert.equal(hitRes.data.outcome, 'hit');
        assert.equal(hitRes.data.targetHealthAfter, 100 - s * 25);
      } else {
        assert.equal(hitRes.data.outcome, 'eliminated');
        assert.equal(hitRes.data.shooterScoreAfter, 1);
      }
    }
    await eliminatedPromise;
    console.log('[8/10] Server-authoritative damage, elimination, cooldown & FF check passed');

    // Reload test
    const reloadAck = await new Promise<SocketAck<any>>((res) =>
      clients[0].emit('game:reload', { roomCode }, res),
    );
    assert.equal(reloadAck.ok, true);
    const duringReload = await new Promise<SocketAck<any>>((res) =>
      clients[0].emit(
        'game:fire',
        {
          roomCode,
          shotId: 'during-reload',
          claimedTargetId: null,
          hadPersonDetection: false,
          detectionConfidence: null,
        },
        res,
      ),
    );
    assert.equal(duringReload.ok, false);
    if (!duringReload.ok) assert.equal(duringReload.code, 'RELOADING');

    await respawnedPromise;
    console.log('[9/10] Reload lock + 3s auto-respawn verified');

    // 9. Disconnect & Reconnect test on Client 1
    const discPromise = new Promise<void>((resolve) => {
      clients[0].once('room:playerDisconnected', () => resolve());
    });
    clients[1].disconnect();
    await discPromise;

    const reconnectedSocket = await connectClient();
    clients[1] = reconnectedSocket;
    const recPromise = new Promise<void>((resolve) => {
      clients[0].once('room:playerReconnected', () => resolve());
    });
    const recAck = await new Promise<SocketAck<RoomJoinedResponse>>((res) =>
      reconnectedSocket.emit(
        'room:reconnect',
        { sessionToken: 'test-sess-1', roomCode },
        res,
      ),
    );
    assert.equal(recAck.ok, true);
    await recPromise;
    console.log('[10/10] Disconnect & reconnect verified; ending match...');

    // 10. End Match & verify consistent results across clients
    const endP0 = new Promise<any>((r) => clients[0].once('match:ended', r));
    const endP1 = new Promise<any>((r) => clients[1].once('match:ended', r));
    const endAck = await new Promise<SocketAck<null>>((res) =>
      clients[0].emit('game:endMatch', { roomCode }, res),
    );
    assert.equal(endAck.ok, true);
    const [sum0, sum1] = await Promise.all([endP0, endP1]);
    assert.equal(sum0.matchId, sum1.matchId);
    assert.equal(sum0.winnerLabel, sum1.winnerLabel);
    assert.deepEqual(sum0.standings, sum1.standings);
    console.log('ALL 10 MULTIPLAYER INTEGRATION CHECKS PASSED:', sum0.winnerLabel);
  } finally {
    for (const c of clients) {
      c.disconnect();
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
