// In-memory session token for Email/Password accounts (never stored in localStorage/sessionStorage)
let activeSessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  activeSessionToken = token;
}

export function getSessionToken(): string | null {
  return activeSessionToken;
}

export function clearSessionToken(): void {
  activeSessionToken = null;
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!activeSessionToken) {
    throw new Error('Authentication required. Please sign in.');
  }

  headers.set('Authorization', `Bearer ${activeSessionToken}`);
  return fetch(input, { ...init, headers });
}
