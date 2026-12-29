import {
  QUOTA_PROVIDER_ERROR_MESSAGE_MAX,
  type QuotaProviderCredential,
  type QuotaProviderUsageData,
  type QuotaProviderWindow,
} from '@openchamber/sdk';

const CREDITS_URL = 'https://ai-gateway.vercel.sh/v1/credits';
const FIVE_HOURS = 5 * 3_600;
const REQUEST_TIMEOUT_MS = 10_000;

const failure = (error: string): QuotaProviderUsageData => ({
  ok: false,
  configured: true,
  error: error.slice(0, QUOTA_PROVIDER_ERROR_MESSAGE_MAX),
  usage: null,
});

const isRecord = (value: unknown): value is Record<string, unknown> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

const toAmount = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

const toTimestamp = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round(value >= 1e12 ? value : value * 1000);
  }
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
};

const formatUsd = (amount: number): string => `$${amount.toFixed(2)}`;

const percentOf = (used: number, total: number): number => {
  const percent = Math.max(0, Math.min(100, (used / total) * 100));
  return Math.round(percent * 100) / 100;
};

export const mapCredits = (payload: unknown): QuotaProviderUsageData => {
  if (!isRecord(payload)) {
    return failure('Vercel AI Gateway answered something this extension cannot read.');
  }

  const tokenPass = isRecord(payload.token_pass) ? payload.token_pass : null;
  const windows: Record<string, QuotaProviderWindow> = {};

  if (tokenPass) {
    const window = isRecord(tokenPass.window) ? tokenPass.window : null;
    const windowLimit = window ? toAmount(window.limit) : null;

    if (window && windowLimit !== null && windowLimit > 0) {
      const used = toAmount(window.used);
      if (used !== null) {
        const resetAt = toTimestamp(window.resets_at);
        windows['5h'] = {
          usedPercent: percentOf(used, windowLimit),
          windowSeconds: FIVE_HOURS,
          ...(resetAt === null ? {} : { resetAt }),
        };
      }
    }

    const granted = toAmount(tokenPass.granted);
    const remaining = toAmount(tokenPass.remaining);
    const monthlyGrant = granted !== null && granted > 0
      ? granted
      : windowLimit !== null && windowLimit > 0 ? windowLimit * 5 : null;
    if (monthlyGrant !== null && remaining !== null) {
      const resetAt = toTimestamp(tokenPass.resets_at);
      windows.monthly = {
        usedPercent: percentOf(monthlyGrant - remaining, monthlyGrant),
        ...(resetAt === null ? {} : { resetAt }),
      };
    }
  }

  const balance = toAmount(payload.balance);
  if (balance !== null) {
    windows.credits_balance = { usedPercent: null, valueLabel: formatUsd(balance) };
  }

  if (Object.keys(windows).length === 0) {
    return failure('No usage data in the Vercel response.');
  }

  return {
    ok: true,
    configured: true,
    planLabel: tokenPass ? 'Token Pass' : 'AI Gateway',
    usage: { windows },
  };
};

const bearerOf = (credential: QuotaProviderCredential): string => (
  credential.type === 'api' ? credential.key : credential.access
);

export const readUsage = async (
  credential: QuotaProviderCredential | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<QuotaProviderUsageData> => {
  if (!credential) return { ok: false, configured: false, error: 'Not configured', usage: null };
  const bearer = bearerOf(credential);
  if (!bearer.trim()) {
    return failure('The Vercel AI Gateway credential is empty. Reconnect the Vercel AI Gateway provider in Settings → Providers.');
  }

  let response: Response;
  try {
    response = await fetchImpl(CREDITS_URL, {
      headers: { authorization: `Bearer ${bearer}`, accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return failure(`Vercel AI Gateway did not answer: ${reason}.`);
  }

  if (response.status === 401 || response.status === 403) {
    return failure('Vercel refused the AI Gateway key. Reconnect the Vercel AI Gateway provider in Settings → Providers.');
  }
  if (!response.ok) return failure(`Vercel AI Gateway answered ${response.status}.`);

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return failure('Vercel AI Gateway answered something other than JSON.');
  }
  return mapCredits(payload);
};
