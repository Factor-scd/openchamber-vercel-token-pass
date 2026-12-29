import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';

import {
  QUOTA_PROVIDER_PATH,
  readQuotaProviderRequest,
  type QuotaProviderResult,
} from '@openchamber/sdk';

import { readUsage } from './usage';

const port = Number(process.env.OPENCHAMBER_SERVICE_PORT);
const serviceToken = process.env.OPENCHAMBER_SERVICE_TOKEN ?? '';
if (!port || !serviceToken) {
  console.error('OPENCHAMBER_SERVICE_PORT and OPENCHAMBER_SERVICE_TOKEN are required');
  process.exit(1);
}

const PROVIDER = 'vercel';
const BODY_LIMIT_BYTES = 64 * 1024;
const EXPECTED_AUTHORIZATION = Buffer.from(`Bearer ${serviceToken}`);

const isAuthorized = (header: string | undefined): boolean => {
  if (typeof header !== 'string') return false;
  const actual = Buffer.from(header);
  return actual.length === EXPECTED_AUTHORIZATION.length && timingSafeEqual(actual, EXPECTED_AUTHORIZATION);
};

const send = (res: http.ServerResponse, status: number, body: QuotaProviderResult | { ok: true } | { error: string }): void => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};

const readBody = (req: http.IncomingMessage): Promise<string | null> => new Promise((resolve, reject) => {
  const chunks: Buffer[] = [];
  let bytes = 0;
  let settled = false;
  req.on('data', (chunk: Buffer | string) => {
    if (settled) return;
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
    bytes += buffer.length;
    if (bytes > BODY_LIMIT_BYTES) {
      settled = true;
      resolve(null);
      req.resume();
      return;
    }
    chunks.push(buffer);
  });
  req.on('end', () => {
    if (settled) return;
    settled = true;
    resolve(Buffer.concat(chunks).toString('utf8'));
  });
  req.on('error', (error) => {
    if (settled) return;
    settled = true;
    reject(error);
  });
});

const server = http.createServer((req, res) => {
  if (!isAuthorized(req.headers.authorization)) {
    send(res, 401, { error: 'unauthorized' });
    return;
  }
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  if (url.pathname === '/health') {
    send(res, 200, { ok: true });
    return;
  }
  if (url.pathname !== QUOTA_PROVIDER_PATH || req.method !== 'POST') {
    send(res, 404, { error: 'not-found' });
    return;
  }
  readBody(req).then(async (body) => {
    if (body === null) {
      send(res, 413, { error: 'request body too large' });
      return;
    }
    const request = readQuotaProviderRequest(body);
    if (!request) {
      send(res, 400, { error: 'not a usage call this service understands' });
      return;
    }
    send(res, 200, { ok: true, data: await readUsage(request.input.credentials[PROVIDER]) });
  }).catch(() => send(res, 500, { error: 'could not read the request' }));
});

server.listen(port, '127.0.0.1');
