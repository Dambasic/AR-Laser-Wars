export interface FrontendRuntimeConfig {
  isProd: boolean;
  apiUrl: string | null;
  socketUrl: string | null;
  socketPath: string;
  useWebSocketOnly: boolean;
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
}

function normalizeOptionalUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString().replace(/\/+$/, '');
    }
    return null;
  } catch {
    return null;
  }
}

export function getRuntimeConfig(): FrontendRuntimeConfig {
  const isProd = Boolean(import.meta.env.PROD);
  const apiUrl = normalizeOptionalUrl(
    import.meta.env.VITE_API_URL as string | undefined,
  );
  const socketUrl =
    normalizeOptionalUrl(
      import.meta.env.VITE_SOCKET_URL as string | undefined,
    ) ?? apiUrl;
  const supabaseUrl = normalizeOptionalUrl(
    import.meta.env.VITE_SUPABASE_URL as string | undefined,
  );
  const supabaseAnonKey =
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
    null;

  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');

  // Same-origin Vercel Functions deployment uses /api/socket-io/socket.io + WebSocket-only transport
  const isSameOriginVercel = !socketUrl && isProd && !isLocalHost;

  return {
    isProd,
    apiUrl,
    socketUrl,
    socketPath: isSameOriginVercel ? '/api/socket-io/socket.io' : '/socket.io',
    useWebSocketOnly: isSameOriginVercel,
    supabaseUrl,
    supabaseAnonKey,
  };
}

export interface BackendHealthResult {
  reachable: boolean;
  statusText: string;
  activeRooms?: number;
  supabaseConfigured?: boolean;
}

export async function checkBackendHealth(
  timeoutMs = 3500,
): Promise<BackendHealthResult> {
  const cfg = getRuntimeConfig();

  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1');

  const endpoint = cfg.apiUrl
    ? `${cfg.apiUrl}/health`
    : cfg.isProd && !isLocalHost
      ? '/api/health'
      : '/health';

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(endpoint, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!resp.ok) {
      return {
        reachable: false,
        statusText: `Backend returned HTTP ${resp.status}`,
      };
    }
    const json = (await resp.json()) as {
      ok?: boolean;
      activeRooms?: number;
      supabaseConfigured?: boolean;
    };
    return {
      reachable: Boolean(json?.ok),
      statusText: json?.ok ? 'Online' : 'Unhealthy response',
      activeRooms: json?.activeRooms,
      supabaseConfigured: json?.supabaseConfigured,
    };
  } catch {
    return {
      reachable: false,
      statusText: 'Backend unreachable',
    };
  } finally {
    window.clearTimeout(timer);
  }
}
