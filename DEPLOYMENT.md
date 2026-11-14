# Hosting Swelly Studio

## 1. Local development on Windows

Use Node.js 22 or later. In CMD:

```bat
copy config.example.json config.json
notepad config.json
npm install
npm run dev
```

Vite UI: `http://localhost:5173`; Node API: `http://127.0.0.1:3000`. `vite.config.js` proxies `/api` from Vite to the local Node server.

## 2. Single-host production (simplest)

```bat
npm install
npm run build
npm start
```

The Node server serves both static `dist/` and `/api/*` on port 3000. Use HTTPS reverse proxy for public access. `config.json` belongs on the server, outside public `dist/` and version control.

## 3. Vercel frontend + independent audio/API service

Vercel is appropriate for the **Vite static frontend**, not for a long-running Lavalink server. A Vercel Function has duration and response limits and may be unsuitable for continuous audio serving, long file downloads and disk caching.

1. Deploy this project as a Vite site with framework preset **Vite**; build command `npm run build`, output `dist`.
2. In Vercel > project environment variables, set `VITE_API_BASE` to your public HTTPS Node API base, e.g. `https://api.yourdomain.com`. **Never put Lavalink password or private host credentials in any `VITE_` variable.**
3. On a separately hosted Node service run `npm install && npm run build && npm start` (or only the Node server with the compiled `dist` if desired). Change `bindHost` to `0.0.0.0` if the host requires external binding; put a reverse proxy with HTTPS in front.
4. Add the exact Vercel origin, such as `https://swelly-studio.vercel.app`, in backend `config.json` `allowedOrigins` and restart the API.
5. Verify `GET https://api.yourdomain.com/api/health` and browser devtools network CORS, then test search and seeking on every source.
6. For a custom domain, replace example origins and `VITE_API_BASE` accordingly, then redeploy frontend.

The public API should be rate limited, protected, monitored and authorized before a public launch. The simple local IP-based limiter is **not** a production-grade quota solution and breaks when running many replicas.

## 4. Build modes and source visibility

`npm run dev`: development server exposes source modules and JSX transformed by Vite (plus useful dev diagnostics).

`npm run build`: creates bundled/minified static assets in `dist/`, no source maps configured.

`npm start`: Node serves `dist/` and the private API/backend logic.

Client-side JavaScript is always downloadable by browsers, even in production. The server-side source and credentials are not delivered as static files. Never use frontend-only obfuscation as a security boundary.

## 5. Launch readiness checklist

- [ ] Source licenses, content rights and music-provider terms reviewed.
- [ ] HTTPS proxy with secure headers and allowed origins.
- [ ] Rotate current music node password before going public.
- [ ] User accounts, consent, moderation controls and synced storage (if offered).
- [ ] Abuse throttling, per-user quotas, distributed cache/CDN and observability.
- [ ] Direct-source native passthrough implemented per plugin with correct auth/range and expiring-token handling.
- [ ] Cross-browser testing: Chrome, Firefox, Safari, iOS and Android.
- [ ] Monitoring source errors, startup p95, seek p95 and playback failures.
