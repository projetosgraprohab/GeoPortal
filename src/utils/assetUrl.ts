/**
 * Utilitários de resolução de URLs estáticas, Cache-Busting determinístico
 * e sincronização direta de camadas cartográficas com o servidor Express / GitHub Pages.
 */

export function appendCacheBuster(url: string): string {
  if (!url) return url;
  const cleanUrl = url.trim();
  const separator = cleanUrl.includes('?') ? '&' : '?';
  return `${cleanUrl}${separator}_cb=${Date.now()}`;
}

export function resolvePublicAssetUrl(relativePath: string): string {
  if (!relativePath) return '';
  if (relativePath.startsWith('http://') || relativePath.startsWith('https://')) {
    return relativePath;
  }
  const baseUrl = (import.meta as any).env?.BASE_URL || './';
  const cleanPath = relativePath.replace(/^\.?\//, '');
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}${cleanPath}`;
}

export async function fetchPublicAsset(url: string, init?: RequestInit): Promise<Response> {
  const resolvedUrl = resolvePublicAssetUrl(url);
  const bustedUrl = appendCacheBuster(resolvedUrl);

  return fetch(bustedUrl, {
    ...init,
    cache: 'no-store',
    headers: {
      ...(init?.headers || {}),
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    },
  });
}

export async function fetchPublicJson<T = any>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetchPublicAsset(url, init);
  if (!response.ok) {
    throw new Error(`Falha ao buscar recurso JSON (${response.status}): ${url}`);
  }
  const text = await response.text();
  return JSON.parse(text) as T;
}

const STATIC_GESTOR_PASSCODE_SHA256 =
  '298e30a8919b3bf2e941bb25837c8a8a37b794b97c5aaf59a2a9801a1e0a28893';

async function computeSha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function authenticateGestor(
  password: string
): Promise<{ ok: boolean; token: string | null; error?: string }> {
  const trimmed = password || '';
  if (!trimmed) {
    return { ok: false, token: null, error: 'Informe a senha de gestor.' };
  }

  try {
    const response = await fetch('/api/auth/gestor', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      },
      body: JSON.stringify({ password: trimmed }),
    });

    if (response.ok) {
      const payload = await response.json();
      return { ok: true, token: typeof payload?.token === 'string' ? payload.token : null };
    }

    if (response.status === 401) {
      return { ok: false, token: null, error: 'Senha incorreta. Tente novamente.' };
    }
  } catch {
    // Fallback below when hosted as a static site (e.g., GitHub Pages) without Express backend
  }

  // Static-hosting fallback verification via Web Crypto SHA-256 digest
  try {
    const digest = await computeSha256Hex(trimmed);
    if (digest === STATIC_GESTOR_PASSCODE_SHA256) {
      return { ok: true, token: null };
    }
    return { ok: false, token: null, error: 'Senha incorreta. Tente novamente.' };
  } catch {
    return { ok: false, token: null, error: 'Não foi possível validar a senha neste navegador.' };
  }
}

export async function logoutGestor(authToken?: string | null): Promise<void> {
  if (!authToken) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${authToken}`,
      },
    });
  } catch {
    // Ignore in static/offline environments
  }
}

export async function syncLayersToPublicServer(
  layers: any[],
  authToken?: string | null
): Promise<boolean> {
  if (!authToken) return false;
  try {
    const response = await fetch('/api/layers/sync-public', {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0',
      },
      body: JSON.stringify({ layers }),
    });
    return response.ok;
  } catch (err) {
    console.warn('Sincronização com servidor público indisponível (modo estático/offline):', err);
    return false;
  }
}
