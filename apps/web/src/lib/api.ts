export interface HealthChecks {
  database: string;
  navidrome: string;
  lidarr: string;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  uptime_seconds: number;
  timestamp: number;
  checks: HealthChecks;
}

export interface PublicConfig {
  name: string;
  version: string;
  api_version: string;
  environment: string;
  phase: number;
  features: {
    auth: string;
    multi_user: boolean;
    pwa: boolean;
    tauri: boolean;
    library_backend: string;
  };
}

interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
  };
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    let message = `Erreur HTTP ${response.status}`;
    try {
      const body = (await response.json()) as ApiErrorEnvelope;
      if (body.error?.message) {
        message = body.error.message;
      }
    } catch {
      // Réponse non JSON : on garde le message HTTP générique.
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export const api = {
  health: () => getJson<HealthResponse>('/api/health'),
  config: () => getJson<PublicConfig>('/api/config'),
};
