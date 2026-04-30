# easyAML PKCE Demo (Node Backend)

A demo application showing OAuth 2.0 Authorization Code + PKCE authentication with the easyAML API, using a Node.js/Express backend for token exchange.

## Why a Node backend?

Browser-only (SPA) PKCE flows require the OAuth server to include the app's origin in its CORS headers (via **Web Origins** in Keycloak). If you can't control that setting, the token exchange POST will be blocked by the browser. A Node backend avoids this entirely — the server makes the token exchange request, so no CORS headers are needed.

## Prerequisites

- Node.js 18+
- An easyAML account with App/OAuth permissions
- An OAuth client configured in easyAML (see Setup below)
- [ngrok](https://ngrok.com/) or similar tunnel if you need an HTTPS redirect URI

## Setup

1. Sign in to easyAML as a user with App permissions
2. Navigate to **Integrations → My Integrations**
3. Create an App, then select it in the table
4. Click **Add OAuth Client** in the OAuth Clients section
5. Set **Scope** to "User-scoped"
6. Set **Redirect URI** to your server's callback URL:
   - Local without tunnel: `http://localhost:3001/auth/callback`
   - With ngrok: `https://your-subdomain.ngrok-free.dev/auth/callback`
7. Note the **Client ID** — you'll enter it in the app's Settings UI

## Quick Start

```bash
npm install
```

### Development (local, no tunnel)

```bash
npm run dev
```

Opens Vite on http://localhost:5173 with the Express server on port 3001. Vite proxies `/auth`, `/api`, and `/settings` to the server.

### Development (with ngrok)

```bash
# Terminal 1: Start ngrok pointing to port 3001
ngrok http 3001

# Terminal 2: Build and run with your ngrok URL
npm run build
BASE_URL=https://your-subdomain.ngrok-free.dev NODE_ENV=production node --import tsx server/index.ts
```

Then open your ngrok URL in the browser.

### Production

```bash
npm run build
NODE_ENV=production BASE_URL=https://your-domain.com node --import tsx server/index.ts
```

## Usage

1. Open the app and click **⚙️ Settings**
2. Select your environment (sandbox, dev, etc.) and enter your **Client ID**
3. Click **Login with easyAML** — you'll be redirected to authenticate
4. Once logged in, you can:
   - View your decoded token info and scopes in the sidebar
   - Make API calls to the easyAML API (defaults to listing individuals)
   - Create a test individual with email verification

## Architecture

```
Browser ──► Express (port 3001) ──► Keycloak (token exchange)
                │                 ──► easyAML API (proxied requests)
                │
                ├── /auth/login      → Generates PKCE, redirects to Keycloak
                ├── /auth/callback   → Exchanges code for tokens (server-side)
                ├── /auth/status     → Returns auth state to frontend
                ├── /auth/refresh    → Refreshes tokens server-side
                ├── /auth/logout     → Destroys session, returns Keycloak logout URL
                ├── /api/easyaml/*   → Proxies to easyAML API with Bearer token
                └── /settings        → GET/POST client configuration
```

Tokens are stored in the server session, never exposed to the browser (except via `/auth/status` for display purposes in the demo).

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `BASE_URL` | Public URL for redirect URIs (e.g. ngrok URL) | Auto-detected from request |
| `NODE_ENV` | Set to `production` to serve built frontend | — |
| `PORT` | Server port | `3001` |
