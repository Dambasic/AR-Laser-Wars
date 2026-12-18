import { loadAndValidateServerEnv } from '../server/src/config/env';

export function GET() {
  try {
    const env = loadAndValidateServerEnv();
    return Response.json(
      {
        ok: true,
        status: 'healthy',
        service: 'ar-laser-wars-vercel-api',
        env: env.nodeEnv,
        supabaseConfigured: Boolean(
          env.supabaseUrl && env.supabaseServiceRoleKey,
        ),
        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      },
    );
  } catch (err) {
    return Response.json(
      {
        ok: false,
        status: 'misconfigured',
        error: err instanceof Error ? err.message : 'Invalid server environment',
      },
      { status: 500 },
    );
  }
}
