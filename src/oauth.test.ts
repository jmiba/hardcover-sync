import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import type { Http } from './api.ts';
import { HardcoverClient } from './api.ts';
import { canPublishReviews, HardcoverOAuth, OAUTH_REDIRECT, resolveOAuthClientId } from './oauth.ts';

const issuer = 'https://api.hardcover.app';
const tokens = { access_token: 'access-new', refresh_token: 'refresh-new', expires_in: 120, token_type: 'Bearer' };

void test('OAuth uses the bundled public client ID unless an override is supplied', () => {
  assert.equal(resolveOAuthClientId(''), '15d48f85-4acd-4396-8bed-a4d3fa05e2c3');
  assert.equal(resolveOAuthClientId('  '), resolveOAuthClientId(''));
  assert.equal(resolveOAuthClientId(' app-id '), 'app-id');
});

void test('Hardcover sign-in sends S256 PKCE and accepts only the matching callback once', async () => {
  const requests: Parameters<Http>[0][] = [];
  const oauth = new HardcoverOAuth(async request => {
    requests.push(request);
    return { status: 200, json: tokens };
  }, () => null, () => {});
  const authorize = new URL(await oauth.begin('app-id'));
  assert.equal(authorize.origin + authorize.pathname, 'https://hardcover.app/oauth2/authorize');
  assert.equal(authorize.searchParams.get('redirect_uri'), OAUTH_REDIRECT);
  assert.equal(authorize.searchParams.get('client_id'), 'app-id');
  assert.equal(authorize.searchParams.get('response_type'), 'code');
  assert.equal(authorize.searchParams.get('scope'), 'read:me:content read:library read:catalog:data');
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authorize.searchParams.has('code_verifier'), false);
  assert.equal(await oauth.complete({ state: 'different', iss: issuer, code: 'auth-code' }), undefined);
  assert.equal(requests.length, 0);
  const callback = { state: authorize.searchParams.get('state')!, iss: issuer, code: 'auth-code' };
  assert.equal((await oauth.complete(callback))?.accessToken, 'access-new');
  assert.equal(await oauth.complete(callback), undefined);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, issuer + '/oauth2/token');
  const form = new URLSearchParams(requests[0].body);
  assert.equal(form.get('grant_type'), 'authorization_code');
  assert.equal(form.get('code'), 'auth-code');
  assert.equal(form.get('redirect_uri'), OAUTH_REDIRECT);
  assert.equal(form.get('client_id'), 'app-id');
  assert.equal(form.has('client_secret'), false);
  const verifier = form.get('code_verifier')!;
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(authorize.searchParams.get('code_challenge'), createHash('sha256').update(verifier).digest('base64url'));
});

void test('invalid issuer, denied consent and expired sign-in cannot exchange a code', async () => {
  let now = 0;
  const oauth = new HardcoverOAuth(async () => { assert.fail('Unexpected token request'); }, () => null, () => {}, () => now);
  const callback = async () => {
    const url = new URL(await oauth.begin('app-id'));
    return { state: url.searchParams.get('state')!, iss: issuer, code: 'auth-code' };
  };
  await assert.rejects(oauth.complete({ ...await callback(), iss: 'https://example.test' }), /issuer/);
  await assert.rejects(oauth.complete({ ...await callback(), error: 'access_denied' }), /declined/);
  const expired = await callback();
  now += 600_001;
  await assert.rejects(oauth.complete(expired), /expired/);
});

void test('review consent is opt-in and a later narrower scope disables publishing', async () => {
  let stored = '';
  let response = { ...tokens, scope: 'read:library write:library write:reviews' };
  const oauth = new HardcoverOAuth(async () => ({ status: 200, json: response }), () => stored, value => { stored = value; }, () => 0);
  assert.equal(canPublishReviews(oauth.session()), false);
  const url = new URL(await oauth.begin('app-id', true));
  assert.equal(url.searchParams.get('scope'), 'read:me:content read:library read:catalog:data write:library write:reviews');
  const session = await oauth.complete({ state: url.searchParams.get('state')!, iss: issuer, code: 'code' });
  assert.ok(session);
  oauth.remember(session);
  assert.equal(canPublishReviews(oauth.session()), true);
  response = { ...tokens, scope: 'read:library write:library' };
  await oauth.accessToken('app-id', session.accessToken);
  assert.equal(canPublishReviews(oauth.session()), false);
});

void test('refreshes are shared and replace the token pair before the next request', async () => {
  let stored = '';
  const forms: URLSearchParams[] = [];
  const oauth = new HardcoverOAuth(async request => {
    forms.push(new URLSearchParams(request.body));
    assert.equal(stored, '');
    return { status: 200, json: tokens };
  }, () => stored, value => { stored = value; }, () => 0);
  oauth.remember({ clientId: 'app-id', accessToken: 'access-old', refreshToken: 'refresh-old', expiresAt: 42 });
  assert.deepEqual(await Promise.all([oauth.accessToken('app-id'), oauth.accessToken('app-id')]), ['access-new', 'access-new']);
  assert.equal(forms.length, 1);
  assert.equal(forms[0].get('grant_type'), 'refresh_token');
  assert.equal(forms[0].get('refresh_token'), 'refresh-old');
  assert.equal(oauth.session()?.refreshToken, 'refresh-new');
  await assert.rejects(oauth.accessToken('other-client'), /Connect to Hardcover/);
  assert.equal(await oauth.accessToken('app-id'), 'access-new');
});

void test('a refresh with an uncertain result is not replayed and sign-out revokes the active session', async () => {
  let stored = '';
  const calls: string[] = [];
  const oauth = new HardcoverOAuth(async request => {
    calls.push(request.url);
    if (request.url.endsWith('/token')) throw new Error('Timed out');
    const form = new URLSearchParams(request.body);
    assert.equal(form.get('client_id'), 'app-id');
    assert.equal(form.get('token'), 'refresh-two');
    return { status: 200, json: null };
  }, () => stored, value => { stored = value; }, () => 0);
  oauth.remember({ clientId: 'app-id', accessToken: 'access-one', refreshToken: 'refresh-one', expiresAt: 1 });
  await assert.rejects(oauth.accessToken('app-id'), /Reconnect/);
  await assert.rejects(oauth.accessToken('app-id'), /Connect to Hardcover/);
  oauth.remember({ clientId: 'app-id', accessToken: 'access-two', refreshToken: 'refresh-two', expiresAt: 999_999 });
  await oauth.disconnect();
  assert.equal(stored, '');
  assert.deepEqual(calls, [issuer + '/oauth2/token', issuer + '/oauth2/revoke']);
});

void test('the Hardcover client retries a rejected OAuth bearer once', async () => {
  const rejected: (string | undefined)[] = [];
  const authorization: string[] = [];
  const client = new HardcoverClient(async request => {
    authorization.push(request.headers.Authorization);
    return authorization.length === 1 ? { status: 401, json: {} } : { status: 200, json: { data: { me: [{ id: 5 }] } } };
  }, async token => {
    rejected.push(token);
    return token ? 'replacement' : 'original';
  }, async () => {});
  assert.equal(await client.viewer(), 5);
  assert.deepEqual(rejected, [undefined, 'original']);
  assert.deepEqual(authorization, ['Bearer original', 'Bearer replacement']);
});

// @lat: [[lat.md/development#Development#Validation#Reading field OAuth tests]]
void test('reading write-back requests library write access without requesting review write access', async () => {
  const oauth = new HardcoverOAuth(async () => ({ status: 200, json: tokens }), () => null, () => {});
  const readOnly = new URL(await oauth.begin('app-id'));
  assert.equal(readOnly.searchParams.get('scope')?.includes('write:'), false);
  const reading = new URL(await oauth.begin('app-id', false, true));
  assert.equal(reading.searchParams.get('scope'), 'read:me:content read:library read:catalog:data write:library');
  const reviews = new URL(await oauth.begin('app-id', true, true));
  assert.equal(reviews.searchParams.get('scope'), 'read:me:content read:library read:catalog:data write:library write:reviews');
});
