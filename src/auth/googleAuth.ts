import { beginRequest, endRequest } from '../lib/pending';

export type GoogleUser = {
  email: string;
  name: string;
  picture: string;
};

export class AuthError extends Error {}

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  DRIVE_SCOPE,
].join(' ');
const DRIVE_DENIED = 'Google signed you in, but Drive was not allowed. Click Continue with Google again. If Google shows a checkbox for Drive, tick it, then click Continue.';

const STORAGE_KEY = 'fh.session.v1';

type Snapshot = {
  user: GoogleUser | null;
  configured: boolean;
};

type TokenResponse = {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
};

export function grantsDrive(scope: string | undefined): boolean {
  return (scope ?? '').split(/\s+/).includes(DRIVE_SCOPE);
}

let user: GoogleUser | null = null;
let token = '';
let expiresAt = 0;
let snapshot: Snapshot = { user: null, configured: false };
const listeners = new Set<() => void>();
let gis: Promise<void> | null = null;
let client: { requestAccessToken: (override?: { prompt?: '' | 'consent'; scope?: string }) => void } | null = null;
let onToken: ((response: TokenResponse) => void) | null = null;
let onError: ((message: string) => void) | null = null;
let queue: Promise<unknown> = Promise.resolve();

export function clientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
}

export function platformAdmins(): string[] {
  return (import.meta.env.VITE_PLATFORM_ADMIN_EMAILS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function emit() {
  snapshot = { user, configured: Boolean(clientId()) };
  listeners.forEach((listener) => listener());
}

function persist() {
  if (!user) {
    sessionStorage.removeItem(STORAGE_KEY);
    return;
  }
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ user, token, expiresAt }));
}

export function restoreSession() {
  snapshot = { user: null, configured: Boolean(clientId()) };
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as { user?: GoogleUser; token?: string; expiresAt?: number };
    if (!saved.user?.email) return;
    user = { email: saved.user.email.toLowerCase(), name: saved.user.name || saved.user.email, picture: saved.user.picture || '' };
    if (saved.token && saved.expiresAt && saved.expiresAt > Date.now() + 60_000) {
      token = saved.token;
      expiresAt = saved.expiresAt;
    }
  } catch {
    sessionStorage.removeItem(STORAGE_KEY);
  }
  emit();
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot(): Snapshot {
  return snapshot;
}

function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  gis ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new AuthError('Could not load Google sign-in. Check your connection and try again.'));
    document.head.appendChild(script);
  });
  return gis;
}

function tokenClient() {
  if (!window.google?.accounts?.oauth2) throw new AuthError('Google sign-in is still loading. Try again.');
  client ??= window.google.accounts.oauth2.initTokenClient({
    client_id: clientId(),
    scope: SCOPES,
    callback: (response) => onToken?.(response),
    error_callback: (error) => onError?.(error.message || 'Allow pop-ups for this site, then sign in again.'),
  });
  return client;
}

function requestToken(prompt: '' | 'consent'): Promise<string> {
  const run = queue.then(() => new Promise<string>((resolve, reject) => {
    let settled = false;
    const finish = (handler: () => void) => {
      if (settled) return;
      settled = true;
      onToken = null;
      onError = null;
      handler();
    };
    onToken = (response) => finish(() => {
      if (!response.access_token || response.error) {
        reject(new AuthError(response.error_description || 'Google sign-in was cancelled.'));
        return;
      }
      if (response.scope && !grantsDrive(response.scope)) {
        window.google?.accounts.oauth2.revoke(response.access_token, () => undefined);
        reject(new AuthError(DRIVE_DENIED));
        return;
      }
      token = response.access_token;
      expiresAt = Date.now() + (response.expires_in ?? 3600) * 1000;
      persist();
      resolve(token);
    });
    onError = (message) => finish(() => reject(new AuthError(message)));
    tokenClient().requestAccessToken({ prompt, scope: SCOPES });
  }));
  queue = run.then(() => undefined, () => undefined);
  return run;
}

async function fetchProfile(accessToken: string): Promise<GoogleUser> {
  const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new AuthError('Google did not return the account profile.');
  const body = (await response.json()) as { email?: string; name?: string; picture?: string };
  if (!body.email) throw new AuthError('This Google account has no email address.');
  return { email: body.email.toLowerCase(), name: body.name || body.email, picture: body.picture || '' };
}

export async function signIn(): Promise<void> {
  if (!clientId()) throw new AuthError('Add a Google OAuth client ID before signing in.');
  beginRequest();
  try {
    await loadGis();
    const accessToken = await requestToken('consent');
    user = await fetchProfile(accessToken);
    persist();
    emit();
  } finally {
    endRequest();
  }
}

export async function signOut(): Promise<void> {
  const current = token;
  user = null;
  token = '';
  expiresAt = 0;
  persist();
  emit();
  if (current && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(current, () => undefined);
  }
}

export async function forceRefresh(): Promise<string> {
  token = '';
  expiresAt = 0;
  persist();
  return getAccessToken();
}

export async function getAccessToken(): Promise<string> {
  if (token && expiresAt > Date.now() + 60_000) return token;
  if (!user) throw new AuthError('Sign in to continue.');
  await loadGis();
  try {
    return await requestToken('');
  } catch {
    token = '';
    expiresAt = 0;
    persist();
    throw new AuthError('Your Google session expired. Sign in again.');
  }
}
