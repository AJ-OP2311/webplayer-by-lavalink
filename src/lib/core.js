export const SERVICES = [
  { key: 'youtube', name: 'YouTube', mode: 'Direct audio', icon: '/sources/youtube.svg' },
  { key: 'spotify', name: 'Spotify', mode: 'Metadata · mirrored audio', icon: '/sources/spotify.svg' },
  { key: 'apple', name: 'Apple Music', mode: 'Metadata · mirrored audio', icon: '/sources/apple.svg' },
  { key: 'jiosaavn', name: 'JioSaavn', mode: 'Direct source', icon: '/sources/jiosaavn.svg' },
  { key: 'gaana', name: 'Gaana', mode: 'Direct source', icon: '/sources/gaana.svg' },
  { key: 'deezer', name: 'Deezer', mode: 'Direct source', icon: '/sources/deezer.svg' },
  { key: 'soundcloud', name: 'SoundCloud', mode: 'Direct / source mirror', icon: '/sources/soundcloud.svg' },
  { key: 'audiomack', name: 'Audiomack', mode: 'Direct source', icon: '/sources/audiomack.svg' }
];
export const canRecommend = source => ['spotify','youtube','youtubemusic','jiosaavn'].includes(String(source || '').toLowerCase());
export const sourceOf = name => { const alias = { youtubemusic: 'youtube', applemusic: 'apple', apple_music: 'apple' }; const key = alias[name] || name; return SERVICES.find(s => s.key === key) || { key: name, name: name || 'Music', mode: 'Original source', icon: '/sources/youtube.svg' }; };
export const moods = [
  { key: 'afterhours', name: 'After hours', desc: 'Dark, dreamy, electric', theme: 'midnight', number: '01' },
  { key: 'desi', name: 'Desi heart', desc: 'Feel every lyric', theme: 'sunset', number: '02' },
  { key: 'energy', name: 'Full throttle', desc: 'No brakes, no limits', theme: 'energy', number: '03' },
  { key: 'focus', name: 'Deep focus', desc: 'Tune out the noise', theme: 'focus', number: '04' },
  { key: 'global', name: 'Indie pulse', desc: 'Out of the ordinary', theme: 'indie', number: '05' },
  { key: 'pulse', name: 'Night circuit', desc: 'Turn it all the way up', theme: 'circuit', number: '06' }
];
export function time(seconds) { const n = Math.max(0, Math.floor(Number(seconds) || 0)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2,'0')}`; }
export function formatCount(n) { return new Intl.NumberFormat('en-US', { notation: 'compact' }).format(n || 0); }
export function getStorage(key, fallback) { try { const raw = localStorage.getItem('swelly-v3:' + key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } }
export function setStorage(key, value) { try { localStorage.setItem('swelly-v3:' + key, JSON.stringify(value)); } catch (e) { console.warn('Browser storage is full or disabled:', e); } }
export function idFor(track) { return `${track?.source || 'none'}:${track?.identifier || track?.uri || track?.id || ''}`; }
export function uniqueTracks(items) { const seen = new Set(); return items.filter(t => { const id = idFor(t); if (!t || !id || seen.has(id)) return false; seen.add(id); return true; }); }
export function sanitizeProfile(value) { return { name: String(value?.name || 'Music lover').trim().slice(0, 32) || 'Music lover', handle: String(value?.handle || 'listener').trim().replace(/[^a-z0-9_]/gi, '').slice(0, 22) || 'listener', bio: String(value?.bio || 'Living one song at a time.').trim().slice(0, 120) }; }
export function publicShare(track) { const url = String(track?.uri || ''); try { const parsed = new URL(url); return ['https:', 'http:'].includes(parsed.protocol) ? url : ''; } catch { return ''; } }
