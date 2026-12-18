# AR LASER WARS — All-on-Vercel + Supabase Deployment Guide

**AR LASER WARS** is configured to run **both the Frontend (React + Vite) and the Socket.IO Backend (Vercel Functions with Fluid Compute)** inside **one single Vercel project**, paired with **Supabase PostgreSQL** for persistent match history and player stats.

> **Important Vercel Platform Note (Read Before Scaling):**
> - Vercel Functions on **Fluid Compute** (`"fluid": true` in `vercel.json`) support bidirectional Socket.IO WebSockets (`api/socket-io.ts` with `transports: ['websocket']`) without Render's 50s cold-start sleep.
> - **Hobby Plan Limit:** Connections have a `300s` (5-minute) max duration (`800s` on Pro), and Fluid Compute does not guarantee sticky instance affinity across reconnects or multiple concurrent instances. For small private games (<5 min) on one warm instance it works out of the box; for heavy multi-room production scale across multiple instances, add a Redis adapter (`@socket.io/redis-adapter` + Upstash Redis from Vercel Marketplace) or host the Socket.IO process on a single stateful Node host (e.g., Railway / Fly.io).

---

## Step 1: Push Your Code to GitHub

1. Open Terminal in the project directory:
   ```bash
   cd /Users/paarth/.gemini/antigravity/scratch/ar-laser-wars
   ```
2. Stage and commit all project files (`.gitignore` already excludes `.env` and `node_modules/`):
   ```bash
   git add .
   git commit -m "AR Laser Wars: full-stack Vercel + Supabase setup"
   ```
3. Create a GitHub repo and push it using the GitHub CLI (`gh` is already signed in on your Mac):
   ```bash
   gh repo create ar-laser-wars --private --source=. --push
   ```
   *(Use `--public` instead of `--private` if you want a public repo.)*

---

## Step 2: Set Up Supabase Database

1. Go to [supabase.com](https://supabase.com/) → **New Project**.
2. Open **SQL Editor** → paste and run the entire contents of [`server/supabase/schema.sql`](server/supabase/schema.sql).
   - This creates: `players`, `game_rooms`, `match_history`, `match_results`, and `player_statistics`.
3. Go to **Project Settings → API** and copy:
   - **Project URL** (`https://xxxx.supabase.co`)
   - **`service_role` secret key** (keep this secret — backend only!)

---

## Step 3: Deploy Everything Together on Vercel

1. Go to [vercel.com/new](https://vercel.com/new) and sign in with GitHub.
2. Click **Import** next to your `ar-laser-wars` repository.
3. Verify Build & Output Settings (already configured via `vercel.json`):
   - **Root Directory:** `.` *(keep repo root)*
   - **Framework Preset:** `Other` or `Vite` (do not override `vercel.json` commands)
4. Before clicking Deploy, expand **Environment Variables** and add:
   - `SUPABASE_URL` = *(your Supabase Project URL)*
   - `SUPABASE_SERVICE_ROLE_KEY` = *(your Supabase `service_role` key)*
   - *(Note: `NODE_ENV=production` is optional on Vercel since `VERCEL_ENV` is detected automatically and `vercel.json` sets `npm install --include=dev`. Leave `VITE_API_URL` and `VITE_SOCKET_URL` **unset/blank** — the frontend automatically connects same-origin to `/api/socket-io/socket.io` and `/api/health`!)*
5. Click **Deploy**.
6. Once Vercel finishes and gives you your live URL (e.g., `https://ar-laser-wars.vercel.app`), go to **Vercel Project → Settings → Environment Variables**, add:
   - `CLIENT_URL` = `https://ar-laser-wars.vercel.app` *(your exact Vercel URL, no trailing slash)*
   Then trigger one **Redeploy** from **Deployments** so `CLIENT_URL` takes effect.

---

## Step 4: Verify Production Deployment

1. Open `https://<your-vercel-url>/api/health` in your browser.
   - Confirm it returns `{"ok":true,"status":"healthy","supabaseConfigured":true,...}`.
2. Open `https://<your-vercel-url>` on **iPhone Safari** and **Android Chrome**:
   - Tap **Device & AR Check** → verify **HTTPS**, **WebGL2**, **MediaPipe (`Available`)**, **Multiplayer Server (`/health`: `Online`)**, and **Test Camera Permission**.
   - On Phone 1: tap **Create Room** → pick `3 MIN` match & Team Battle → share the 6-character code.
   - On Phone 2: open the same link → tap **Join Room** → enter the code → confirm real-time lobby sync and **Start Match**!
