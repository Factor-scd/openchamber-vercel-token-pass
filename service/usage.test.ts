import { describe, expect, test } from 'bun:test';

import type { QuotaProviderCredential } from '@openchamber/sdk';
import { quotaProviderSchemasV1 } from '@openchamber/sdk/schemas';

import { mapCredits, readUsage } from './usage';

const schema = quotaProviderSchemasV1.data['usage.read'];
const parse = (payload: unknown) => schema.parse(mapCredits(payload));

const sample = {
  balance: '95.50',
  token_pass: {
    remaining: '12.34',
    resets_at: '2026-12-01T00:00:00.000Z',
    window: {
      limit: '4.00',
      used: '1.25',
      started_at: '2026-11-15T12:00:00.000Z',
      resets_at: '2026-11-15T17:00:00.000Z',
    },
  },
  total_used: '4.50',
};

describe('mapCredits', () => {
  test('maps the documented sample to percentages with no dollar amounts on Token Pass rows', () => {
    const result = parse(sample);
    expect(result.ok).toBe(true);
    expect(result.configured).toBe(true);
    expect(result.planLabel).toBe('Token Pass');
    expect(result.usage?.windows['5h']).toEqual({
      usedPercent: 31.25,
      windowSeconds: 18_000,
      resetAt: Date.parse('2026-11-15T17:00:00.000Z'),
    });
    expect(result.usage?.windows.monthly).toEqual({
      usedPercent: 38.3,
      resetAt: Date.parse('2026-12-01T00:00:00.000Z'),
    });
    expect(result.usage?.windows.credits_balance).toEqual({ usedPercent: null, valueLabel: '$95.50' });
  });

  test('uses granted for the monthly percentage when present', () => {
    const result = parse({
      balance: '5',
      token_pass: {
        granted: '5',
        remaining: '4.9995',
        resets_at: '2027-01-18T08:00:00.000Z',
        window: {
          limit: '1',
          used: '0.0005',
          started_at: '2026-12-19T07:00:00.000Z',
          resets_at: '2026-12-19T12:00:00.000Z',
        },
      },
      total_used: '0.0005',
    });
    expect(result.usage?.windows['5h']?.usedPercent).toBe(0.05);
    expect(result.usage?.windows.monthly?.usedPercent).toBe(0.01);
    expect(result.usage?.windows['5h']?.value).toBeUndefined();
    expect(result.usage?.windows['5h']?.valueLabel).toBeUndefined();
    expect(result.usage?.windows.monthly?.valueLabel).toBeUndefined();
  });

  test('shows a round monthly percentage matching the web UI', () => {
    const result = parse({
      token_pass: {
        granted: '5',
        remaining: '4.96',
        resets_at: '2027-01-29T08:00:00.000Z',
        window: { limit: '1', used: '0.04', resets_at: '2026-12-29T19:08:00.000Z' },
      },
    });
    expect(result.usage?.windows['5h']?.usedPercent).toBe(4);
    expect(result.usage?.windows.monthly?.usedPercent).toBe(0.8);
  });

  test('clamps overuse and proration values to 0 through 100', () => {
    const over = parse({ token_pass: { granted: '5', remaining: '0', window: { limit: '1', used: '1.5' } } });
    expect(over.usage?.windows['5h']?.usedPercent).toBe(100);
    expect(over.usage?.windows.monthly?.usedPercent).toBe(100);
    const extra = parse({ token_pass: { granted: '5', remaining: '6', window: { limit: '1', used: '0' } } });
    expect(extra.usage?.windows.monthly?.usedPercent).toBe(0);
  });

  test('shows monthly percentage for Token Pass Plus from granted with no window', () => {
    const result = parse({
      balance: '3.00',
      token_pass: { granted: '20', remaining: '10', resets_at: '2026-12-01T00:00:00.000Z', window: null },
    });
    expect(result.planLabel).toBe('Token Pass');
    expect(result.usage?.windows['5h']).toBeUndefined();
    expect(result.usage?.windows.monthly).toEqual({
      usedPercent: 50,
      resetAt: Date.parse('2026-12-01T00:00:00.000Z'),
    });
    expect(result.usage?.windows.credits_balance?.valueLabel).toBe('$3.00');
  });

  test('falls back to remaining dollars when granted and the 5-hour window are both absent', () => {
    const result = parse({
      balance: '3.00',
      token_pass: { remaining: '7.5', resets_at: '2026-12-01T00:00:00.000Z', window: null },
    });
    expect(result.planLabel).toBe('Token Pass');
    expect(result.usage?.windows['5h']).toBeUndefined();
    expect(result.usage?.windows.monthly).toEqual({
      usedPercent: null,
      resetAt: Date.parse('2026-12-01T00:00:00.000Z'),
      valueLabel: '$7.50 left',
    });
  });

  test('handles no Token Pass with only the AI Gateway balance', () => {
    const result = parse({ balance: '0.00', token_pass: null, total_used: '4.50' });
    expect(result.planLabel).toBe('AI Gateway');
    expect(Object.keys(result.usage?.windows ?? {})).toEqual(['credits_balance']);
    expect(result.usage?.windows.credits_balance).toEqual({ usedPercent: null, valueLabel: '$0.00' });
  });

  test('skips unusable values and reports empty data', () => {
    expect(mapCredits(null)).toMatchObject({ ok: false, configured: true, usage: null });
    expect(mapCredits({ balance: 'not a number', token_pass: { remaining: '', window: { used: 'x', limit: '0' } } }))
      .toMatchObject({ ok: false, configured: true, error: 'No usage data in the Vercel response.', usage: null });
  });
});

describe('readUsage', () => {
  const api = (key: string): QuotaProviderCredential => ({ type: 'api', key });
  const oauth: QuotaProviderCredential = { type: 'oauth', access: 'oauth-token', refresh: 'r', expires: 1 };
  const fetchReturning = (response: Response | Error, seen?: { auth?: string }) => (
    (async (_url: string | URL | Request, init?: RequestInit) => {
      if (seen) seen.auth = (init?.headers as Record<string, string>)?.authorization;
      if (response instanceof Error) throw response;
      return response;
    }) as unknown as typeof fetch
  );

  test('returns not configured without a credential', async () => {
    expect(await readUsage(undefined)).toEqual({ ok: false, configured: false, error: 'Not configured', usage: null });
  });

  test('rejects malformed credentials before sending a request', async () => {
    let called = 0;
    const fetchImpl = (() => {
      called += 1;
      throw new Error('must not be called');
    }) as unknown as typeof fetch;
    const credentials = [
      { type: 'api' },
      { type: 'api', key: 42 },
      { type: 'oauth' },
      { type: 'unknown', key: 'k' },
      { type: 'api', key: 'sk-secret\r\nX-Injected: yes' },
      { type: 'api', key: 'sk-secret\0tail' },
      { type: 'api', key: '   ' },
    ];
    for (const credential of credentials) {
      const result = await readUsage(credential as unknown as QuotaProviderCredential, fetchImpl);
      expect(result).toMatchObject({ ok: false, configured: true, usage: null, error: expect.stringContaining('missing or malformed') });
      expect(String(result.error)).not.toContain('sk-secret');
    }
    expect(called).toBe(0);
  });

  test('sends the API key or OAuth access token as a bearer to the credits endpoint', async () => {
    const seenApi: { auth?: string } = {};
    const seenOAuth: { auth?: string } = {};
    const ok = () => new Response(JSON.stringify(sample), { status: 200 });
    expect((await readUsage(api('key-1'), fetchReturning(ok(), seenApi))).ok).toBe(true);
    expect((await readUsage(oauth, fetchReturning(ok(), seenOAuth))).ok).toBe(true);
    expect(seenApi.auth).toBe('Bearer key-1');
    expect(seenOAuth.auth).toBe('Bearer oauth-token');
  });

  test('reports refused keys, HTTP errors and bad JSON', async () => {
    expect(await readUsage(api('bad'), fetchReturning(new Response('{}', { status: 401 }))))
      .toMatchObject({ ok: false, configured: true, usage: null, error: expect.stringContaining('refused') });
    expect(await readUsage(api('bad'), fetchReturning(new Response('{}', { status: 403 }))))
      .toMatchObject({ ok: false, configured: true, usage: null, error: expect.stringContaining('refused') });
    expect(await readUsage(api('k'), fetchReturning(new Response('{}', { status: 503 }))))
      .toMatchObject({ ok: false, configured: true, usage: null, error: 'Vercel AI Gateway answered 503.' });
    expect(await readUsage(api('k'), fetchReturning(new Response('not json', { status: 200 }))))
      .toMatchObject({ ok: false, configured: true, usage: null, error: expect.stringContaining('other than JSON') });
  });

  test('hides fetch error details so a credential cannot leak into the error text', async () => {
    const leaked = new Error("Header '14' has invalid value: 'Bearer sk-super-secret\\r\\nX-Injected: yes'.");
    const result = await readUsage(api('sk-super-secret'), fetchReturning(leaked));
    expect(result).toEqual({
      ok: false,
      configured: true,
      usage: null,
      error: 'Vercel AI Gateway could not be reached. Check your connection and try again.',
    });
    expect(String(result.error)).not.toContain('sk-super-secret');
  });

  test('reports timeouts with a fixed message', async () => {
    const timeout = Object.assign(new Error('The operation timed out'), { name: 'TimeoutError' });
    expect(await readUsage(api('k'), fetchReturning(timeout))).toMatchObject({
      ok: false,
      configured: true,
      usage: null,
      error: 'Vercel AI Gateway did not answer in time.',
    });
  });
});
