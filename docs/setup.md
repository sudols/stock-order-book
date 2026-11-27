# Setup & Running Instructions

## Prerequisites

- Node.js (v18 or higher)
- pnpm (`npm install -g pnpm`)

## Installation

1.  Install dependencies for all packages:
    ```bash
    pnpm install
    ```

## Environment Configuration

Copy `.env.example` to `.env` in the root, server, and client packages:

```bash
cp .env.example .env
cp .env.example packages/server/.env
cp .env.example packages/client/.env
```

### Authentication & Cloudflare Turnstile
Sign-in and sign-up in [`AuthGate.tsx`](../packages/client/src/components/AuthGate.tsx) require both Firebase Authentication and a Cloudflare Turnstile verification check (`POST /api/verify-turnstile`):
- **`VITE_TURNSTILE_SITE_KEY`** (client) and **`TURNSTILE_SECRET_KEY`** (server): `.env.example` provides Cloudflare's always-passing test keys (`1x00000000000000000000AA` / `1x0000000000000000000000000000000AA`) for local development. Replace them with real Turnstile keys in production.

## Running Development Server

To run both the Frontend and Backend concurrently:

```bash
pnpm dev
```

- **Frontend**: http://localhost:5173
- **Backend (tRPC, REST & WebSocket)**: http://localhost:3001

## Project Scripts

- `pnpm build`: Build both client and server.
- `pnpm test`: Run backend tests (Matching Engine logic).
