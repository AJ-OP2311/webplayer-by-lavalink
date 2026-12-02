import { parseLrc } from '../src/lib/lyrics.js';

const API = 'https://lrclib.net/api';
const clean = (value, max = 240) => String(value || '').trim().slice(0, max);
const norm = value => clean(value).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
const tidyArtist = value => clean(value).replace(/\s*-\s*Topic$/i, '').trim();
const noise = /\b(?:official|music video|lyric video|lyrics|visualizer|visualiser|audio|4k|1080p|hd)\b/i;
const tidyTitle = value => clean(value)
  .replace(/\s*(\([^)]*\)|\[[^\]]*\])/g, part => noise.test(part) ? '' : part)
  .replace(/\s*\|.*$/, '').replace(/\s+/g, ' ').trim();

function queries(title, artist) {
  const result = [];
  const add = (t, a) => {
    t = tidyTitle(t); a = tidyArtist(a);
    if (t && !result.some(x => norm(x.title) === norm(t) && norm(x.artist) === norm(a))) result.push({ title: t, artist: a });
  };
  add(title, artist);
  const [first, ...rest] = tidyTitle(title).split(/\s+[-–—]\s+/);
  if (rest.length) add(rest.join(' - '), first);
  return result;
}

function toResult(data) {
  const metadata = { title: clean(data?.trackName), artist: clean(data?.artistName), provider: 'LRCLIB' };
  if (data?.instrumental) return { ...metadata, kind: 'instrumental' };
  const lines = parseLrc(clean(data?.syncedLyrics, 150000));
  if (lines.some(l => l.text)) return { ...metadata, kind: 'synced', lines };
  const text = clean(data?.plainLyrics, 150000);
  if (text) return { ...metadata, kind: 'plain', text };
  return null;
}

function sameArtist(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  return x === y || (` ${x} `).includes(` ${y} `) || (` ${y} `).includes(` ${x} `);
}

export function createLyricsService({ fetchImpl = fetch, now = Date.now } = {}) {
  const cache = new Map(), pending = new Map();
  const maxCache = 300;
  async function request(path, params) {
    const response = await fetchImpl(`${API}${path}?${new URLSearchParams(params)}`, {
      headers: { 'User-Agent': 'Swelly Studio/3.0 (web music player)', Accept: 'application/json' },
      signal: AbortSignal.timeout(8000)
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Lyrics provider unavailable (HTTP ${response.status})`);
    return response.json();
  }
  async function lookup(title, artist, duration) {
    const attempts = queries(title, artist);
    let fallback = null, error = null;
    const close = row => !duration || (Number.isFinite(Number(row?.duration)) && Math.abs(Number(row.duration) - duration) <= 5);
    for (const q of attempts) {
      if (!q.artist) continue;
      try {
        const row = await request('/get', { track_name: q.title, artist_name: q.artist, ...(duration ? { duration: String(duration) } : {}) });
        if (!row || !close(row)) continue;
        const result = toResult(row);
        if (result?.kind === 'synced') return result;
        if (result) fallback ??= result;
      } catch (e) { error = e; }
    }
    // Search is a fallback, not a blind nearest-duration match.
    const q = attempts.at(-1);
    if (q) {
      try {
        const list = await request('/search', { q: `${q.artist} ${q.title}`.trim() });
        if (Array.isArray(list)) {
          const candidates = list.filter(row => close(row) && attempts.some(a =>
            norm(tidyTitle(row.trackName)) === norm(a.title) && sameArtist(row.artistName, a.artist)))
            .sort((a, b) => duration ? Math.abs(a.duration - duration) - Math.abs(b.duration - duration) : 0);
          for (const row of candidates) {
            const result = toResult(row);
            if (result?.kind === 'synced') return result;
            if (result) fallback ??= result;
          }
        }
      } catch (e) { error = e; }
    }
    if (fallback) return fallback;
    if (error) throw error;
    return { kind: 'missing', provider: 'LRCLIB' };
  }
  return async function findLyrics(input = {}) {
    const title = clean(input.title), artist = clean(input.artist);
    const rawDuration = Number(input.duration);
    const duration = Number.isFinite(rawDuration) && rawDuration > 0 && rawDuration <= 3600 ? Math.round(rawDuration) : 0;
    if (!title || input.isStream) return { kind: 'missing', provider: 'LRCLIB' };
    const key = JSON.stringify([title, artist, duration]);
    const cached = cache.get(key);
    if (cached && cached.expires > now()) return cached.value;
    cache.delete(key);
    if (pending.has(key)) return pending.get(key);
    const task = lookup(title, artist, duration).then(value => {
      if (cache.size >= maxCache) cache.delete(cache.keys().next().value);
      cache.set(key, { value, expires: now() + (value.kind === 'missing' ? 5 * 60_000 : 60 * 60_000) });
      return value;
    }).finally(() => pending.delete(key));
    pending.set(key, task);
    return task;
  };
}
