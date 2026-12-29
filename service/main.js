// service/main.ts
import http from "node:http";
import { timingSafeEqual } from "node:crypto";
// node_modules/@openchamber/sdk/dist/scrollbar-style.js
var GUEST_SCROLLING_ATTRIBUTE = "data-oc-scrolling";
var GUEST_SCROLLBAR_CSS = `
:root {
  /* Quiet at rest like the app's own thumbs; hover gives a clear grab target. */
  --oc-scrollbar-thumb: color-mix(in srgb, var(--oc-muted, currentColor) 18%, transparent);
  --oc-scrollbar-thumb-hover: color-mix(in srgb, var(--oc-muted, currentColor) 36%, transparent);
  scrollbar-gutter: stable;
}
* {
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}
:hover, [${GUEST_SCROLLING_ATTRIBUTE}] {
  scrollbar-color: var(--oc-scrollbar-thumb) transparent;
}
/* Chromium's standard scrollbar properties otherwise override its pseudo-elements. */
@supports selector(::-webkit-scrollbar) {
  *, :hover, [${GUEST_SCROLLING_ATTRIBUTE}] { scrollbar-width: auto; scrollbar-color: auto; }
  ::-webkit-scrollbar { width: 6px; height: 6px; background: transparent; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb {
    background: transparent;
    border-radius: 999px;
    min-width: 24px;
    min-height: 24px;
  }
  :hover::-webkit-scrollbar-thumb, [${GUEST_SCROLLING_ATTRIBUTE}]::-webkit-scrollbar-thumb { background: var(--oc-scrollbar-thumb); }
  ::-webkit-scrollbar-thumb:hover { background: var(--oc-scrollbar-thumb-hover); }
  ::-webkit-scrollbar-corner { background: transparent; }
  ::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
}
@media (forced-colors: active) {
  *, :hover, [${GUEST_SCROLLING_ATTRIBUTE}] { scrollbar-color: auto; }
  ::-webkit-scrollbar-thumb, ::-webkit-scrollbar-thumb:hover { background: CanvasText; }
}
`;
function installGuestScrollbarActivity(doc) {
  const root = doc.documentElement;
  if (root.hasAttribute("data-oc-scrollbar-activity"))
    return;
  root.setAttribute("data-oc-scrollbar-activity", "");
  const timers = new WeakMap;
  doc.addEventListener("scroll", (event) => {
    const target = event.target === doc ? root : event.target;
    if (!(target instanceof Element))
      return;
    if (!target.hasAttribute("data-oc-scrolling"))
      target.setAttribute("data-oc-scrolling", "");
    const pending = timers.get(target);
    if (pending !== undefined)
      clearTimeout(pending);
    timers.set(target, setTimeout(() => {
      timers.delete(target);
      target.removeAttribute("data-oc-scrolling");
    }, 1000));
  }, { capture: true, passive: true });
}
var GUEST_SCROLLBAR_SCRIPT = `(${installGuestScrollbarActivity.toString()})(document);`;
// node_modules/@openchamber/sdk/dist/manifest.js
var GUEST_PROVIDER_LOGO_BYTES_MAX = 1024 * 1024;
var TRACKER_URL_TOKENS = ["{id}", "{segment}", "{segments+}"];
var TRACKER_URL_TOKEN_SET = new Set(TRACKER_URL_TOKENS);
// node_modules/@openchamber/sdk/dist/session-events.js
var GUEST_SESSION_EVENT_TYPES = [
  "turn-finished",
  "turn-failed",
  "permission-asked",
  "question-asked",
  "turn-started",
  "session-created",
  "session-archived",
  "session-deleted"
];
var SESSION_EVENTS_IDLE_MS = 10 * 60000;
var EVENT_TYPES = new Set(GUEST_SESSION_EVENT_TYPES);
// node_modules/@openchamber/sdk/dist/service-host.js
var SERVICE_SCHEDULE_IDLE_MS = 10 * 60000;
var MENTIONS_IDLE_MS = 10 * 60000;
// node_modules/@openchamber/sdk/dist/file-editor.js
var patternExpressions = new Map;
// node_modules/@openchamber/sdk/dist/contract.js
var GUEST_FILE_STAT_KINDS = ["file", "directory", "other", "missing"];
var GUEST_GENERATE_LATE_KEEP_MS = 60 * 60000;
var HOST_REQUEST_ERROR_CODES = [
  "HOST_UNAVAILABLE",
  "HOST_TIMEOUT",
  "HOST_REJECTED",
  "DISCONNECTED",
  "DISABLED",
  "BAD_PATH",
  "NO_INTEGRATION",
  "NO_SERVICE",
  "SERVICE_FAILED",
  "REQUEST_FAILED",
  "RESPONSE_TOO_LARGE",
  "NO_SESSION",
  "SESSION_BUSY",
  "NOT_GRANTED",
  "NO_DIRECTORY",
  "NOT_FOUND",
  "FILE_TOO_LARGE",
  "DENIED",
  "NO_MODEL",
  "MODEL_FAILED",
  "UNSUPPORTED"
];
var SERVICE_STATUS_VALUES = ["stopped", "starting", "ready", "failed"];
var hostRequestErrorCodeSet = new Set(HOST_REQUEST_ERROR_CODES);
var serviceStatusSet = new Set(SERVICE_STATUS_VALUES);
var fileStatKindSet = new Set(GUEST_FILE_STAT_KINDS);
var HOST_PUSH_TYPES = new Set([
  "workspace",
  "shells",
  "knowledge",
  "ready",
  "directory",
  "session",
  "connection",
  "settings",
  "session-lifecycle",
  "item",
  "resolve",
  "action",
  "service-event",
  "status-control-event",
  "popover-closed",
  "file-open",
  "file-snapshot",
  "file-saved",
  "generate-late",
  "microphone-audio",
  "microphone-ended"
]);
// node_modules/@openchamber/sdk/dist/service-providers.js
var BROWSER_CONTROL_ACTIONS = [
  "browser.open",
  "browser.snapshot",
  "browser.click",
  "browser.type",
  "browser.select",
  "browser.scroll",
  "browser.back",
  "browser.forward",
  "browser.inspect",
  "browser.capture",
  "browser.resize",
  "browser.close"
];
var BROWSER_PROVIDER_IDLE_MS = 10 * 60000;
var CONTROL_ACTIONS = new Set(BROWSER_CONTROL_ACTIONS);
var SOURCE_CONTROL_PROVIDER_IDLE_MS = 10 * 60000;
var NOTIFICATIONS_PROVIDER_IDLE_MS = 10 * 60000;
var TRACKER_PROVIDER_IDLE_MS = 10 * 60000;
var QUOTA_PROVIDER_PATH = "/quota";
var QUOTA_PROVIDER_WIRE_VERSION = 1;
var QUOTA_PROVIDER_METHODS = ["usage.read"];
var QUOTA_PROVIDER_ERROR_MESSAGE_MAX = 2000;
var QUOTA_PROVIDER_IDLE_MS = 10 * 60000;
var isQuotaProviderMethod = (value) => QUOTA_PROVIDER_METHODS.some((method) => method === value);
var readQuotaProviderRequest = (body) => {
  let wire;
  try {
    const parsed = JSON.parse(body);
    if (Object(parsed) !== parsed || parsed === null)
      return null;
    wire = parsed;
  } catch {
    return null;
  }
  const { v, requestId, method, provider, input } = wire;
  if (v !== QUOTA_PROVIDER_WIRE_VERSION)
    return null;
  if (String(requestId) !== requestId || requestId.length === 0)
    return null;
  if (String(provider) !== provider || provider.length === 0)
    return null;
  if (String(method) !== method || !isQuotaProviderMethod(method))
    return null;
  if (Object(input) !== input || input === null || input === undefined || Array.isArray(input))
    return null;
  const { credentials } = input;
  if (Object(credentials) !== credentials || credentials === null || Array.isArray(credentials))
    return null;
  if (Object.values(Object(credentials)).some((credential) => Object(credential) !== credential || credential === null || Array.isArray(credential)))
    return null;
  return { v: QUOTA_PROVIDER_WIRE_VERSION, requestId, method, provider, input: { credentials } };
};
// node_modules/@openchamber/sdk/dist/service-surface.js
var SURFACE_CONTROLLERS = ["none", "agent", "user"];
var CONTROLLERS = new Set(SURFACE_CONTROLLERS);
// service/usage.ts
var CREDITS_URL = "https://ai-gateway.vercel.sh/v1/credits";
var FIVE_HOURS = 5 * 3600;
var REQUEST_TIMEOUT_MS = 1e4;
var failure = (error) => ({
  ok: false,
  configured: true,
  error: error.slice(0, QUOTA_PROVIDER_ERROR_MESSAGE_MAX),
  usage: null
});
var isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
var toAmount = (value) => {
  if (typeof value === "number")
    return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== "string" || value.trim() === "")
    return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};
var toTimestamp = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(value >= 1000000000000 ? value : value * 1000);
  }
  if (typeof value !== "string" || value.trim() === "")
    return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
};
var formatUsd = (amount) => `$${amount.toFixed(2)}`;
var percentOf = (used, total) => {
  const percent = Math.max(0, Math.min(100, used / total * 100));
  return Math.round(percent * 100) / 100;
};
var mapCredits = (payload) => {
  if (!isRecord(payload)) {
    return failure("Vercel AI Gateway answered something this extension cannot read.");
  }
  const tokenPass = isRecord(payload.token_pass) ? payload.token_pass : null;
  const windows = {};
  if (tokenPass) {
    const window2 = isRecord(tokenPass.window) ? tokenPass.window : null;
    const windowLimit = window2 ? toAmount(window2.limit) : null;
    if (window2 && windowLimit !== null && windowLimit > 0) {
      const used = toAmount(window2.used);
      if (used !== null) {
        const resetAt = toTimestamp(window2.resets_at);
        windows["5h"] = {
          usedPercent: percentOf(used, windowLimit),
          windowSeconds: FIVE_HOURS,
          ...resetAt === null ? {} : { resetAt }
        };
      }
    }
    const granted = toAmount(tokenPass.granted);
    const remaining = toAmount(tokenPass.remaining);
    const monthlyGrant = granted !== null && granted > 0 ? granted : windowLimit !== null && windowLimit > 0 ? windowLimit * 5 : null;
    if (monthlyGrant !== null && remaining !== null) {
      const resetAt = toTimestamp(tokenPass.resets_at);
      windows.monthly = {
        usedPercent: percentOf(monthlyGrant - remaining, monthlyGrant),
        ...resetAt === null ? {} : { resetAt }
      };
    } else if (remaining !== null) {
      const resetAt = toTimestamp(tokenPass.resets_at);
      windows.monthly = {
        usedPercent: null,
        ...resetAt === null ? {} : { resetAt },
        valueLabel: `${formatUsd(remaining)} left`
      };
    }
  }
  const balance = toAmount(payload.balance);
  if (balance !== null) {
    windows.credits_balance = { usedPercent: null, valueLabel: formatUsd(balance) };
  }
  if (Object.keys(windows).length === 0) {
    return failure("No usage data in the Vercel response.");
  }
  return {
    ok: true,
    configured: true,
    planLabel: tokenPass ? "Token Pass" : "AI Gateway",
    usage: { windows }
  };
};
var bearerOf = (credential) => {
  if (!isRecord(credential))
    return null;
  const value = credential.type === "api" ? credential.key : credential.type === "oauth" ? credential.access : undefined;
  if (typeof value !== "string")
    return null;
  const bearer = value.trim();
  return bearer.length > 0 && !/[\r\n\0]/.test(bearer) ? bearer : null;
};
var MALFORMED_CREDENTIAL = "The Vercel AI Gateway credential is missing or malformed. Reconnect the Vercel AI Gateway provider in Settings → Providers.";
var readUsage = async (credential, fetchImpl = fetch) => {
  if (!credential)
    return { ok: false, configured: false, error: "Not configured", usage: null };
  const bearer = bearerOf(credential);
  if (!bearer)
    return failure(MALFORMED_CREDENTIAL);
  let response;
  try {
    response = await fetchImpl(CREDITS_URL, {
      headers: { authorization: `Bearer ${bearer}`, accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      return failure("Vercel AI Gateway did not answer in time.");
    }
    return failure("Vercel AI Gateway could not be reached. Check your connection and try again.");
  }
  if (response.status === 401 || response.status === 403) {
    return failure("Vercel refused the AI Gateway key. Reconnect the Vercel AI Gateway provider in Settings → Providers.");
  }
  if (!response.ok)
    return failure(`Vercel AI Gateway answered ${response.status}.`);
  let payload;
  try {
    payload = await response.json();
  } catch {
    return failure("Vercel AI Gateway answered something other than JSON.");
  }
  return mapCredits(payload);
};

// service/main.ts
var port = Number(process.env.OPENCHAMBER_SERVICE_PORT);
var serviceToken = process.env.OPENCHAMBER_SERVICE_TOKEN ?? "";
if (!port || !serviceToken) {
  console.error("OPENCHAMBER_SERVICE_PORT and OPENCHAMBER_SERVICE_TOKEN are required");
  process.exit(1);
}
var PROVIDER = "vercel";
var BODY_LIMIT_BYTES = 64 * 1024;
var EXPECTED_AUTHORIZATION = Buffer.from(`Bearer ${serviceToken}`);
var isAuthorized = (header) => {
  if (typeof header !== "string")
    return false;
  const actual = Buffer.from(header);
  return actual.length === EXPECTED_AUTHORIZATION.length && timingSafeEqual(actual, EXPECTED_AUTHORIZATION);
};
var send = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
};
var readBody = (req) => new Promise((resolve, reject) => {
  const chunks = [];
  let bytes = 0;
  let settled = false;
  req.on("data", (chunk) => {
    if (settled)
      return;
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    bytes += buffer.length;
    if (bytes > BODY_LIMIT_BYTES) {
      settled = true;
      resolve(null);
      req.resume();
      return;
    }
    chunks.push(buffer);
  });
  req.on("end", () => {
    if (settled)
      return;
    settled = true;
    resolve(Buffer.concat(chunks).toString("utf8"));
  });
  req.on("error", (error) => {
    if (settled)
      return;
    settled = true;
    reject(error);
  });
});
var server = http.createServer((req, res) => {
  if (!isAuthorized(req.headers.authorization)) {
    send(res, 401, { error: "unauthorized" });
    return;
  }
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (url.pathname === "/health") {
    send(res, 200, { ok: true });
    return;
  }
  if (url.pathname !== QUOTA_PROVIDER_PATH || req.method !== "POST") {
    send(res, 404, { error: "not-found" });
    return;
  }
  readBody(req).then(async (body) => {
    if (body === null) {
      send(res, 413, { error: "request body too large" });
      return;
    }
    const request = readQuotaProviderRequest(body);
    if (!request) {
      send(res, 400, { error: "not a usage call this service understands" });
      return;
    }
    send(res, 200, { ok: true, data: await readUsage(request.input.credentials[PROVIDER]) });
  }).catch(() => send(res, 500, { error: "could not read the request" }));
});
server.listen(port, "127.0.0.1");
