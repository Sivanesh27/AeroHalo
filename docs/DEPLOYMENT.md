# Deploying AeroHalo (GitHub → Render + Vercel + UptimeRobot)

```
                    ┌──────────── Vercel (static) ────────────┐
 phone / laptop ───►│ web/  3D simulation, dashboard, assistant│
   (anywhere)       └──────────────┬──────────────────────────┘
                                   │ wss + https
                    ┌──────────────▼───────── Render (Node) ──┐
 ESP32 (any Wi-Fi) ─► server/  relay hub · demo device · API   │◄── UptimeRobot pings /api/health
                    └─────────────────────────────────────────┘
```
Render alone is enough: it also serves the web app at its own URL. Vercel adds a fast global CDN for the front-end.

## 1. GitHub

```bash
cd AeroHalo
git init
git add .
git commit -m "AeroHalo POC: simulation, web app, relay server, ESP32 firmware"
git branch -M main
git remote add origin https://github.com/<you>/aerohalo.git
git push -u origin main
```
`llm/LLM.gguf` (3 GB) is excluded by `.gitignore`. Keep it locally (see `llm/README.md`).

## 2. Render (server + relay)

1. https://dashboard.render.com → **New → Blueprint** → pick the repo. Render reads `render.yaml` and creates **aerohalo-server** (free plan).
   *Manual alternative:* New → Web Service, Runtime Node, Build `cd server && npm install --omit=dev`, Start `node server/src/index.js`, Health check path `/api/health`.
2. Wait for the deploy, then open `https://aerohalo-server.onrender.com` (your name may differ). The full app should load.
3. Check `https://<render-url>/api/health` → `{"ok":true,…}`.
4. Put this URL in:
   - `firmware/aerohalo_esp32/config.h` → `DEFAULT_SERVER_URL` (or type it in the fan's setup portal), and
   - `web/app-config.js` → `serverUrl` (only needed for Vercel).

Environment variables (Render → Environment): `DEMO_DEVICE` (1/0), `DEMO_DEVICE_ID`, `DEMO_DEVICE_KEY`, `CORS_ORIGIN`, and optionally `LLM_API_URL`, `LLM_API_KEY`, `LLM_MODEL` (see `.env.example`).

## 3. Vercel (front-end)

1. https://vercel.com/new → import the repo.
2. **Root Directory: `web`**, Framework preset **Other**, no build command, output directory `.` (blank).
3. Before deploying, set `serverUrl` in `web/app-config.js` to your Render URL and push.
4. Deploy, then open `https://<project>.vercel.app`.

Web Bluetooth works on Vercel because it is https. Direct local Wi-Fi (`ws://`) is blocked by browsers on https pages; use Cloud or Bluetooth there, or the fan's own page at `http://aerohalo.local`.

## 4. UptimeRobot (keep the free server awake)

Render's free plan sleeps after 15 minutes without traffic, which would disconnect fans.
1. https://uptimerobot.com → **Add New Monitor** → type **HTTP(s)**.
2. URL: `https://<render-url>/api/health`, interval **5 minutes**.
3. Optional: add a keyword monitor for `"ok":true`.

One always-on free service uses about 744 of Render's 750 free hours per month.

## 5. Run everything locally

```bash
npm install          # installs server deps
npm start            # http://localhost:8080  (app + relay + demo device)
npm test             # safety scenarios + end-to-end relay test
npm run virtual-device -- --server http://localhost:8080 --id AH-TEST01 --key test1234
```
Then in the app: Connect → Cloud → server `http://localhost:8080`, ID `AH-TEST01`, key `test1234`.

## 6. Sharing

- Public demo, no hardware: share the Vercel or Render link. Visitors start in Simulation, or can choose Cloud → **Use the shared demo device** (`AH-DEMO` / `demo`).
- Your prototype: share the link plus the Device ID and pairing key with the people you want to control it. Anyone without the key cannot subscribe to it.
