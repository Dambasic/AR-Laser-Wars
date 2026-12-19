import type { IncomingMessage, ServerResponse } from 'node:http';
import { loadAndValidateServerEnv } from '../server/src/config/env.js';

export default function handler(_req: IncomingMessage, res: ServerResponse) {
  try {
    const env = loadAndValidateServerEnv();
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(
      JSON.stringify({
        ok: true,
        status: 'healthy',
        service: 'ar-laser-wars-vercel-api',
        env: env.nodeEnv,
        supabaseConfigured: Boolean(
          env.supabaseUrl && env.supabaseServiceRoleKey,
        ),
        timestamp: new Date().toISOString(),
      }),
    );
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        ok: false,
        status: 'misconfigured',
        error: err instanceof Error ? err.message : 'Invalid server environment',
      }),
    );
  }
}
