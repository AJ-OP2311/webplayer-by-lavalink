import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// Swelly Studio cache-first, browser-native seeking transport.
// Exactly one source render/download per uncached track. A seek serves a byte
// range from the COMPLETED local media file; it NEVER replays the track on the
// Lavalink node. Initial playback waits for caching, by design.
// YouTube uses the existing youtube-source /youtube/stream endpoint.
// Others use the already-installed /swelly/stream POST bridge, startMs=0 only.
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const ENCODED = /^[A-Za-z0-9+/=_-]+$/;
const MAX_ENCODED = 26000;

export function youtubeIdFromTrack(t) {
  if (t?.source && String(t.source).toLowerCase() !== 'youtube') return null;
  if (VIDEO_ID.test(String(t?.identifier || ''))) return t.identifier;
  try {
    const uri = new URL(t?.uri || '');
    if (!['http:', 'https:'].includes(uri.protocol)) return null;
    const host = uri.hostname.toLowerCase();
    let id = null;
    if (['youtu.be', 'www.youtu.be'].includes(host)) id = uri.pathname.split('/')[1];
    else if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) {
      const parts = uri.pathname.split('/').filter(Boolean);
      if (parts[0] === 'watch') id = uri.searchParams.get('v');
      else if (['shorts', 'embed', 'live'].includes(parts[0])) id = parts[1];
    }
    return VIDEO_ID.test(id || '') ? id : null;
  } catch { return null; }
}

function bounded(n, defaultValue, low, high) {
  return Number.isInteger(n) ? Math.min(high, Math.max(low, n)) : defaultValue;
}

function reply(res, status, error) {
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error }));
}

// Implements a single standard HTTP byte-range. No fake time-to-byte mapping.
function singleRange(header, size) {
  if (!header) return { start: 0, end: size - 1, status: 200 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match || (!match[1] && !match[2])) return null;
  const a = match[1];
  const b = match[2];
  if (a === '') {
    const count = Number(b);
    if (!Number.isSafeInteger(count) || count <= 0) return null;
    return { start: Math.max(0, size - count), end: size - 1, status: 206 };
  }
  const start = Number(a);
  const end = b === '' ? size - 1 : Math.min(size - 1, Number(b));
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) return null;
  return { start, end, status: 206 };
}

function resolveMime(type, filename) {
  const mime = (type || '').split(';')[0].trim().toLowerCase();
  const types = {
    'audio/ogg': ['audio/ogg; codecs=opus', 'ogg'],
    'application/ogg': ['audio/ogg; codecs=opus', 'ogg'],
    'audio/webm': ['audio/webm', 'webm'],
    'video/webm': ['video/webm', 'webm'],
    'audio/mp4': ['audio/mp4', 'm4a'],
    'video/mp4': ['video/mp4', 'mp4'],
    'audio/mpeg': ['audio/mpeg', 'mp3'],
    'audio/mp3': ['audio/mpeg', 'mp3'],
    'audio/flac': ['audio/flac', 'flac'],
    'audio/x-flac': ['audio/flac', 'flac'],
    'audio/aac': ['audio/aac', 'aac']
  };
  if (types[mime]) return { type: types[mime][0], ext: types[mime][1] };
  // If the endpoint omits MIME, sniff local bytes rather than claiming WebM.
  const head = Buffer.alloc(24);
  const fd = fs.openSync(filename, 'r');
  try { fs.readSync(fd, head, 0, head.length, 0); }
  finally { fs.closeSync(fd); }
  if (head.toString('ascii', 0, 4) === 'OggS') return { type: 'audio/ogg; codecs=opus', ext: 'ogg' };
  if (head.toString('ascii', 0, 4) === 'fLaC') return { type: 'audio/flac', ext: 'flac' };
  if (head.toString('ascii', 0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) return { type: 'audio/mpeg', ext: 'mp3' };
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return { type: 'audio/webm', ext: 'webm' };
  if (head.toString('ascii', 4, 8) === 'ftyp') return { type: 'audio/mp4', ext: 'm4a' };
  throw new Error(`Unsupported upstream media format (${mime || 'unknown'}).`);
}

export function createStream(config, options = {}) {
  const base = String(config?.url || '').replace(/\/+$/, '');
  const endpoint = new URL(base);
  if (!['http:', 'https:'].includes(endpoint.protocol) || !endpoint.hostname) throw new Error('Invalid music server URL');
  const password = String(config?.password || '');
  const maxTracks = bounded(options.cacheTracks, 20, 2, 200);
  const maxCacheBytes = bounded(options.maxCacheMB, 512, 32, 4096) * 1024 * 1024;
  const maxTrackBytes = bounded(options.maxTrackMB, 100, 1, 2048) * 1024 * 1024;
  const timeoutMs = bounded(options.upstreamTimeoutMs, 360000, 20000, 3600000);
  const maxActive = bounded(options.maxActiveStreams, 4, 1, 16);
  const tokenTTL = 60 * 60 * 1000;
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'swelly-audio-'));
  const cleanupTemp = () => { try { fs.rmSync(cacheRoot, { recursive: true, force: true }); } catch {} };
  process.once('exit', cleanupTemp);
  const cache = new Map();
  const pending = new Map();
  const sessions = new Map();
  const controllers = new Set();
  let disposed = false;
  let cacheBytes = 0;

  function sweepSessions() {
    const now = Date.now();
    for (const [token, session] of sessions) if (session.expires <= now) sessions.delete(token);
    if (sessions.size > 800) {
      for (const token of sessions.keys()) { sessions.delete(token); if (sessions.size <= 600) break; }
    }
  }

  function evict(protectKey = '') {
    sweepSessions();
    while (cache.size > maxTracks || cacheBytes > maxCacheBytes) {
      // Older token URLs can expire with a clear 410 response. Never silently
      // re-render an old song during a seek; never evict the newly prepared song.
      const victim = [...cache.entries()].find(([key, item]) => key !== protectKey && item.readers === 0);
      if (!victim) throw new Error('Audio cache is full. Close other streams or restart the web player.');
      cache.delete(victim[0]);
      cacheBytes -= victim[1].size;
      fs.promises.unlink(victim[1].file).catch(() => {});
    }
  }

  async function download(key, youtubeId, encoded) {
    if (disposed) throw new Error('Audio transport stopped');
    if (pending.size >= maxActive) throw new Error('Too many songs are preparing. Try again shortly.');
    const controller = new AbortController();
    controllers.add(controller);
    const tmp = path.join(cacheRoot, `${key}.${randomBytes(5).toString('hex')}.part`);
    const finalFile = path.join(cacheRoot, `${key}.audio`);
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const youtube = !!youtubeId;
      const response = await fetch(youtube ? `${base}/youtube/stream/${youtubeId}` : `${base}/swelly/stream`, {
        method: youtube ? 'GET' : 'POST',
        headers: youtube ? { Authorization: password } : {
          Authorization: password, 'Content-Type': 'application/json', Accept: 'audio/ogg'
        },
        body: youtube ? undefined : JSON.stringify({ encoded, startMs: 0 }),
        redirect: 'manual', signal: controller.signal
      });
      if (!response.ok) {
        const message = (await response.text().catch(() => '')).slice(0, 220).replace(/\s+/g, ' ');
        throw new Error(`Music source returned HTTP ${response.status}${message ? ': ' + message : ''}`);
      }
      if (!response.body) throw new Error('Music source returned an empty response');
      if (response.status === 206) {
        const r = /^bytes 0-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') || '');
        if (!r || Number(r[1]) + 1 !== Number(r[2])) {
          throw new Error('Source returned only part of the file; cannot create a seekable cache');
        }
      }
      if (response.headers.get('content-length') && Number(response.headers.get('content-length')) > maxTrackBytes)
        throw new Error('This track exceeds the configured cache size limit');
      let size = 0;
      const limiter = new Transform({
        transform(chunk, _encoding, done) {
          size += chunk.length;
          if (size > maxTrackBytes) done(new Error('This track exceeds the configured cache size limit'));
          else done(null, chunk);
        }
      });
      await pipeline(Readable.fromWeb(response.body), limiter, fs.createWriteStream(tmp), { signal: controller.signal });
      if (size === 0) throw new Error('Music source returned zero audio bytes');
      const expectedSize = Number(response.headers.get('content-length'));
      if (expectedSize > 0 && size !== expectedSize) throw new Error('Incomplete source transfer; refusing to cache a truncated audio file');
      if (size > maxCacheBytes) throw new Error('This track exceeds total cache capacity');
      const { type, ext } = resolveMime(response.headers.get('content-type'), tmp);
      if (disposed) throw new Error('Audio transport stopped');
      // Atomic publish: incomplete downloads are never exposed as seekable files.
      await fs.promises.rename(tmp, finalFile);
      const item = { file: finalFile, type, ext, size, readers: 0 };
      cache.set(key, item);
      cacheBytes += size;
      try { evict(key); }
      catch (error) {
        cache.delete(key);
        cacheBytes -= size;
        await fs.promises.unlink(finalFile).catch(() => {});
        throw error;
      }
      return item;
    } catch (error) {
      throw new Error(controller.signal.aborted ? 'Audio download timed out or was cancelled' : error.message);
    } finally {
      clearTimeout(timeout);
      controllers.delete(controller);
      await fs.promises.unlink(tmp).catch(() => {});
    }
  }

  async function getCached(key, youtubeId, encoded) {
    if (disposed) throw new Error('Audio transport stopped');
    if (cache.has(key)) {
      const item = cache.get(key);
      // LRU touch
      cache.delete(key); cache.set(key, item);
      return item;
    }
    if (pending.has(key)) return pending.get(key);
    // Reserve the pending slot *synchronously* before starting async work.
    const promise = download(key, youtubeId, encoded);
    pending.set(key, promise);
    try { return await promise; }
    finally { pending.delete(key); }
  }

  function serveFile(item, req, res) {
    let rangeHeader = req.headers.range;
    const etag = `"${path.basename(item.file, '.audio')}-${item.size}"`;
    if (req.headers['if-range'] && req.headers['if-range'] !== etag) rangeHeader = null;
    const range = singleRange(rangeHeader, item.size);
    if (!range) {
      res.writeHead(416, { 'Content-Range': `bytes */${item.size}`, 'Accept-Ranges': 'bytes' });
      return res.end();
    }
    const headers = {
      'Content-Type': item.type,
      'Content-Length': String(range.end - range.start + 1),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'ETag': etag
    };
    if (range.status === 206) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${item.size}`;
    res.writeHead(range.status, headers);
    if (req.method === 'HEAD') return res.end();
    item.readers++;
    const file = fs.createReadStream(item.file, { start: range.start, end: range.end });
    const finish = () => { item.readers = Math.max(0, item.readers - 1); };
    file.once('close', finish);
    file.on('error', error => { if (!res.destroyed) res.destroy(error); });
    res.once('close', () => file.destroy());
    file.pipe(res);
  }

  return {
    async prepare(track) {
      if (disposed) throw new Error('Audio transport stopped');
      const youtubeId = youtubeIdFromTrack(track);
      const encoded = String(track?.encoded || '');
      if (!youtubeId && (!encoded || encoded.length > MAX_ENCODED || !ENCODED.test(encoded))) {
        throw new Error('Original encoded track missing. Search this song again.');
      }
      if (track?.isStream) throw new Error('Live streams cannot use the seekable track cache.');
      const key = createHash('sha256').update(youtubeId ? `youtube:${youtubeId}` : `track:${encoded}`).digest('hex');
      // Wait ONCE for the full file. The tradeoff is initial loading latency,
      // but every subsequent seek is local HTTP 206 and never hits the node.
      const item = await getCached(key, youtubeId, encoded);
      const token = randomBytes(24).toString('hex');
      sweepSessions();
      sessions.set(token, { key, expires: Date.now() + tokenTTL });
      evict();
      return {
        streamUrl: `/api/stream/${token}`,
        ext: item.ext, format: youtubeId ? 'Original source · cached' : 'Direct source · cached',
        seekMode: 'browser', seekable: true, size: item.size,
        cacheState: 'ready'
      };
    },

    async pipe(token, req, res, startMs = '0') {
      if (disposed) return reply(res, 503, 'Audio transport stopped');
      const session = sessions.get(token);
      if (!session || session.expires < Date.now()) return reply(res, 404, 'Stream expired; play the track again.');
      if (req.method !== 'GET' && req.method !== 'HEAD') return reply(res, 405, 'Only GET and HEAD are supported');
      if (String(startMs || '0') !== '0') return reply(res, 400, 'Use native browser seeking with HTTP Range, not startMs');
      const item = cache.get(session.key);
      if (!item) return reply(res, 410, 'Cached audio was removed; play the track again.');
      cache.delete(session.key); cache.set(session.key, item);
      session.expires = Date.now() + tokenTTL;
      serveFile(item, req, res);
    },

    dispose() {
      disposed = true;
      for (const controller of controllers) controller.abort();
      cache.clear(); pending.clear(); sessions.clear();
      process.off('exit', cleanupTemp);
      cleanupTemp();
    },
    _stats() { return { cachedTracks: cache.size, downloading: pending.size, cacheBytes, nodeRequestsOnSeek: 0 }; }
  };
}
