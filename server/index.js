import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLavalink } from './lavalink.js';
import { createStream } from './stream.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fileConfig = path.join(ROOT, 'config.json');
if (!fs.existsSync(fileConfig)) {
  console.error('Missing config.json. Copy config.example.json to config.json and update the music node URL/password.');
  process.exit(1);
}
const config = JSON.parse(fs.readFileSync(fileConfig, 'utf8'));
const engine = createLavalink(config.lavalink);
const transport = createStream(config.lavalink, config.audio || {});
const publicRoot = path.join(ROOT, 'dist');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json' };
const origins = new Set(config.allowedOrigins || []);
const counters = new Map();
const discovery = { time: 0, payload: null };
const MOODS = Object.freeze({ afterhours: 'night drive chill music', desi: 'bollywood romantic hits', energy: 'phonk workout music', focus: 'lofi focus instrumentals', global: 'indie pop favorites', pulse: 'electronic dance music' });
const safe = (value, length = 160) => String(value || '').trim().slice(0, length);
function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
}
function readJSON(req) {
  return new Promise((resolve, reject) => {
    let body = '', failed = false;
    req.on('data', chunk => {
      if (failed) return;
      body += chunk;
      if (body.length > 40000) { failed = true; reject(new Error('Request too large')); req.resume(); }
    });
    req.on('end', () => { if (failed) return; try { resolve(JSON.parse(body || '{}')); } catch { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}
function limits(req, res) {
  const address = req.socket.remoteAddress || 'local';
  const now = Date.now(), old = counters.get(address);
  const item = old && now - old.started < 60000 ? old : { started: now, count: 0 };
  counters.set(address, item); item.count++;
  if (counters.size > 2000) for (const [key, v] of counters) if (now - v.started > 60000) counters.delete(key);
  if (item.count > 180) { json(res, { error: 'Too many requests. Try again shortly.' }, 429); return false; }
  return true;
}
async function handler(req, res) {
  try {
    const origin = req.headers.origin;
    const sameOrigin = (() => { try { return !!origin && new URL(origin).host === req.headers.host; } catch { return false; } })();
    if (origin && (origins.has(origin) || sameOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges');
    } else if (origin && !sameOrigin && !origins.has(origin)) {
      return json(res, { error: 'Origin not allowed.' }, 403);
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    if (pathname.startsWith('/api/')) {
      if (!limits(req, res)) return;
      if (pathname === '/api/health' && req.method === 'GET') {
        const check = await engine.health();
        return json(res, { connected: !!check.connected });
      }
      if (pathname === '/api/search' && req.method === 'GET') {
        const q = safe(url.searchParams.get('q'), 1200), source = safe(url.searchParams.get('source'), 25) || 'youtube';
        if (!q) return json(res, { tracks: [], kind: 'empty' });
        return json(res, await engine.search(q, source));
      }
      if (pathname === '/api/playlist-search' && req.method === 'GET') {
        const q = safe(url.searchParams.get('q'), 200);
        if (!q) return json(res, { playlists: [] });
        try { return json(res, { playlists: await engine.searchPlaylists(q) }); }
        catch (e) { return json(res, { playlists: [], error: e.message }); }
      }
      if (pathname === '/api/playlist' && req.method === 'GET') {
        return json(res, await engine.loadPlaylist(safe(url.searchParams.get('id'), 64)));
      }
      if (pathname === '/api/discover' && req.method === 'GET') {
        if (discovery.payload && Date.now() - discovery.time < 90000) return json(res, discovery.payload);
        const queries = ['bollywood romantic songs', 'phonk slowed', 'indie pop hits', 'lofi focus beats'];
        const keys = ['desi', 'energy', 'global', 'focus'];
        const results = await Promise.allSettled(queries.map(q => engine.search(q)));
        const payload = Object.fromEntries(keys.map((key, i) => [key, results[i].status === 'fulfilled' ? results[i].value.tracks.slice(0, 12) : []]));
        discovery.payload = payload; discovery.time = Date.now();
        return json(res, payload);
      }
      if (pathname === '/api/mood' && req.method === 'GET') {
        const name = safe(url.searchParams.get('name'), 30);
        if (!Object.hasOwn(MOODS, name)) return json(res, { error: 'Unknown genre' }, 400);
        return json(res, await engine.search(MOODS[name]));
      }
      if (pathname === '/api/related' && req.method === 'POST') {
        const data = await readJSON(req);
        if (!data?.track || typeof data.track !== 'object') return json(res, { error: 'Missing track' }, 400);
        return json(res, await engine.related(data.track, Array.isArray(data.recent) ? data.recent.slice(0, 10) : []));
      }
      if (pathname === '/api/prepare' && req.method === 'POST') {
        const track = await readJSON(req);
        // Do not force direct sources onto YouTube. Their encoded track is kept.
        // Spotify/Apple mirror resolution is owned by the installed source plugin.
        const original = (track.encoded || ['youtube', 'youtubemusic'].includes(String(track.source || '').toLowerCase()))
          ? track : await engine.resolveTrack(track.uri);
        return json(res, await transport.prepare(original));
      }
      if (/^\/api\/stream\/[a-f0-9]{48}$/.test(pathname)) return transport.pipe(pathname.slice('/api/stream/'.length), req, res);
      return json(res, { error: 'Not found' }, 404);
    }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); return res.end(); }
    if (!fs.existsSync(publicRoot)) return json(res, { error: 'Frontend not built. Run npm run dev for development or npm run build then npm start.' }, 404);
    const target = decodeURIComponent(pathname);
    const file = path.resolve(publicRoot, '.' + target);
    if (file !== publicRoot && !file.startsWith(publicRoot + path.sep)) { res.writeHead(403); return res.end(); }
    let filename = file;
    if (!fs.existsSync(filename) || !fs.statSync(filename).isFile()) filename = path.join(publicRoot, 'index.html');
    res.writeHead(200, { 'Content-Type': types[path.extname(filename).toLowerCase()] || 'application/octet-stream', 'Cache-Control': /\/assets\//.test(pathname) ? 'public, max-age=31536000, immutable' : 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filename).pipe(res);
  } catch (error) {
    if (!res.headersSent) json(res, { error: error.message || 'Unexpected server error' }, /Invalid JSON|Request too large|Missing track/.test(error.message) ? 400 : 502);
    else res.destroy(error);
  }
}
const host = config.bindHost || '127.0.0.1', port = Number(config.port) || 3000;
const server = http.createServer(handler);
server.listen(port, host, () => console.log(`Swelly Studio API ready → http://${host}:${port}`));
function shutdown() { transport.dispose(); server.close(); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
