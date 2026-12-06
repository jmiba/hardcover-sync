import type { Http, HttpResponse } from './api.ts';
import { record } from './api.ts';

const ISSUER = 'https://api.hardcover.app';
const ENDPOINT = ISSUER + '/oauth2/';
const AUTHORIZE = 'https://hardcover.app/oauth2/authorize';
export const OAUTH_ACTION = 'hardcover-sync-auth';
export const OAUTH_REDIRECT = 'obsidian://' + OAUTH_ACTION;
export const OAUTH_SCOPES = ['read:me:content', 'read:library', 'read:catalog:data'];
export const REVIEW_SCOPES = ['write:library', 'write:reviews'];
const PUBLIC_CLIENT_ID = '15d48f85-4acd-4396-8bed-a4d3fa05e2c3';
const SIGN_IN_REQUIRED = 'Connect to Hardcover in Hardcover Sync settings.';

export function resolveOAuthClientId(override: string): string {
  return override.trim() || PUBLIC_CLIENT_ID;
}

interface PendingSignIn {
  clientId: string;
  verifier: string;
  state: string;
  expiresAt: number;
  scopes: string[];
}

export interface OAuthSession {
  clientId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scopes?: string[];
}

export function canPublishReviews(session: OAuthSession | undefined): boolean {
  return REVIEW_SCOPES.every(scope => session?.scopes?.includes(scope));
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function randomValue(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

function validValue(value: unknown): value is string {
  return typeof value === 'string' && /^[!-~]+$/.test(value);
}

// @lat: [[sync#Hardcover OAuth]]
export class HardcoverOAuth {
  private pending?: PendingSignIn;
  private refreshing?: Promise<OAuthSession>;
  private readonly http: Http;
  private readonly read: () => string | null;
  private readonly write: (value: string) => void;
  private readonly now: () => number;

  constructor(http: Http, read: () => string | null, write: (value: string) => void, now = Date.now) {
    this.http = http;
    this.read = read;
    this.write = write;
    this.now = now;
  }

  async begin(clientId: string, reviewPublishing = false, readingWriteback = false): Promise<string> {
    if (!/^[A-Za-z0-9._~-]+$/.test(clientId)) {
      throw new Error('The custom Hardcover client ID is invalid. Clear it in Advanced OAuth settings to use the built-in app.');
    }
    const scopes = reviewPublishing ? [...OAUTH_SCOPES, ...REVIEW_SCOPES]
      : readingWriteback ? [...OAUTH_SCOPES, 'write:library'] : OAUTH_SCOPES;
    const pending = { clientId, verifier: randomValue(), state: randomValue(), expiresAt: this.now() + 600_000, scopes };
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.verifier));
    this.pending = pending;
    const url = new URL(AUTHORIZE);
    url.search = new URLSearchParams({
      response_type: 'code', client_id: clientId, redirect_uri: OAUTH_REDIRECT, scope: scopes.join(' '),
      state: pending.state, code_challenge: base64Url(new Uint8Array(digest)), code_challenge_method: 'S256'
    }).toString();
    return url.href;
  }

  cancel(): void { this.pending = undefined; }

  async complete(params: Record<string, string>): Promise<OAuthSession | undefined> {
    const pending = this.pending;
    if (!pending || params.state !== pending.state) return;
    this.cancel();
    if (pending.expiresAt <= this.now()) throw new Error('Hardcover sign-in expired. Start it again in settings.');
    if (params.iss !== ISSUER) throw new Error('Hardcover sign-in returned an unexpected issuer.');
    if (params.error || !validValue(params.code)) throw new Error('Hardcover sign-in was cancelled or declined.');
    return this.exchange(pending.clientId, {
      grant_type: 'authorization_code', code: params.code, code_verifier: pending.verifier, redirect_uri: OAUTH_REDIRECT
    }, pending.scopes);
  }

  session(): OAuthSession | undefined {
    const stored = this.read();
    if (!stored) return;
    try {
      const value = record(JSON.parse(stored));
      const { clientId, accessToken, refreshToken, expiresAt, scopes } = value;
      if (validValue(clientId) && validValue(accessToken) && validValue(refreshToken) &&
        typeof expiresAt === 'number' && Number.isFinite(expiresAt)) {
        return { clientId, accessToken, refreshToken, expiresAt,
          scopes: Array.isArray(scopes) ? scopes.filter((scope): scope is string => typeof scope === 'string') : undefined };
      }
    } catch {
      return;
    }
  }

  remember(session: OAuthSession): void { this.write(JSON.stringify(session)); }

  async accessToken(clientId: string, rejected?: string): Promise<string> {
    if (this.refreshing) {
      const session = await this.refreshing;
      if (session.clientId !== clientId) throw new Error(SIGN_IN_REQUIRED);
      return session.accessToken;
    }
    const session = this.session();
    if (!session || session.clientId !== clientId) throw new Error(SIGN_IN_REQUIRED);
    if (session.expiresAt > this.now() + 60_000 && session.accessToken !== rejected) return session.accessToken;
    // A request that loses its response may already have consumed the rotating refresh token.
    this.write('');
    this.refreshing = this.exchange(clientId, { grant_type: 'refresh_token', refresh_token: session.refreshToken }, session.scopes)
      .then(replacement => { this.remember(replacement); return replacement; })
      .catch(() => { throw new Error('Hardcover could not renew this session. Reconnect in Hardcover Sync settings.'); });
    try {
      return (await this.refreshing).accessToken;
    } finally {
      this.refreshing = undefined;
    }
  }

  async revoke(session: OAuthSession): Promise<void> {
    const response = await this.post('revoke', {
      client_id: session.clientId, token: session.refreshToken, token_type_hint: 'refresh_token'
    });
    if (response.status < 200 || response.status >= 300) throw new Error('Hardcover could not revoke this session. Try disconnecting again.');
  }

  async disconnect(): Promise<void> {
    this.cancel();
    const session = this.session();
    if (session) await this.revoke(session);
    this.write('');
  }

  private async exchange(clientId: string, parameters: Record<string, string>, priorScopes?: string[]): Promise<OAuthSession> {
    const response = await this.post('token', { client_id: clientId, ...parameters });
    if (response.status < 200 || response.status >= 300) {
      throw new Error('Hardcover rejected the OAuth exchange. Check the app registration and start sign-in again.');
    }
    const { access_token, refresh_token, expires_in, token_type, scope } = record(response.json);
    if (!validValue(access_token) || !validValue(refresh_token) || typeof expires_in !== 'number' ||
      !Number.isSafeInteger(expires_in) || expires_in <= 0 || typeof token_type !== 'string' || token_type.toLowerCase() !== 'bearer') {
      throw new Error('Hardcover returned an invalid OAuth token response.');
    }
    return { clientId, accessToken: access_token, refreshToken: refresh_token, expiresAt: this.now() + expires_in * 1000,
      scopes: scope === undefined ? priorScopes : typeof scope === 'string' ? scope.split(/\s+/).filter(Boolean) : [] };
  }

  private async post(path: 'token' | 'revoke', parameters: Record<string, string>): Promise<HttpResponse> {
    try {
      return await this.http({
        url: ENDPOINT + path, method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(parameters).toString()
      });
    } catch {
      throw new Error('Could not reach Hardcover for OAuth. Check your connection and try again.');
    }
  }
}
