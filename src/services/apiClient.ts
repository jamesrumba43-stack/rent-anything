import { auth } from '../firebase';

let lastExpiredDispatchAt = 0;

const TERMINAL_AUTH_ERROR_CODES = new Set([
  'auth/user-disabled',
  'auth/user-token-expired',
  'auth/invalid-user-token',
  'auth/id-token-revoked',
  'auth/user-not-found',
  'auth/token-expired',
]);

export function getFirebaseErrorCode(err: unknown): string {
  return typeof err === 'object' && err !== null && 'code' in err
    ? String((err as { code?: string }).code || '')
    : '';
}

export function isTerminalFirebaseAuthError(code: string): boolean {
  return TERMINAL_AUTH_ERROR_CODES.has(code);
}

export function isNetworkFirebaseError(err: unknown): boolean {
  const code = getFirebaseErrorCode(err);
  if (code === 'auth/network-request-failed' || code === 'auth/internal-error') {
    return true;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (err instanceof TypeError && /fetch|network/i.test(err.message)) {
    return true;
  }
  return false;
}

export function notifySessionExpired(message?: string): void {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - lastExpiredDispatchAt < 3000) return;
  lastExpiredDispatchAt = now;
  window.dispatchEvent(
    new CustomEvent('rentanything-session-expired', {
      detail: {
        message:
          message ||
          'Your session has expired or is no longer valid. Please sign in again.',
      },
    })
  );
}

/**
 * Verifies with Firebase Auth whether an active signed-in user is still enabled and
 * non-revoked without ever signing out on temporary offline/network glitches.
 */
export async function checkActiveFirebaseSessionHealth(): Promise<{
  status: 'valid' | 'offline' | 'revoked' | 'none';
  message?: string;
}> {
  const current = auth.currentUser;
  if (!current) return { status: 'none' };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'offline' };
  }

  try {
    await current.getIdToken(true);
    return { status: 'valid' };
  } catch (err) {
    const code = getFirebaseErrorCode(err);
    if (isTerminalFirebaseAuthError(code)) {
      return {
        status: 'revoked',
        message:
          code === 'auth/user-disabled'
            ? 'This account has been disabled. Please contact RentAnything support.'
            : 'Your authentication session has expired or was revoked. Please sign in again.',
      };
    }
    return { status: 'offline' };
  }
}

export async function getAuthHeaders(
  includeJsonContentType = true,
  forceRefreshToken = false
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  const current = auth.currentUser;
  if (current) {
    try {
      const token = await current.getIdToken(forceRefreshToken);
      headers['Authorization'] = `Bearer ${token}`;
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (isTerminalFirebaseAuthError(code)) {
        notifySessionExpired(
          code === 'auth/user-disabled'
            ? 'This account has been disabled.'
            : 'Your session expired. Please sign in again.'
        );
      }
      // Network/offline failures leave auth.currentUser intact without logging out
    }
  }
  return headers;
}

export interface ParsedApiResponse<T> {
  ok: boolean;
  status: number;
  data: T | null;
  isJson: boolean;
  errorMessage?: string;
}

async function handleUnexpected401WithCurrentUser(errorMessage?: string): Promise<void> {
  if (!auth.currentUser) return;

  const lower = (errorMessage || '').toLowerCase();
  if (lower.includes('suspended') || lower.includes('disabled')) {
    notifySessionExpired(errorMessage);
    return;
  }

  // Only sign out if Firebase itself confirms the session is revoked or disabled.
  // Never wipe persistent auth over a stale 1-hour ID token or offline glitch.
  const health = await checkActiveFirebaseSessionHealth();
  if (health.status === 'revoked') {
    notifySessionExpired(health.message || errorMessage);
  }
}

export async function parseJsonResponse<T>(
  res: Response,
  endpointLabel: string
): Promise<ParsedApiResponse<T>> {
  const contentType = res.headers.get('content-type') || '';
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      isJson: false,
      errorMessage: `Failed to read response from ${endpointLabel} (HTTP ${res.status}).`,
    };
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    if (res.status === 401 && auth.currentUser) {
      await handleUnexpected401WithCurrentUser();
    }
    return {
      ok: res.ok,
      status: res.status,
      data: null,
      isJson: false,
      errorMessage: res.ok
        ? undefined
        : `Server returned an empty response from ${endpointLabel} (HTTP ${res.status}).`,
    };
  }

  if (
    contentType.includes('application/json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[')
  ) {
    try {
      const parsed = JSON.parse(trimmed) as T;
      if (res.status === 401 && auth.currentUser) {
        const errText =
          typeof parsed === 'object' && parsed !== null && 'error' in parsed
            ? String((parsed as { error?: string }).error || '')
            : '';
        await handleUnexpected401WithCurrentUser(errText || undefined);
      }
      return {
        ok: res.ok,
        status: res.status,
        data: parsed,
        isJson: true,
      };
    } catch {
      return {
        ok: false,
        status: res.status,
        data: null,
        isJson: false,
        errorMessage: `Invalid JSON response received from ${endpointLabel} (HTTP ${res.status}).`,
      };
    }
  }

  return {
    ok: false,
    status: res.status,
    data: null,
    isJson: false,
    errorMessage: `Unexpected non-JSON server response from ${endpointLabel} (HTTP ${res.status}). Please refresh and try again.`,
  };
}
