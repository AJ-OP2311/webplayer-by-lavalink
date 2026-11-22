import { createHash } from 'node:crypto';
import { searchYoutubePlaylists } from './ytplaylists.js';
// Public-facing choices are independent of the playback backend.
export const SOURCES = Object.freeze({
  youtube: { name: 'YouTube', prefix: 'ytmsearch:', mode: 'direct' },
  spotify: { name: 'Spotify', prefix: 'spsearch:', mode: 'mirror' },
  apple: { name: 'Apple Music', prefix: 'amsearch:', mode: 'mirror' },
  deezer: { name: 'Deezer', prefix: 'dzsearch:', mode: 'direct' },
  jiosaavn: { name: 'JioSaavn', prefix: 'jssearch:', mode: 'direct' },
  gaana: { name: 'Gaana', prefix: 'gnsearch:', mode: 'direct' },
  soundcloud: { name: 'SoundCloud', prefix: 'scsearch:', mode: 'direct / mirror' },
  audiomack: { name: 'Audiomack', prefix: 'amksearch:', mode: 'direct' }
});

const HOSTS = [
  [/^(?:www\.|m\.|music\.)?youtube\.com$|^youtu\.be$/, 'youtube'],
  [/^(?:open\.)?spotify\.com$|^spotify\.link$/, 'spotify'],
  [/^(?:music\.)?apple\.com$|^itunes\.apple\.com$/, 'apple'],
  [/^(?:www\.)?deezer\.com$|^deezer\.page\.link$/, 'deezer'],
  [/^(?:www\.)?jiosaavn\.com$|^saavn\.com$/, 'jiosaavn'],
  [/^(?:www\.)?gaana\.com$/, 'gaana'],
  [/^(?:www\.|m\.|on\.)?soundcloud\.com$/, 'soundcloud'],
  [/^(?:www\.)?audiomack\.com$/, 'audiomack']
];

// Only individual public song links are accepted. User-created playlists inside
// Swelly Studio remain available, but remote album/playlist links are intentionally off.
export function identifyLink(query) {
  const raw = String(query || '').trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return { error: 'Only public music track links are supported.' };
    const matched = HOSTS.find(([re]) => re.test(url.hostname.toLowerCase()));
    if (!matched) return { error: 'This link is not from a supported music service.' };
    const source = matched[1];
    const pathname = url.pathname.toLowerCase();
    const parts = pathname.split('/').filter(Boolean);
    const blocked = ['playlist', 'playlists', 'album', 'albums', 'artist', 'artists', 'set', 'sets', 'user', 'users', 'profile', 'channel', 'channels'];
    if (parts.some((x, index) => blocked.includes(x) && !(source === 'soundcloud' && index === 0) && !(source === 'apple' && x === 'album' && url.searchParams.has('i'))) || (source === 'youtube' && (url.searchParams.has('list') && !url.searchParams.has('v'))))
      return { error: 'Album and playlist links are not supported. Paste one song link, or create a playlist in Your library.' };
    const valid = {
      youtube: /^(?:\/watch$|\/(?:shorts|live|embed)\/[\w-]{11}$|\/[\w-]{11}$)/.test(pathname) && (pathname !== '/watch' || /^[\w-]{11}$/.test(url.searchParams.get('v') || '')),
      spotify: parts[0] === 'track' && parts.length >= 2,
      apple: parts.includes('song') || (url.searchParams.has('i') && parts.includes('album')),
      deezer: parts.includes('track') && parts.length >= 2,
      jiosaavn: parts.includes('song') && parts.length >= 2,
      gaana: parts.includes('song') && parts.length >= 2,
      soundcloud: parts.length >= 2 && !parts.includes('likes') && !parts.includes('reposts'),
      audiomack: parts.includes('song') && parts.length >= 3
    }[source];
    if (!valid) return { error: 'Paste an individual song link. External playlists, albums and profiles are disabled.' };
    // Strip YouTube playlist context, so a watch?v=...&list=... link
    // cannot turn into a playlist request in the source manager.
    if (source === 'youtube') { url.searchParams.delete('list'); url.searchParams.delete('index'); url.searchParams.delete('start_radio'); }
    return { url: url.href, source };
  } catch { return { error: 'Invalid music link.' }; }
}

export function createLavalink(config) {
  const { url, password } = config;
  const cache = new Map();
  const base = url.replace(/\/+$/, '');
  async function request(path, timeout = 18000) {
    const response = await fetch(`${base}${path}`, { headers: { Authorization: password }, signal: AbortSignal.timeout(timeout) });
    if (!response.ok) throw new Error(`Music service returned HTTP ${response.status}`);
    return response.json();
  }
  function normalize(track) {
    const info = track?.info || {};
    const source = info.sourceName || 'unknown';
    let image = info.artworkUrl || track?.pluginInfo?.artworkUrl || '';
    if (!image && source === 'youtube' && /^[a-zA-Z0-9_-]{11}$/.test(info.identifier || '')) image = `https://i.ytimg.com/vi/${info.identifier}/hqdefault.jpg`;
    const uri = info.uri || '';
    return {
      id: createHash('sha1').update(`${source}:${info.identifier || ''}:${uri}:${info.title || ''}`).digest('hex').slice(0, 18),
      title: info.title || 'Untitled', artist: info.author || 'Unknown artist', image,
      duration: Math.max(0, Math.round((info.length || 0) / 1000)),
      uri, source, isStream: Boolean(info.isStream), isSeekable: info.isSeekable !== false, identifier: info.identifier || '',
      isrc: info.isrc || null,
      encoded: typeof track?.encoded === 'string' ? track.encoded : ''
    };
  }
  async function search(query, source = 'youtube', ttl = 90_000) {
    // Preserve old calls search(query, ttl) for Home/discovery and existing tests.
    if (typeof source === 'number') { ttl = source; source = 'youtube'; }
    const value = String(query || '').trim().slice(0, 1200);
    if (!value) return { tracks: [], kind: 'empty', label: '', source, isLink: false };
    const link = identifyLink(value);
    if (link?.error) return { tracks: [], kind: 'error', error: link.error, source, isLink: true };
    if (!link && !Object.hasOwn(SOURCES, source)) return { tracks: [], kind: 'error', error: 'Unknown music source.', source };
    const id = link ? link.url : `${SOURCES[source].prefix}${value.slice(0, 260)}`;
    const cacheHit = cache.get(id);
    if (cacheHit && Date.now() - cacheHit.time < ttl) return cacheHit.value;
    const json = await request(`/v4/loadtracks?identifier=${encodeURIComponent(id)}`, link ? 45000 : 18000);
    if (json.loadType === 'error') return {
      tracks: [], kind: 'error', source: link?.source || source, isLink: !!link, link: link?.url || '',
      error: String(json.data?.message || 'This song could not be loaded. It may be unavailable or unsupported.').slice(0, 240)
    };
    const kind = String(json.loadType || 'empty');
    let tracks = [];
    if (kind === 'search') tracks = Array.isArray(json.data) ? json.data : [];
    else if (kind === 'track') tracks = json.data ? [json.data] : [];
    else if (kind === 'playlist') {
      return { tracks: [], kind: 'error', error: 'This link opens a playlist or album. External collections are disabled; use individual song links instead.', source: link?.source || source, isLink: !!link };
    }
    const result = {
      tracks: tracks.slice(0, 500).map(normalize), kind,
      label: kind === 'playlist' ? (json.data?.info?.name || 'Untitled collection') : '',
      selectedTrack: kind === 'playlist' ? Number(json.data?.info?.selectedTrack ?? -1) : -1,
      count: tracks.length, truncated: tracks.length > 500,
      source: link?.source || source, isLink: !!link, link: link?.url || ''
    };
    cache.set(id, { time: Date.now(), value: result });
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    return result;
  }
  // Backward compatibility for playlists saved before v1.3. Resolve the original
  // track link again to obtain an encoded source-specific track (never rematch YT).
  async function resolveTrack(uri) {
    const link = identifyLink(uri);
    if (!link || link.error) throw new Error(link?.error || 'Original song link is unavailable. Search for this track again.');
    const result = await search(link.url, link.source, 0);
    if (result.kind !== 'track' || result.tracks.length !== 1 || !result.tracks[0].encoded)
      throw new Error('Could not restore the original song. Search and save this track again.');
    return result.tracks[0];
  }
  // Source-native recommendations only. This is NOT a public playlist import:
  // internal RD mixes are used to populate the Related shelf, never the queue.
  const relatedCache = new Map();
  async function related(track, recent = []) {
    const source = String(track?.source || '').toLowerCase();
    if (!['spotify', 'youtube', 'youtubemusic', 'jiosaavn'].includes(source))
      return { supported: false, tracks: [], source };
    const currentId = String(track?.identifier || '').trim();
    if (!currentId || currentId.length > 180) return { supported: true, tracks: [], source };
    let query;
    if (source === 'spotify') {
      const ids = [...new Set([currentId, ...recent.filter(r => r?.source === 'spotify').map(r => String(r.identifier || ''))])]
        .filter(id => /^[a-zA-Z0-9]{12,64}$/.test(id)).slice(0, 5);
      if (!ids.length) return { supported: true, tracks: [], source };
      query = `sprec:seed_tracks=${ids.join(',')}`;
    } else if (source === 'jiosaavn') {
      if (!/^[a-zA-Z0-9_-]{2,90}$/.test(currentId)) return { supported: true, tracks: [], source };
      query = `jsrec:${currentId}`;
    } else {
      if (!/^[a-zA-Z0-9_-]{11}$/.test(currentId)) return { supported: true, tracks: [], source };
      query = `https://music.youtube.com/watch?v=${currentId}&list=RD${currentId}`;
    }
    const hit = relatedCache.get(query);
    if (hit && Date.now() - hit.time < 180000) return hit.value;
    try {
      const json = await request(`/v4/loadtracks?identifier=${encodeURIComponent(query)}`, 25000);
      let raw = [];
      if (json.loadType === 'search') raw = Array.isArray(json.data) ? json.data : [];
      if (json.loadType === 'playlist') raw = Array.isArray(json.data?.tracks) ? json.data.tracks : [];
      if (json.loadType === 'track') raw = json.data ? [json.data] : [];
      if (json.loadType === 'error') throw new Error(String(json.data?.message || 'Recommendations unavailable'));
      const seen = new Set([currentId]);
      const tracks = raw.map(normalize).filter(t => {
        const key = `${t.source}:${t.identifier}`;
        if (!t.identifier || seen.has(t.identifier) || seen.has(key)) return false;
        seen.add(t.identifier); seen.add(key); return true;
      }).slice(0, 24);
      const result = { supported: true, tracks, source };
      relatedCache.set(query, { time: Date.now(), value: result });
      if (relatedCache.size > 100) relatedCache.delete(relatedCache.keys().next().value);
      return result;
    } catch (error) {
      return { supported: true, tracks: [], source, error: error.message };
    }
  }


  async function loadPlaylist(id, limit = 200) {
    const listId = String(id || '').trim();
    if (!/^[\w-]{10,64}$/.test(listId)) throw new Error('Invalid playlist id');
    const key = 'pl:' + listId, hit = cache.get(key);
    if (hit && Date.now() - hit.time < 300000) return hit.value;
    const json = await request(`/v4/loadtracks?identifier=${encodeURIComponent('https://www.youtube.com/playlist?list=' + listId)}`, 60000);
    if (json.loadType === 'error') throw new Error(String(json.data?.message || 'Playlist could not be loaded').slice(0, 240));
    if (json.loadType !== 'playlist') throw new Error('Playlist not found or it is private.');
    const all = Array.isArray(json.data?.tracks) ? json.data.tracks : [];
    // `encoded` hata do: YouTube ko sirf identifier chahiye, play ke time resolve hoga
    const tracks = all.slice(0, limit).map(normalize).map(({ encoded, ...t }) => t);
    const value = { name: json.data?.info?.name || 'YouTube playlist', tracks, total: all.length };
    cache.set(key, { time: Date.now(), value });
    return value;
  }
  async function health() {
    try {
      const response = await fetch(`${base}/v4/info`, { headers: { Authorization: password }, signal: AbortSignal.timeout(7000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const info = await response.json();
      return { connected: true, version: info.version?.semver || 'v4', managers: Array.isArray(info.sourceManagers) ? info.sourceManagers : [] };
    } catch (error) { return { connected: false, version: null, error: error.message, managers: [] }; }
  }
    return { search, health, resolveTrack, related, loadPlaylist, searchPlaylists: searchYoutubePlaylists };
}
