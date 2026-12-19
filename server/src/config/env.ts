export interface ServerEnvConfig {
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  allowedOrigins: string[] | true;
  supabaseUrl: string | null;
  supabaseServiceRoleKey: string | null;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validates backend environment variables at startup without printing secret values.
 */
export function loadAndValidateServerEnv(): ServerEnvConfig {
  const rawNodeEnv = (
    process.env.NODE_ENV ??
    process.env.VERCEL_ENV ??
    'development'
  )
    .trim()
    .toLowerCase();
  const nodeEnv: ServerEnvConfig['nodeEnv'] =
    rawNodeEnv === 'production'
      ? 'production'
      : rawNodeEnv === 'test'
        ? 'test'
        : 'development';

  const rawPort = process.env.PORT ?? '3001';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`[env] Invalid PORT "${rawPort}". Expected integer 1..65535.`);
  }

  const rawOrigins = (
    process.env.CLIENT_URL ??
    process.env.CORS_ORIGIN ??
    ''
  ).trim();

  let allowedOrigins: string[] | true = true;
  if (rawOrigins.length > 0) {
    const list = rawOrigins
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean)
      .map((s) => (/^https?:\/\//i.test(s) ? s : `https://${s}`))
      .filter((s) => {
        if (!isValidHttpUrl(s)) {
          console.warn(`[env] Ignoring invalid CLIENT_URL entry "${s}".`);
          return false;
        }
        return true;
      });

    if (list.length > 0) {
      allowedOrigins = list;
    }
  } else if (nodeEnv === 'production') {
    console.warn(
      '[env] Warning: CLIENT_URL is not set in production. Set CLIENT_URL to your Vercel HTTPS URL to lock down CORS.',
    );
  }

  const supabaseUrl = process.env.SUPABASE_URL?.trim() || null;
  const supabaseServiceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;

  if (
    (supabaseUrl && !supabaseServiceRoleKey) ||
    (!supabaseUrl && supabaseServiceRoleKey)
  ) {
    throw new Error(
      '[env] Incomplete Supabase config: both SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be provided together.',
    );
  }

  if (supabaseUrl && !isValidHttpUrl(supabaseUrl)) {
    throw new Error('[env] Invalid SUPABASE_URL. Expected valid https:// URL.');
  }

  if (nodeEnv === 'production' && (!supabaseUrl || !supabaseServiceRoleKey)) {
    console.warn(
      '[env] Warning: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set. Match persistence disabled (in-memory only).',
    );
  }

  return {
    nodeEnv,
    port,
    allowedOrigins,
    supabaseUrl,
    supabaseServiceRoleKey,
  };
}
