import express from 'express';
import rateLimit from 'express-rate-limit';
import session from 'express-session';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
// Capture the exact raw request bytes alongside the parsed JSON. Webhook HMAC
// signatures are computed over the raw body, so re-serialising req.body would
// produce a different (failing) hash.
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as express.Request).rawBody = buf;
    },
  })
);

declare module 'express-serve-static-core' {
  interface Request {
    rawBody?: Buffer;
  }
}

declare module 'express-session' {
  interface SessionData {
    codeVerifier?: string;
    state?: string;
    accessToken?: string;
    refreshToken?: string;
    idToken?: string;
    tokenExpiry?: number;
    settings?: {
      clientId: string;
      environment: string;
      additionalScopes?: string;
      baseUrl?: string;
      webhookSecret?: string;
    };
  }
}

app.set('trust proxy', 1);
app.use(
  session({
    secret: crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: process.env.NODE_ENV === 'production',
      httpOnly: true,
      maxAge: 24 * 60 * 60 * 1000,
      sameSite: 'lax',
    },
  })
);

// Rate limit the routes that do auth or bookkeeping work. Static assets and the
// SPA fallback are deliberately left out so page loads aren't throttled.
app.use(
  ['/auth', '/settings', '/webhooks', '/api'],
  rateLimit({
    windowMs: 60 * 1000,
    limit: 200,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// ── Environment URL mapping ───────────────────────────────────────────
const ENVIRONMENTS: Record<string, { authUrl: string; apiBaseUrl: string }> = {
  sandbox: {
    authUrl: 'https://auth.sandbox.easyaml.com/realms/easy-aml',
    apiBaseUrl: 'https://api.sandbox.easyaml.com/api',
  },
  prod: {
    authUrl: 'https://auth.easyaml.com/realms/easy-aml',
    apiBaseUrl: 'https://api.prod.easyaml.com/api',
  },
};
// Optional extra environment, configured only via env vars so its URLs never live in the repo.
if (process.env.OTHER_AUTH_URL && process.env.OTHER_API_BASE_URL) {
  ENVIRONMENTS.other = {
    authUrl: process.env.OTHER_AUTH_URL.replace(/\/$/, ''),
    apiBaseUrl: process.env.OTHER_API_BASE_URL.replace(/\/$/, ''),
  };
}

function getEnvConfig(sess: express.Request['session']) {
  const env = sess.settings?.environment || 'sandbox';
  return ENVIRONMENTS[env] || ENVIRONMENTS.sandbox;
}

// ── PKCE helpers ──────────────────────────────────────────────────────
function base64UrlEncode(buffer: Buffer): string {
  return buffer.toString('base64url');
}

function generateCodeVerifier(): string {
  return base64UrlEncode(crypto.randomBytes(32));
}

function generateCodeChallenge(verifier: string): string {
  const hash = crypto.createHash('sha256').update(verifier).digest();
  return base64UrlEncode(hash);
}

function generateState(): string {
  return base64UrlEncode(crypto.randomBytes(16));
}

// ── In-memory stores for cross-origin PKCE flow ──────────────────────
interface PendingAuth {
  codeVerifier: string;
  settings: NonNullable<express.Request['session']['settings']>;
  createdAt: number;
}

interface CompletedAuth {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  tokenExpiry?: number;
  settings: NonNullable<express.Request['session']['settings']>;
  createdAt: number;
}

const pendingAuths = new Map<string, PendingAuth>();
const completedAuths = new Map<string, CompletedAuth>();

// Clean up expired entries every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of pendingAuths) {
    if (now - val.createdAt > 10 * 60 * 1000) pendingAuths.delete(key);
  }
  for (const [key, val] of completedAuths) {
    if (now - val.createdAt > 5 * 60 * 1000) completedAuths.delete(key);
  }
}, 5 * 60 * 1000);

// Webhook signing secret. Defaults to the WEBHOOK_SECRET env var, but can be
// overridden at runtime from the Settings UI. It is held server-side (not just
// in the session) because the webhook receiver is called by Convoy and has no
// browser session to read it from.
const ENV_WEBHOOK_SECRET = process.env.WEBHOOK_SECRET;
let configuredWebhookSecret: string | undefined = ENV_WEBHOOK_SECRET;

// ── Settings endpoints ────────────────────────────────────────────────
app.get('/settings', (req, res) => {
  const settings = req.session.settings || {
    clientId: '',
    environment: 'sandbox',
    additionalScopes: '',
    baseUrl: '',
  };
  // Surface the active secret (session value, falling back to the env var) so
  // the Settings UI can show whether one is configured.
  res.json({
    ...settings,
    webhookSecret: settings.webhookSecret ?? ENV_WEBHOOK_SECRET ?? '',
    environments: Object.keys(ENVIRONMENTS),
  });
});

app.post('/settings', (req, res) => {
  const { clientId, environment, additionalScopes, baseUrl, webhookSecret } = req.body;
  if (environment && !ENVIRONMENTS[environment]) {
    res.status(400).json({ error: `Unknown environment: ${environment}` });
    return;
  }
  const secret = String(webhookSecret || '');
  req.session.settings = {
    clientId: String(clientId || ''),
    environment: String(environment || 'sandbox'),
    additionalScopes: String(additionalScopes || ''),
    baseUrl: String(baseUrl || ''),
    webhookSecret: secret,
  };
  // A pasted secret wins; clearing it falls back to the env var (if any).
  configuredWebhookSecret = secret || ENV_WEBHOOK_SECRET;
  res.json({ ok: true });
});

// ── Auth endpoints ────────────────────────────────────────────────────
app.get('/auth/login', (req, res) => {
  const settings = req.session.settings;
  if (!settings?.clientId) {
    res.status(400).json({ error: 'No client ID configured. Open settings first.' });
    return;
  }

  const { authUrl } = getEnvConfig(req.session);

  const codeVerifier = generateCodeVerifier();
  const codeChallenge = generateCodeChallenge(codeVerifier);
  const state = generateState();

  // Store PKCE data in memory (not session) so the callback from ngrok can retrieve it
  pendingAuths.set(state, {
    codeVerifier,
    settings: { ...settings },
    createdAt: Date.now(),
  });

  // NOTE: easyAML currently only supports default scopes — all configured scopes
  // are granted regardless of what is requested here. Additional scopes are passed
  // through for forward-compatibility when optional scopes are supported.
  const scopes = ['openid', 'profile', 'email'];
  if (settings.additionalScopes) {
    scopes.push(...settings.additionalScopes.split(/\s+/).filter(Boolean));
  }

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: settings.clientId,
    redirect_uri: `${getBaseUrl(req)}/auth/callback`,
    scope: scopes.join(' '),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  res.redirect(`${authUrl}/protocol/openid-connect/auth?${params}`);
});

app.get('/auth/callback', async (req, res) => {
  const { code, state } = req.query;

  if (!code || typeof code !== 'string' || !state || typeof state !== 'string') {
    res.status(400).send('Missing authorization code or state');
    return;
  }

  const pending = pendingAuths.get(state);
  if (!pending) {
    res.status(400).send('Invalid or expired state parameter. Please try logging in again.');
    return;
  }
  pendingAuths.delete(state);

  const { codeVerifier, settings } = pending;
  const env = settings.environment || 'sandbox';
  const { authUrl } = ENVIRONMENTS[env] || ENVIRONMENTS.sandbox;

  try {
    const tokenResponse = await fetch(`${authUrl}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: `${getBaseUrl(req)}/auth/callback`,
        client_id: settings.clientId,
        code_verifier: codeVerifier,
      }),
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      console.error('Token exchange failed:', errorText);
      res.status(500).send('Token exchange failed');
      return;
    }

    const tokens = (await tokenResponse.json()) as {
      access_token: string;
      refresh_token?: string;
      id_token?: string;
      expires_in?: number;
    };

    // Store tokens in a claimable map so the frontend can pick them up via its own session
    const claimCode = base64UrlEncode(crypto.randomBytes(32));
    completedAuths.set(claimCode, {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      idToken: tokens.id_token,
      tokenExpiry: tokens.expires_in ? Date.now() + tokens.expires_in * 1000 : undefined,
      settings,
      createdAt: Date.now(),
    });

    res.send(`<!DOCTYPE html><html><head><title>Login Complete</title></head><body>
<script>
  if (window.opener) {
    window.opener.postMessage({ type: 'auth-complete', claimCode: '${claimCode}' }, '*');
    window.close();
  } else {
    window.location.href = '/auth/claim?code=${claimCode}&redirect=true';
  }
</script>
<p>Login complete. You may close this window.</p>
</body></html>`);
  } catch (err) {
    console.error('Token exchange error:', err);
    res.status(500).send('Token exchange error');
  }
});

app.get('/auth/claim', (req, res) => {
  const { code, redirect } = req.query;
  if (!code || typeof code !== 'string') {
    res.status(400).json({ error: 'Missing claim code' });
    return;
  }

  const completed = completedAuths.get(code);
  if (!completed) {
    res.status(400).json({ error: 'Invalid or expired claim code' });
    return;
  }
  completedAuths.delete(code);

  req.session.accessToken = completed.accessToken;
  req.session.refreshToken = completed.refreshToken;
  req.session.idToken = completed.idToken;
  req.session.tokenExpiry = completed.tokenExpiry;
  req.session.settings = completed.settings;

  if (redirect === 'true') {
    res.redirect('/');
  } else {
    res.json({ ok: true });
  }
});

app.get('/auth/status', (req, res) => {
  const { accessToken, refreshToken, idToken, tokenExpiry } = req.session;
  if (!accessToken) {
    res.json({ authenticated: false });
    return;
  }

  // Decode the access token to get user info (without verifying — demo only)
  let tokenPayload: Record<string, unknown> = {};
  try {
    const payloadB64 = accessToken.split('.')[1];
    tokenPayload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString());
  } catch {
    // ignore decode errors
  }

  res.json({
    authenticated: true,
    accessToken,
    refreshToken,
    idToken,
    tokenExpiry,
    user: {
      name: tokenPayload.name || tokenPayload.preferred_username || 'Unknown',
      email: tokenPayload.email,
      preferred_username: tokenPayload.preferred_username,
    },
  });
});

app.post('/auth/refresh', async (req, res) => {
  const settings = req.session.settings;
  if (!settings?.clientId || !req.session.refreshToken) {
    res.status(401).json({ error: 'No refresh token available' });
    return;
  }

  const { authUrl } = getEnvConfig(req.session);

  try {
    const tokenResponse = await fetch(`${authUrl}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: req.session.refreshToken,
        client_id: settings.clientId,
      }),
    });

    if (!tokenResponse.ok) {
      req.session.accessToken = undefined;
      req.session.refreshToken = undefined;
      res.status(401).json({ error: 'Refresh failed' });
      return;
    }

    const tokens = (await tokenResponse.json()) as {
      access_token: string;
      refresh_token?: string;
      id_token?: string;
      expires_in?: number;
    };

    req.session.accessToken = tokens.access_token;
    req.session.refreshToken = tokens.refresh_token || req.session.refreshToken;
    req.session.idToken = tokens.id_token;
    req.session.tokenExpiry = tokens.expires_in
      ? Date.now() + tokens.expires_in * 1000
      : undefined;

    res.json({ ok: true });
  } catch (err) {
    console.error('Token refresh error:', err);
    res.status(500).json({ error: 'Token refresh error' });
  }
});

app.post('/auth/logout', (req, res) => {
  const { authUrl } = getEnvConfig(req.session);
  const idToken = req.session.idToken;

  req.session.destroy(() => {
    if (idToken) {
      const params = new URLSearchParams({
        id_token_hint: idToken,
        post_logout_redirect_uri: `${getBaseUrl(req)}/`,
      });
      res.json({ logoutUrl: `${authUrl}/protocol/openid-connect/logout?${params}` });
    } else {
      res.json({ logoutUrl: '/' });
    }
  });
});

// ── Webhook signature verification ────────────────────────────────────
// easyAML signs each delivery with header:
//   X-EasyAML-Signature: t=<unix_seconds>,v1=<hmac_sha256_hex>,v2=<hmac_sha512_hex>
// The signed payload is "<timestamp>,<rawBody>" (comma-separated). v1 is
// HMAC-SHA256 and v2 is HMAC-SHA512, both hex-encoded, computed over the exact
// raw body bytes. Provide the endpoint's signing secret from the easyAML portal
// via the WEBHOOK_SECRET env var or the Settings UI (see configuredWebhookSecret).

type SignatureStatus = 'unsigned' | 'valid' | 'invalid' | 'no-secret' | 'error';
interface SignatureResult {
  status: SignatureStatus;
  detail?: string;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function verifyWebhookSignature(
  rawBody: Buffer | undefined,
  header: string | string[] | undefined,
  secret: string | undefined
): SignatureResult {
  const sig = Array.isArray(header) ? header[0] : header;
  if (!sig) return { status: 'unsigned' };
  if (!secret) {
    return { status: 'no-secret', detail: 'Set WEBHOOK_SECRET to validate signatures' };
  }
  if (!rawBody) return { status: 'error', detail: 'Raw request body unavailable' };

  const parts = sig.split(',').map((p) => p.trim());
  const field = (key: string): string | undefined => {
    const match = parts.find((p) => p.startsWith(`${key}=`));
    return match ? match.slice(key.length + 1) : undefined;
  };

  const t = field('t');
  const v1 = field('v1');
  const v2 = field('v2');
  if (!t || (!v1 && !v2)) {
    return { status: 'error', detail: 'Malformed signature header' };
  }

  // Build the signed payload byte-exact: "<t>," followed by the raw body bytes.
  const signedPayload = Buffer.concat([Buffer.from(`${t},`, 'utf8'), rawBody]);

  if (v1) {
    const expected = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');
    if (timingSafeHexEqual(v1, expected)) {
      return { status: 'valid', detail: 'v1 (HMAC-SHA256) verified' };
    }
  }
  if (v2) {
    const expected = crypto.createHmac('sha512', secret).update(signedPayload).digest('hex');
    if (timingSafeHexEqual(v2, expected)) {
      return { status: 'valid', detail: 'v2 (HMAC-SHA512) verified' };
    }
  }
  return { status: 'invalid', detail: 'Signature did not match the secret' };
}

// ── Webhook receiver ──────────────────────────────────────────────────
interface WebhookDelivery {
  id: string;
  receivedAt: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  signature: SignatureResult;
}

const webhookDeliveries: WebhookDelivery[] = [];
const MAX_DELIVERIES = 50;
const sseClients = new Set<express.Response>();

app.post('/webhooks/receive', (req, res) => {
  const signature = verifyWebhookSignature(
    req.rawBody,
    req.headers['x-easyaml-signature'],
    configuredWebhookSecret
  );

  const delivery: WebhookDelivery = {
    id: crypto.randomUUID(),
    receivedAt: new Date().toISOString(),
    headers: req.headers as Record<string, string | string[] | undefined>,
    body: req.body,
    signature,
  };

  webhookDeliveries.unshift(delivery);
  if (webhookDeliveries.length > MAX_DELIVERIES) {
    webhookDeliveries.length = MAX_DELIVERIES;
  }

  // Broadcast to all SSE clients
  for (const client of sseClients) {
    client.write(`data: ${JSON.stringify(delivery)}\n\n`);
  }

  console.log(`[webhook] Received delivery ${delivery.id} (signature: ${signature.status})`);
  res.status(200).json({ received: true, signature: signature.status });
});

app.get('/webhooks/deliveries', (_req, res) => {
  res.json(webhookDeliveries);
});

app.get('/webhooks/stream', (_req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.write('\n');

  sseClients.add(res);
  _req.on('close', () => {
    sseClients.delete(res);
  });
});

app.get('/webhooks/url', (req, res) => {
  res.json({ url: `${getBaseUrl(req)}/webhooks/receive` });
});

// ── EasyAML API proxy ────────────────────────────────────────────────
app.all('/api/easyaml/{*path}', async (req, res) => {
  const accessToken = req.session.accessToken;
  console.log(`[proxy] ${req.method} /api/easyaml/${req.params.path} | token: ${accessToken ? 'yes (' + accessToken.substring(0, 20) + '...)' : 'NO'}`);
  if (!accessToken) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }

  const { apiBaseUrl } = getEnvConfig(req.session);
  const targetPath = Array.isArray(req.params.path) ? req.params.path.join('/') : req.params.path;
  const targetUrl = `${apiBaseUrl}/${targetPath}`;

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
    };
    if (req.headers['content-type']) {
      headers['Content-Type'] = req.headers['content-type'] as string;
    }

    console.log(`[proxy] --> ${req.method} ${targetUrl}`);
    console.log(`[proxy] --> Headers: ${JSON.stringify(headers)}`);
    if (req.body && req.method !== 'GET') {
      console.log(`[proxy] --> Body: ${JSON.stringify(req.body)}`);
    }

    const fetchOptions: RequestInit = {
      method: req.method,
      headers,
    };

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      fetchOptions.body = JSON.stringify(req.body);
    }

    const apiResponse = await fetch(targetUrl, fetchOptions);
    const contentType = apiResponse.headers.get('content-type') || '';
    const body = contentType.includes('application/json')
      ? await apiResponse.json()
      : await apiResponse.text();

    console.log(`[proxy] <-- ${apiResponse.status} ${apiResponse.statusText}`);
    console.log(`[proxy] <-- Headers: ${JSON.stringify(Object.fromEntries(apiResponse.headers.entries()))}`);
    console.log(`[proxy] <-- Body: ${typeof body === 'string' ? body.substring(0, 500) : JSON.stringify(body).substring(0, 500)}`);

    res.status(apiResponse.status);
    if (contentType.includes('application/json')) {
      res.json(body);
    } else {
      res.send(body);
    }
  } catch (err) {
    console.error('API proxy error:', err);
    res.status(502).json({ error: 'Failed to proxy request to EasyAML API' });
  }
});

// ── Serve frontend in production ──────────────────────────────────────
if (process.env.NODE_ENV === 'production') {
  const distPath = path.join(__dirname, '..', 'dist');
  app.use(express.static(distPath));
  app.get('{*path}', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

// ── Helpers ───────────────────────────────────────────────────────────
function getBaseUrl(req: express.Request): string {
  if (process.env.BASE_URL) {
    return process.env.BASE_URL.replace(/\/$/, '');
  }
  if (req.session.settings?.baseUrl) {
    return req.session.settings.baseUrl.replace(/\/$/, '');
  }
  const proto = req.protocol;
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return `${proto}://${host}`;
}

// ── Start ─────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT || '3001', 10);
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
