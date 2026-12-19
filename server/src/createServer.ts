import http from 'node:http';
import { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from '../../shared/src/events.js';
import { loadAndValidateServerEnv } from './config/env.js';
import { SupabaseRepository } from './persistence/supabaseRepo.js';
import { SlidingWindowRateLimiter } from './rateLimiter.js';
import { RoomManager } from './roomManager.js';

export interface CreateArServerOptions {
  socketPath?: string;
}

export function createArServer(options: CreateArServerOptions = {}) {
  const env = loadAndValidateServerEnv();
  const repo = new SupabaseRepository();
  const rateLimiter = new SlidingWindowRateLimiter();
  const socketPath = options.socketPath ?? '/socket.io';

  const server = http.createServer();

  // Normalize paths when a host proxy strips the mount prefix (e.g. /api/socket-io)
  const normalizeEngineUrl = (req: http.IncomingMessage) => {
    if (!req.url || socketPath === '/socket.io') return;
    if (req.url.startsWith('/?EIO=') || req.url.startsWith('/?')) {
      req.url = `${socketPath}${req.url}`;
    } else if (req.url.startsWith('/socket.io')) {
      req.url = req.url.replace(/^\/socket\.io/, socketPath);
    }
  };

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
    path: socketPath,
    cors: {
      origin: (origin, callback) => {
        if (!origin || env.allowedOrigins === true) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, '');
        if (env.allowedOrigins.includes(normalized)) {
          callback(null, true);
          return;
        }
        // Always allow Vercel preview/production subdomains if origin uses HTTPS on .vercel.app
        try {
          const parsed = new URL(origin);
          if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.vercel.app')) {
            callback(null, true);
            return;
          }
        } catch {
          // Ignore malformed origin
        }
        callback(new Error('CORS origin not allowed'), false);
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
    maxHttpBufferSize: 16_384,
    perMessageDeflate: false,
    pingInterval: 10000,
    pingTimeout: 15000,
  });

  const roomManager = new RoomManager(io, repo);

  server.prependListener('upgrade', (req) => {
    normalizeEngineUrl(req);
  });

  server.prependListener('request', (req, res) => {
    normalizeEngineUrl(req);

    const reqPath = (req.url ?? '/').split('?')[0];
    const isSocketUpgrade =
      req.headers.upgrade?.toLowerCase() === 'websocket' ||
      (req.url ?? '').includes('EIO=');

    if (isSocketUpgrade || reqPath.startsWith(socketPath)) {
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');

    if ((reqPath === '/health' || reqPath === '/api/health') && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          status: 'healthy',
          service: 'ar-laser-wars-server',
          env: env.nodeEnv,
          uptimeSeconds: Math.round(process.uptime()),
          activeRooms: roomManager.getRoomCount(),
          supabaseConfigured: repo.isConfigured(),
          timestamp: new Date().toISOString(),
        }),
      );
      return;
    }

    if (reqPath === '/' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          service: 'ar-laser-wars-server',
          status: 'running',
          health: '/health',
          socketPath,
        }),
      );
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not Found' }));
  });

  io.on('connection', (socket) => {
    socket.on('error', (err) => {
      console.warn(`[socket] error on ${socket.id}:`, err?.message ?? 'unknown');
    });

    socket.on('room:create', async (payload, cb) => {
      if (!rateLimiter.allow(`${socket.id}:room`, 8, 10_000)) {
        cb?.({
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Too many room requests. Please wait a moment.',
        });
        return;
      }
      try {
        const res = await roomManager.createRoom(socket.id, payload);
        cb?.(res);
      } catch {
        cb?.({ ok: false, code: 'SERVER_ERROR', message: 'Failed to create room.' });
      }
    });

    socket.on('room:join', async (payload, cb) => {
      if (!rateLimiter.allow(`${socket.id}:room`, 10, 10_000)) {
        cb?.({
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Too many join attempts. Please wait a moment.',
        });
        return;
      }
      try {
        const res = await roomManager.joinRoom(socket.id, payload);
        cb?.(res);
      } catch {
        cb?.({ ok: false, code: 'SERVER_ERROR', message: 'Failed to join room.' });
      }
    });

    socket.on('room:reconnect', async (payload, cb) => {
      if (!rateLimiter.allow(`${socket.id}:room`, 10, 10_000)) {
        cb?.({
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Reconnect rate limited.',
        });
        return;
      }
      try {
        const res = await roomManager.reconnectRoom(socket.id, payload);
        cb?.(res);
      } catch {
        cb?.({ ok: false, code: 'SERVER_ERROR', message: 'Reconnect failed.' });
      }
    });

    socket.on('room:leave', (_payload, cb) => {
      roomManager.leaveRoom(socket.id);
      cb?.({ ok: true, data: null });
    });

    socket.on('lobby:toggleReady', (payload, cb) => {
      if (!rateLimiter.allow(`${socket.id}:lobby`, 20, 5_000)) {
        cb?.({ ok: false, code: 'RATE_LIMITED', message: 'Slow down.' });
        return;
      }
      cb?.(roomManager.toggleReady(socket.id, payload?.roomCode));
    });

    socket.on('lobby:switchTeam', (payload, cb) => {
      if (!rateLimiter.allow(`${socket.id}:lobby`, 15, 5_000)) {
        cb?.({ ok: false, code: 'RATE_LIMITED', message: 'Slow down.' });
        return;
      }
      cb?.(roomManager.switchTeam(socket.id, payload?.roomCode, payload?.team));
    });

    socket.on('lobby:setMode', (payload, cb) => {
      if (!rateLimiter.allow(`${socket.id}:lobby`, 10, 5_000)) {
        cb?.({ ok: false, code: 'RATE_LIMITED', message: 'Slow down.' });
        return;
      }
      cb?.(roomManager.setMode(socket.id, payload?.roomCode, payload?.mode));
    });

    socket.on('lobby:kickPlayer', (payload, cb) => {
      cb?.(
        roomManager.kickPlayer(
          socket.id,
          payload?.roomCode,
          payload?.targetPlayerId,
        ),
      );
    });

    socket.on('lobby:closeRoom', (payload, cb) => {
      cb?.(roomManager.closeRoom(socket.id, payload?.roomCode));
    });

    socket.on('lobby:startMatch', (payload, cb) => {
      cb?.(roomManager.startMatch(socket.id, payload?.roomCode));
    });

    socket.on('game:fire', (payload, cb) => {
      if (!rateLimiter.allow(`${socket.id}:fire`, 12, 2_000)) {
        cb?.({
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Shot rate limit exceeded.',
        });
        return;
      }
      cb?.(roomManager.fireShot(socket.id, payload));
    });

    socket.on('game:reload', (payload, cb) => {
      if (!rateLimiter.allow(`${socket.id}:reload`, 5, 3_000)) {
        cb?.({
          ok: false,
          code: 'RATE_LIMITED',
          message: 'Reload rate limit exceeded.',
        });
        return;
      }
      cb?.(roomManager.reloadWeapon(socket.id, payload?.roomCode));
    });

    socket.on('game:trackingUpdate', (payload) => {
      if (!rateLimiter.allow(`${socket.id}:tracking`, 8, 2_000)) return;
      if (payload?.tracking) {
        roomManager.updateTrackingTelemetry(
          socket.id,
          payload.roomCode,
          payload.tracking,
        );
      }
    });

    socket.on('game:endMatch', (payload, cb) => {
      cb?.(roomManager.endMatchByHost(socket.id, payload?.roomCode));
    });

    socket.on('match:returnToLobby', (payload, cb) => {
      cb?.(roomManager.returnToLobby(socket.id, payload?.roomCode));
    });

    socket.on('disconnect', () => {
      rateLimiter.clearPrefix(`${socket.id}:`);
      roomManager.handleDisconnect(socket.id);
    });
  });

  return { env, repo, server, io, roomManager };
}
