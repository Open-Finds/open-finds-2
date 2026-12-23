import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';

let privateKey = '';
beforeAll(() => {
  privateKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
});

const account = () => JSON.stringify({
  type: 'service_account', project_id: 'the-unsaved-test', private_key_id: 'x',
  private_key: privateKey, client_email: 'firebase-adminsdk@the-unsaved-test.iam.gserviceaccount.com',
});

function db(tokens: string[]) {
  const deleted: string[][] = [];
  const client = {
    deleted,
    from: vi.fn(() => ({
      select: () => ({ in: async () => ({ data: tokens.map((token) => ({ token })), error: null }) }),
      delete: () => ({ in: async (_c: string, list: string[]) => { deleted.push(list); return { error: null }; } }),
    })),
  };
  return client;
}

let env: Record<string, string> = {};
beforeEach(() => {
  vi.resetModules();
  env = { FCM_SERVICE_ACCOUNT: '' };
  vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] ?? '' }, serve: vi.fn() });
});

describe('Firebase phone notifications', () => {
  it('does nothing when Firebase is not set up', async () => {
    const { sendFcm } = await import('./fcm');
    const client = db(['t1']);
    expect(await sendFcm(client as never, ['u'], { title: 'a', body: 'b', data: {} })).toMatchObject({ sent: 0, fcm: 'not_configured' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refuses a secret that is not a service account file', async () => {
    const { parseServiceAccount } = await import('./fcm');
    expect(parseServiceAccount('{"private_key_id":"abc"}')).toBeNull();
    expect(parseServiceAccount('not json')).toBeNull();
    expect(parseServiceAccount(account())).not.toBeNull();
  });

  it('signs in to Google, sends to each phone, and forgets phones that are gone', async () => {
    env.FCM_SERVICE_ACCOUNT = account();
    const calls: { url: string; body: string }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body) });
      if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'google-token', expires_in: 3600 }));
      if (String(init.body).includes('dead-phone')) return new Response('{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}', { status: 404 });
      return new Response('{}');
    }));
    const { sendFcm } = await import('./fcm');
    const client = db(['good-phone', 'dead-phone']);
    const result = await sendFcm(client as never, ['u'], { title: 'Date set', body: 'Sat 3 Jan', data: { url: 'https://evil.example', plan_id: 'p', n: 3 } });
    expect(result).toEqual({ sent: 1, failed: 1, total: 2 });
    expect(calls[0].url).toBe('https://oauth2.googleapis.com/token');
    expect(calls[0].body).toContain('grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer');
    expect(calls[1].url).toBe('https://fcm.googleapis.com/v1/projects/the-unsaved-test/messages:send');
    const sent = JSON.parse(calls[1].body).message;
    expect(sent.notification).toEqual({ title: 'Date set', body: 'Sat 3 Jan' });
    expect(sent.data).toEqual({ url: '/', plan_id: 'p', n: '3' });
    expect(client.deleted).toEqual([['dead-phone']]);
    expect(JSON.stringify(calls)).not.toContain('PRIVATE KEY');
  });

  it('keeps going when Google refuses the key, without leaking it', async () => {
    env.FCM_SERVICE_ACCOUNT = account();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"invalid_grant"}', { status: 400 })));
    const { sendFcm } = await import('./fcm');
    expect(await sendFcm(db(['p']) as never, ['u'], { title: 'a', body: 'b', data: {} })).toMatchObject({ sent: 0, failed: 1, fcm: 'misconfigured' });
    expect(JSON.stringify(errors.mock.calls)).not.toContain('PRIVATE KEY');
  });
});
