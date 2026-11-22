import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowDownLeft, ArrowLeft, ArrowRight, AudioLines, Check, CheckCircle2,
  ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Compass, Disc3, ExternalLink,
  Heart, Headphones, Home, Library, ListMusic, LoaderCircle, Maximize2, Menu,
  Mic2, Minimize2, Moon, MoreHorizontal, Music2, Pause, Play, Plus, Radio,
  Repeat, Repeat1, Search, Share2, Shuffle, SkipBack, SkipForward, SlidersHorizontal,
  Sparkles, Sun, UserRound, Volume2, VolumeX, Waves, X
} from 'lucide-react';
import { api, streamURL } from './lib/api';
import { SERVICES, sourceOf, canRecommend, moods, time, getStorage, setStorage, sanitizeProfile, idFor, uniqueTracks, publicShare } from './lib/core';

const menuItems = [
  { id: 'home', label: 'For you', icon: Home },
  { id: 'explore', label: 'Discover', icon: Compass },
  { id: 'library', label: 'Your library', icon: Library },
  { id: 'history', label: 'Recently played', icon: Radio }
];
const defaultProfile = { name: 'Music lover', handle: 'listener', bio: 'Living one song at a time.' };
const iconSize = 18;

function Cover({ track, className = '', children }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [track?.image]);
  return <div className={'cover ' + className}>
    {track?.image && !broken ? <img alt="" src={track.image} loading="lazy" onError={() => setBroken(true)} /> : <div className="cover-fallback"><AudioLines size={30}/></div>}
    {children}
  </div>;
}
function Brand({ onClick }) {
  return <button type="button" className="brand" onClick={onClick} title="Swelly Studio home"><span className="brand-mark"><span/><span/><span/><span/><span/></span><span className="brand-name">swelly<span>.</span><small>STUDIO</small></span></button>;
}
function SourceBadge({ source, onlyIcon = false }) {
  const service = sourceOf(source);
  return <span className={'source-badge ' + (onlyIcon ? 'icon-only' : '')} title={service.name}><img src={service.icon} alt=""/>{!onlyIcon && <span>{service.name}</span>}</span>;
}
function IconButton({ Icon, label, onClick, active = false, className = '', disabled = false, children }) {
  return <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className={'icon-button ' + (active ? 'is-active ' : '') + className}><Icon size={iconSize} strokeWidth={2}/>{children}</button>;
}
function Shelf({ title, subtitle, tracks, onPlay, onLike, isLiked, onShare, onAdd, onAll, horizontal = true }) {
  if (!tracks?.length) return null;
  return <section className="shelf"><div className="section-head"><div><span className="overline">CURATED FOR YOUR EARS</span><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{onAll && <button className="text-action" onClick={onAll}>View all <ArrowRight size={16}/></button>}</div>
    <div className={horizontal ? 'card-scroller' : 'track-grid'}>{tracks.map((track, index) => <article className="album-card" key={idFor(track) + '-' + index}>
      <button className="album-cover-button" onClick={() => onPlay(track)} title={'Play ' + track.title}><Cover track={track} className="album-cover"><span className="cover-play"><Play size={21} fill="currentColor" /></span></Cover></button>
      <div className="album-meta"><div className="album-meta-copy"><button onClick={() => onPlay(track)} className="album-title" title={track.title}>{track.title}</button><p title={track.artist}>{track.artist}</p></div><button className="album-more" aria-label={'More options for ' + track.title} onClick={() => onAdd(track)}><MoreHorizontal size={19}/></button></div>
    </article>)}</div></section>;
}
function TrackRows({ tracks, onPlay, onLike, isLiked, onAdd, onShare, highlight, compact = false, queueContext = false }) {
  return <div className={'track-rows ' + (compact ? 'track-rows-compact' : '')}>{tracks.map((track, index) => <div className={'track-row ' + (highlight === idFor(track) ? 'is-current' : '')} key={idFor(track) + '-' + index}>
    {!compact && <span className="track-number">{String(index + 1).padStart(2, '0')}</span>}
    <button onClick={() => onPlay(track, queueContext ? tracks : null)} className="track-cover-button" aria-label={'Play ' + track.title}><Cover track={track} className="track-cover"/><span className="track-row-play"><Play size={16} fill="currentColor"/></span></button>
    <div className="track-main"><button className="track-title" onClick={() => onPlay(track, queueContext ? tracks : null)} title={track.title}>{track.title}</button><span className="track-subtitle" title={track.artist}>{track.artist}</span></div>
    <SourceBadge source={track.source} onlyIcon={compact}/>
    <span className="track-duration">{time(track.duration)}</span>
    <div className="track-actions"><IconButton Icon={Heart} label={isLiked(track) ? 'Remove from favorites' : 'Add to favorites'} active={isLiked(track)} onClick={() => onLike(track)} /><IconButton Icon={Plus} label="Add to playlist" onClick={() => onAdd(track)} /><IconButton Icon={Share2} label="Share original track" onClick={() => onShare(track)}/></div>
  </div>)}</div>;
}
function LoadingTracks() { return <div className="skeleton-list">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton-row"><span/><div><b/><small/></div></div>)}</div>; }
function Empty({ icon: Icon = Music2, title, desc, action, onAction }) {
  return <div className="empty-state"><div className="empty-icon"><Icon size={26}/></div><h3>{title}</h3><p>{desc}</p>{action && <button className="btn primary" onClick={onAction}>{action}<ArrowRight size={16}/></button>}</div>;
}

function PlaylistShelf({ items, onOpen, busy }) {
  return <section className="playlist-shelf">
    <div className="section-head"><h2>Playlists</h2><span className="muted">Tap karo, saare gaane library mein add ho jayenge</span></div>
    <div className="user-playlists">{items.map(p =>
      <button key={p.id} className="user-playlist-card" disabled={!!busy} onClick={() => onOpen(p)}>
        <div className="user-playlist-art playlist-cover">{p.image ? <img src={p.image} alt="" loading="lazy"/> : <ListMusic size={35}/>}</div>
        <strong>{p.title}</strong>
        <small>{busy === p.id ? 'Adding…' : `${p.author || 'YouTube'}${p.count ? ' · ' + p.count + ' songs' : ''}`}</small>
      </button>)}
    </div>
  </section>;
}

export default function App() {
  const audio = useMemo(() => {
    const player = new Audio(); player.preload = 'metadata'; player.crossOrigin = 'anonymous'; return player;
  }, []);
  const [theme, setTheme] = useState(() => getStorage('theme', 'dark'));
  const [profile, setProfile] = useState(() => sanitizeProfile(getStorage('profile', defaultProfile)));
  const [profileDraft, setProfileDraft] = useState(profile);
  const [page, setPage] = useState('home');
  const [searchValue, setSearchValue] = useState('');
  const [searchTitle, setSearchTitle] = useState('');
  const [searchSource, setSearchSource] = useState(() => getStorage('source', 'youtube'));
  const [sourceOpen, setSourceOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [results, setResults] = useState([]);
  const [playlistHits, setPlaylistHits] = useState([]);
  const [importing, setImporting] = useState('');
  const searchTicket = useRef(0);
  const [searchError, setSearchError] = useState('');
  const [discover, setDiscover] = useState({ desi: [], energy: [], global: [], focus: [] });
  const [discoverLoading, setDiscoverLoading] = useState(true);
  const [online, setOnline] = useState(null);
  const [current, setCurrent] = useState(null);
  const [status, setStatus] = useState('idle');
  const [playError, setPlayError] = useState('');
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [scrub, setScrub] = useState(null);
  const [volume, setVolume] = useState(() => getStorage('volume', 75));
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState('off');
  const [favorites, setFavorites] = useState(() => getStorage('favorites', []));
  const [recent, setRecent] = useState(() => getStorage('recent', []));
  const [playlists, setPlaylists] = useState(() => getStorage('playlists', []));
  const [selectedPlaylist, setSelectedPlaylist] = useState(null);
  const [playlistModal, setPlaylistModal] = useState(null);
  const [newPlaylist, setNewPlaylist] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [related, setRelated] = useState([]);
  const [relatedLoading, setRelatedLoading] = useState(false);
  const [relatedError, setRelatedError] = useState('');
  const [autoplay, setAutoplay] = useState(() => getStorage('autoplay', false));
  const [queue, setQueue] = useState([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [toast, setToast] = useState('');
  const [vibe, setVibe] = useState(0.15);
  const [editProfile, setEditProfile] = useState(false);
  const [activeGenre, setActiveGenre] = useState('');

  const requestId = useRef(0);
  const audioContext = useRef(null);
  const analyser = useRef(null);
  const raf = useRef(0);
  const latest = useRef({});
  const seekRef = useRef(false);
  const searchRef = useRef(null);
  const liked = useCallback(t => favorites.some(f => idFor(f) === idFor(t)), [favorites]);

  useEffect(() => { document.documentElement.dataset.theme = theme; setStorage('theme', theme); }, [theme]);
  useEffect(() => setStorage('profile', profile), [profile]);
  useEffect(() => setStorage('source', searchSource), [searchSource]);
  useEffect(() => setStorage('favorites', favorites), [favorites]);
  useEffect(() => setStorage('recent', recent), [recent]);
  useEffect(() => setStorage('playlists', playlists), [playlists]);
  useEffect(() => setStorage('autoplay', autoplay), [autoplay]);
  useEffect(() => setStorage('volume', volume), [volume]);
  useEffect(() => { audio.volume = muted ? 0 : volume / 100; }, [audio, volume, muted]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    let mounted = true;
    const refresh = async () => { try { const data = await api('/api/health', { timeout: 10000 }); if (mounted) setOnline(!!data.connected); } catch { if (mounted) setOnline(false); } };
    refresh(); const interval = setInterval(refresh, 45000);
    api('/api/discover', { timeout: 32000 }).then(data => { if (mounted) setDiscover(data); }).catch(() => {}).finally(() => { if (mounted) setDiscoverLoading(false); });
    return () => { mounted = false; clearInterval(interval); };
  }, []);

  useEffect(() => {
    const onTime = () => { if (!seekRef.current) setPosition(audio.currentTime || 0); };
    const onDuration = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    const onPlay = () => setStatus('playing');
    const onPlaying = () => setStatus('playing');
    const onPause = () => setStatus(s => ['loading','error'].includes(s) ? s : 'paused');
    const onWaiting = () => setStatus(s => s === 'loading' ? s : 'buffering');
    const onEnded = () => latest.current.onEnded?.();
    const onError = () => { if (audio.error) { setStatus('error'); setPlayError('The audio source could not be decoded or has expired. Try another version of the track.'); } };
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('durationchange', onDuration);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('waiting', onWaiting);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);
    return () => {
      for (const [event, callback] of [['timeupdate',onTime], ['durationchange',onDuration], ['play',onPlay], ['playing',onPlaying], ['pause',onPause], ['waiting',onWaiting], ['ended',onEnded], ['error',onError]]) audio.removeEventListener(event, callback);
      audio.pause(); audio.removeAttribute('src'); audio.load();
    };
  }, [audio]);

  function analyzeSound() {
    try {
      if (!audioContext.current) {
        const context = new (window.AudioContext || window.webkitAudioContext)();
        const source = context.createMediaElementSource(audio);
        const meter = context.createAnalyser(); meter.fftSize = 256; meter.smoothingTimeConstant = 0.86;
        source.connect(meter); meter.connect(context.destination);
        audioContext.current = context; analyser.current = meter;
      }
      audioContext.current.resume().catch(() => {});
      if (raf.current) return;
      const bins = new Uint8Array(analyser.current.frequencyBinCount);
      let frame = 0;
      const loop = () => {
        raf.current = requestAnimationFrame(loop);
        if (++frame % 4 !== 0) return;
        if (audio.paused) return;
        analyser.current.getByteFrequencyData(bins);
        let total = 0; for (let i = 1; i < 22; i++) total += bins[i];
        setVibe(Math.max(0.12, Math.min(1, total / (21 * 155))));
      };
      raf.current = requestAnimationFrame(loop);
    } catch { /* CSS ambient motion still works on browsers without Web Audio */ }
  }

  async function playTrack(track, context = null) {
    if (!track) return;
    const ticket = ++requestId.current;
    if (context?.length) {
      const list = uniqueTracks(context);
      const index = list.findIndex(t => idFor(t) === idFor(track));
      setQueue(list); setQueueIndex(Math.max(0, index));
    } else {
      // Clicking a search/discovery result plays that song only.
      // Only an explicitly played user playlist creates a sequential queue.
      setQueue([track]); setQueueIndex(0);
    }
    audio.pause(); audio.removeAttribute('src'); audio.load();
    setCurrent(track); setStatus('loading'); setPosition(0); setDuration(track.duration || 0); setPlayError(''); setScrub(null);
    setRecent(old => uniqueTracks([track, ...old]).slice(0, 65));
    try {
      const payload = { uri: track.uri, source: track.source, identifier: track.identifier, encoded: track.encoded, title: track.title, artist: track.artist, duration: track.duration, isStream: track.isStream };
      const prepared = await api('/api/prepare', { method: 'POST', body: JSON.stringify(payload), timeout: 660000 });
      if (ticket !== requestId.current) return;
      audio.src = streamURL(prepared.streamUrl);
      audio.load();
      analyzeSound();
      try { await audio.play(); } catch (err) {
        if (ticket === requestId.current) { setStatus('paused'); setPlayError('Ready to play — press Play to continue.'); }
      }
    } catch (error) {
      if (ticket !== requestId.current) return;
      setStatus('error'); setPlayError(error.message); setToast(error.message);
    }
  }
  function togglePlay() {
    if (!current) return;
    if (!audio.src) { playTrack(current); return; }
    if (audio.paused) { analyzeSound(); audio.play().catch(e => setToast(e.message)); }
    else audio.pause();
  }
  function nextTrack() {
    const next = shuffle && queue.length > 1 ? Math.floor(Math.random() * queue.length) : queueIndex + 1;
    if (queue[next]) { setQueueIndex(next); playTrack(queue[next], queue); return; }
    if (repeat === 'all' && queue.length) { setQueueIndex(0); playTrack(queue[0], queue); return; }
    if (autoplay && current && canRecommend(current.source) && related.length) {
      const candidate = related.find(t => idFor(t) !== idFor(current) && !recent.slice(0, 8).some(r => idFor(r) === idFor(t)));
      if (candidate) { playTrack(candidate, [candidate, ...related.filter(t => idFor(t) !== idFor(candidate))]); return; }
    }
    audio.pause(); setStatus('paused');
  }
  function prevTrack() {
    if (audio.currentTime > 3) { audio.currentTime = 0; return; }
    if (queueIndex > 0) { setQueueIndex(queueIndex - 1); playTrack(queue[queueIndex - 1], queue); }
    else audio.currentTime = 0;
  }
  latest.current.onEnded = () => {
    if (latest.current.repeat === 'one') { audio.currentTime = 0; audio.play().catch(() => {}); return; }
    latest.current.nextTrack();
  };
  latest.current.nextTrack = nextTrack;
  latest.current.repeat = repeat;

  useEffect(() => {
    if (!current || !canRecommend(current.source)) { setRelated([]); setRelatedError(''); setRelatedLoading(false); return; }
    const token = requestId.current;
    let cancelled = false;
    setRelated([]); setRelatedError(''); setRelatedLoading(true);
    api('/api/related', { method: 'POST', body: JSON.stringify({ track: { source: current.source, identifier: current.identifier }, recent: recent.slice(0, 10).map(t => ({ source: t.source, identifier: t.identifier })) }), timeout: 35000 })
      .then(result => { if (!cancelled && token === requestId.current) { setRelated(result.tracks || []); setRelatedError(result.error || ''); } })
      .catch(error => { if (!cancelled) setRelatedError(error.message); })
      .finally(() => { if (!cancelled) setRelatedLoading(false); });
    return () => { cancelled = true; };
  // `current` is the actual selection; don't retry all recommendations on unrelated state changes.
  }, [current?.id, current?.identifier, current?.source]);

  async function doSearch(query = searchValue, source = searchSource) {
    const q = String(query || '').trim(); if (!q) return;
    const ticket = ++searchTicket.current;
    setSearchTitle(q); setSearchValue(''); setSearchLoading(true); setSearchError(''); setResults([]); setPlaylistHits([]);
    setPage('search'); setExpanded(false); setMobileNav(false);
    // YouTube selected ho to playlists bhi saath mein dhundo (gaanon ko block nahi karta)
    if (source === 'youtube' && !/^https?:\/\//i.test(q)) {
      api(`/api/playlist-search?q=${encodeURIComponent(q)}`, { timeout: 20000 })
        .then(d => { if (ticket === searchTicket.current) setPlaylistHits(d.playlists || []); })
        .catch(() => {});
    }
    try {
      const data = await api(`/api/search?q=${encodeURIComponent(q)}&source=${encodeURIComponent(source)}`, { timeout: 55000 });
      if (data.error) setSearchError(data.error);
      setResults(data.tracks || []);
    } catch (e) { setSearchError(e.message); }
    finally { setSearchLoading(false); }
  }
  function startMood(key) {
    const mood = moods.find(m => m.key === key);
    if (!mood) return;
    const prompts = { afterhours: 'night drive synthwave', desi: 'romantic bollywood songs', energy: 'phonk workout', focus: 'lofi focus beats', global: 'indie pop', pulse: 'edm festival' };
    setSearchSource('youtube'); setActiveGenre(key); doSearch(prompts[key], 'youtube');
  }
  function navigate(to) { setPage(to); setExpanded(false); setMobileNav(false); }
  function toggleFavorite(track) {
    setFavorites(old => old.some(t => idFor(t) === idFor(track)) ? old.filter(t => idFor(t) !== idFor(track)) : [track, ...old]);
  }
  async function shareTrack(track) {
    const url = publicShare(track);
    if (!url) { setToast('Original share link is unavailable for this track.'); return; }
    try { if (navigator.share) await navigator.share({ title: track.title, url }); else { await navigator.clipboard.writeText(url); setToast('Original song link copied'); } }
    catch (e) { if (e.name !== 'AbortError') setToast('Unable to share this track'); }
  }
  function openAdd(track) { setPlaylistModal(track); setNewPlaylist(''); }
  function createPlaylist(withTrack = null) {
    const name = newPlaylist.trim().slice(0, 48);
    if (!name) { setToast('Enter a playlist name'); return; }
    const playlist = { id: 'pl_' + Date.now().toString(36), name, tracks: withTrack ? [withTrack] : [], created: Date.now() };
    setPlaylists(old => [playlist, ...old]); setPlaylistModal(null); setNewPlaylist(''); setToast('Playlist created');
  }
  async function importPlaylist(p) {
    if (importing) return;
    setImporting(p.id); setToast('Loading playlist…');
    try {
      const data = await api(`/api/playlist?id=${encodeURIComponent(p.id)}`, { timeout: 70000 });
      if (!data.tracks?.length) throw new Error('This playlist is empty or private.');
      const pl = { id: 'pl_' + Date.now().toString(36), name: String(data.name || p.title).slice(0, 48), tracks: uniqueTracks(data.tracks), created: Date.now(), imported: true };
      setPlaylists(old => [pl, ...old]);
      setSelectedPlaylist(pl.id); navigate('library');
      setToast(`${pl.tracks.length} songs added`);
    } catch (e) { setToast(e.message); }
    finally { setImporting(''); }
  }
  function addToPlaylist(playlistId, track) {
    setPlaylists(old => old.map(p => p.id === playlistId ? { ...p, tracks: uniqueTracks([...(p.tracks || []), track]) } : p));
    setPlaylistModal(null); setToast('Added to your playlist');
  }
  function removePlaylist(id) { setPlaylists(old => old.filter(p => p.id !== id)); setSelectedPlaylist(null); }
  function saveProfile() { setProfile(sanitizeProfile(profileDraft)); setEditProfile(false); setToast('Profile updated on this device'); }
  function seek(percent) {
    const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
    if (!total || !audio.seekable?.length) { setToast('This track is not yet seekable'); return; }
    try { audio.currentTime = Math.min(total - 0.1, Math.max(0, Number(percent) / 100 * total)); setPosition(audio.currentTime); }
    catch { setToast('Could not seek on this track'); }
  }
  function finishScrub() { if (scrub !== null) { seek(scrub); setScrub(null); seekRef.current = false; } }
  const progress = Math.max(0, Math.min(100, (position / (duration || 1)) * 100));
  const selectedSource = sourceOf(searchSource);
  const firstHero = discover.desi?.[0] || discover.energy?.[0] || { image: '/art/hero.svg', title: 'Swelly Studio' };
  const myPlaylist = playlists.find(p => p.id === selectedPlaylist);

  useEffect(() => {
    const shortcut = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key === 'Escape') { setSourceOpen(false); setPlaylistModal(null); setExpanded(false); setMobileNav(false); }
      if (e.code === 'Space' && !['INPUT','TEXTAREA','BUTTON'].includes(document.activeElement?.tagName)) { e.preventDefault(); latest.current.togglePlay?.(); }
    };
    window.addEventListener('keydown', shortcut); return () => window.removeEventListener('keydown', shortcut);
  }, []);
  latest.current.togglePlay = togglePlay;

  return <div className={'app-shell ' + (expanded ? 'is-expanded' : '')} style={{ '--vibe': vibe }}>
    <div className="ambient-bg" aria-hidden="true"><div className="ambient-orb orb-one"/><div className="ambient-orb orb-two"/><div className="ambient-grain"/></div>
    <aside className={'sidebar ' + (mobileNav ? 'sidebar-visible' : '')}>
      <div className="sidebar-brand"><Brand onClick={() => navigate('home')}/><IconButton Icon={X} label="Close navigation" className="mobile-only" onClick={() => setMobileNav(false)}/></div>
      <div className="nav-caption">YOUR SPACE</div>
      <nav className="main-nav" aria-label="Main navigation">{menuItems.map(item => {
        const Icon = item.icon;
        return <button className={'nav-item ' + (page === item.id && !expanded ? 'selected' : '')} onClick={() => navigate(item.id)} key={item.id}><Icon size={19}/><span>{item.label}</span>{page === item.id && !expanded && <span className="nav-light"/>}</button>;
      })}</nav>
      <div className="sidebar-divider"/>
      <div className="playlist-caption"><span>YOUR COLLECTIONS</span><button onClick={() => { setPlaylistModal('new'); setNewPlaylist(''); }} title="Create playlist" aria-label="Create playlist"><Plus size={18}/></button></div>
      <div className="sidebar-playlists">{playlists.length ? playlists.slice(0, 7).map(p => <button key={p.id} className={'playlist-nav ' + (selectedPlaylist === p.id && page === 'library' ? 'active' : '')} onClick={() => { setSelectedPlaylist(p.id); navigate('library'); }}><span className="playlist-nav-icon"><ListMusic size={15}/></span><span>{p.name}</span></button>) : <p className="playlist-empty">Your next favorite playlist starts here.</p>}</div>
      <div className="sidebar-spacer"/>
      <div className="sidebar-bottom"><div className="theme-switch" aria-label="Appearance"><button className={theme === 'dark' ? 'active' : ''} onClick={() => setTheme('dark')} title="Dark theme"><Moon size={15}/><span>Dark</span></button><button className={theme === 'light' ? 'active' : ''} onClick={() => setTheme('light')} title="Light theme"><Sun size={15}/><span>Light</span></button></div>
        <button className="sidebar-profile" onClick={() => navigate('profile')}><span className="avatar">{profile.name.charAt(0).toUpperCase()}</span><span className="profile-small"><strong>{profile.name}</strong><small>Your listening space</small></span><ChevronRight size={17}/></button>
      </div>
    </aside>
    {mobileNav && <button className="mobile-scrim" aria-label="Dismiss menu" onClick={() => setMobileNav(false)}/>}

    <div className="main-shell">
      <header className="topbar">
        <div className="topbar-left"><IconButton Icon={Menu} label="Open navigation" className="mobile-only menu-trigger" onClick={() => setMobileNav(true)}/><span className="topbar-kicker">YOUR SOUND, YOUR SPACE</span></div>
        <form className="search-box" onSubmit={e => { e.preventDefault(); doSearch(); }}>
          <button type="button" className="source-selector" onClick={() => setSourceOpen(o => !o)} title="Choose search platform"><img src={selectedSource.icon} alt=""/><span className="selected-source-name">{selectedSource.name}</span><ChevronDown size={14}/></button>
          <div className="source-divider"/><Search size={19} className="search-symbol"/><input ref={searchRef} aria-label="Search music or paste a track link" placeholder="Search anything, feel everything..." value={searchValue} onChange={e => setSearchValue(e.target.value)} autoComplete="off"/><kbd>⌘ K</kbd>
          {sourceOpen && <><button type="button" className="dropdown-underlay" aria-label="Close source menu" onClick={() => setSourceOpen(false)}/><div className="source-menu"><div className="dropdown-heading"><strong>Search in</strong><span>8 music platforms</span></div>{SERVICES.map(s => <button type="button" key={s.key} onClick={() => { setSearchSource(s.key); setSourceOpen(false); searchRef.current?.focus(); }} className={'source-option ' + (searchSource === s.key ? 'active' : '')}><img src={s.icon} alt=""/><span><strong>{s.name}</strong><small>{s.mode}</small></span>{searchSource === s.key && <Check size={17}/>}</button>)}<div className="dropdown-hint">Paste a song link to detect its platform automatically.</div></div></>}
        </form>
        <div className="topbar-right"><span className={'connection ' + (online === true ? 'connected' : online === false ? 'disconnected' : '')}><span className="connection-dot"/>{online === true ? 'Connected' : online === false ? 'Offline' : 'Checking'}</span><button className="avatar-button" onClick={() => navigate('profile')} aria-label="Open profile">{profile.name.charAt(0).toUpperCase()}</button></div>
      </header>
      <main className="main-content" id="main-content">
        {!expanded && page === 'home' && <>
          <section className="hero"><div className="hero-lines" aria-hidden="true"/><div className="hero-copy"><div className="hero-tag"><span className="live-pulse"/> A NEW WAY TO FEEL MUSIC</div><h1>Every beat.<br/><span>All yours.</span></h1><p>The music you love. Every platform in one beautiful listening space. Turn everything else down.</p><div className="hero-actions"><button className="btn primary hero-btn" onClick={() => navigate('explore')}><Play size={17} fill="currentColor"/> Start exploring</button><button className="btn ghost" onClick={() => { searchRef.current?.focus(); }}><Search size={17}/> Find a song</button></div><div className="hero-foot"><span className="hero-mini-wave"><i/><i/><i/><i/><i/><i/><i/></span> MADE FOR THE MOMENTS IN BETWEEN</div></div><div className="hero-visual"><div className="hero-disc outer-disc"/><div className="hero-disc inner-disc"/><Cover track={firstHero} className="hero-art"/><span className="orbit-label orbit-1">FEEL / 01</span><span className="orbit-label orbit-2">SWELLY ORIGINALS</span></div></section>
          <div className="quick-heading"><div><span className="overline">FIND YOUR FREQUENCY</span><h2>What’s your mood?</h2></div><span className="muted hint">A sound for every state of mind</span></div>
          <div className="mood-grid">{moods.slice(0, 4).map(m => <button className={'mood-card mood-' + m.theme} key={m.key} onClick={() => startMood(m.key)}><span className="mood-number">{m.number} / EDITION</span><span className="mood-icon"><AudioLines size={23}/></span><span className="mood-name">{m.name}</span><span className="mood-caption">{m.desc}</span><ArrowRight className="mood-arrow" size={20}/></button>)}</div>
          {recent.length > 0 && <Shelf title="Back in rotation" subtitle="Pick up exactly where you left off" tracks={recent.slice(0, 10)} onPlay={playTrack} onAdd={openAdd} onLike={toggleFavorite} isLiked={liked} onShare={shareTrack} onAll={() => navigate('history')} />}
          {discoverLoading ? <section className="shelf"><div className="section-head"><div><span className="overline">FRESH FINDS</span><h2>Curating your sound...</h2></div></div><LoadingTracks/></section> : <>
            <Shelf title="The desi edit" subtitle="Heartfelt voices, unforgettable melodies" tracks={discover.desi} onPlay={playTrack} onAdd={openAdd} onLike={toggleFavorite} isLiked={liked} onShare={shareTrack} onAll={() => startMood('desi')}/>
            <Shelf title="Midnight energy" subtitle="Heavy bass for your next chapter" tracks={discover.energy} onPlay={playTrack} onAdd={openAdd} onLike={toggleFavorite} isLiked={liked} onShare={shareTrack} onAll={() => startMood('energy')}/>
            <Shelf title="Beyond the mainstream" subtitle="Something new to get lost in" tracks={discover.global} onPlay={playTrack} onAdd={openAdd} onLike={toggleFavorite} isLiked={liked} onShare={shareTrack}/>
            <Shelf title="Slow it down" subtitle="For the quieter moments" tracks={discover.focus} onPlay={playTrack} onAdd={openAdd} onLike={toggleFavorite} isLiked={liked} onShare={shareTrack}/>
          </>}
        </>}
        {!expanded && page === 'explore' && <><div className="page-heading"><span className="overline">FIND SOMETHING NEW</span><h1>Go where the <em>music</em> takes you.</h1><p>Eight worlds of music. One place for all of it.</p></div><div className="section-head"><h2>Explore platforms</h2><span className="muted">Select a platform to search its catalog</span></div><div className="services-grid">{SERVICES.map((s, i) => <button key={s.key} className={'service-tile service-tile-' + i} onClick={() => { setSearchSource(s.key); searchRef.current?.focus(); }}><img src={s.icon} alt=""/><span><strong>{s.name}</strong><small>{s.mode}</small></span><ArrowRight size={19}/></button>)}</div><div className="section-head explore-mood-head"><div><span className="overline">TAKE A DETOUR</span><h2>Made for your mood</h2></div></div><div className="mood-grid expanded-moods">{moods.map(m => <button className={'mood-card mood-' + m.theme} key={m.key} onClick={() => startMood(m.key)}><span className="mood-number">{m.number} / EDITION</span><span className="mood-icon"><Waves size={22}/></span><span className="mood-name">{m.name}</span><span className="mood-caption">{m.desc}</span><ArrowRight className="mood-arrow" size={20}/></button>)}</div></>}
        {!expanded && page === 'search' && <><div className="page-heading search-heading"><span className="overline">SEARCH RESULTS</span><h1 title={searchTitle}>{searchTitle}</h1><p>{searchLoading ? 'Finding the right sound...' : searchError ? 'Something interrupted your search' : `${results.length} ${results.length === 1 ? 'track' : 'tracks'} discovered`}</p></div>{!searchLoading && playlistHits.length > 0 && <PlaylistShelf items={playlistHits} onOpen={importPlaylist} busy={importing}/>}{searchLoading ? <LoadingTracks/> : searchError ? <Empty icon={CircleAlert} title="Couldn't load this music" desc={searchError} action="Try another search" onAction={() => searchRef.current?.focus()}/> : results.length ? <TrackRows tracks={results} onPlay={playTrack} onLike={toggleFavorite} isLiked={liked} onAdd={openAdd} onShare={shareTrack} highlight={idFor(current)} /> : <Empty icon={Search} title="Nothing on this frequency" desc="No tracks found. Try different keywords or select another platform." action="Search again" onAction={() => searchRef.current?.focus()}/>}</>}
        {!expanded && page === 'history' && <><div className="page-heading"><span className="overline">YOUR PERSONAL REWIND</span><h1>Recently <em>played.</em></h1><p>All the sounds that stayed with you.</p></div>{recent.length ? <TrackRows tracks={recent} onPlay={playTrack} onLike={toggleFavorite} isLiked={liked} onAdd={openAdd} onShare={shareTrack} highlight={idFor(current)}/> : <Empty icon={Disc3} title="Your story starts with a song" desc="Music you listen to will appear here." action="Explore music" onAction={() => navigate('explore')}/>}</>}
        {!expanded && page === 'library' && <><div className="page-heading library-header"><div><span className="overline">THE SOUNDS YOU KEEP</span><h1>Your <em>library.</em></h1><p>Save what moves you. Return whenever you want.</p></div><button className="btn primary" onClick={() => { setPlaylistModal('new'); setNewPlaylist(''); }}><Plus size={17}/> New playlist</button></div>
          {selectedPlaylist && myPlaylist ? <><div className="playlist-spotlight"><button className="back-link" onClick={() => setSelectedPlaylist(null)}><ArrowLeft size={17}/> All playlists</button><div className="playlist-spotlight-row"><span className="playlist-mosaic"><ListMusic size={46}/></span><div><span className="overline">YOUR PLAYLIST</span><h2>{myPlaylist.name}</h2><p>{myPlaylist.tracks.length} saved tracks</p><div className="playlist-buttons"><button className="btn primary" disabled={!myPlaylist.tracks.length} onClick={() => playTrack(myPlaylist.tracks[0], myPlaylist.tracks)}><Play size={16} fill="currentColor"/> Play playlist</button><button className="btn ghost danger" onClick={() => removePlaylist(myPlaylist.id)}>Delete playlist</button></div></div></div></div>{myPlaylist.tracks.length ? <TrackRows tracks={myPlaylist.tracks} onPlay={playTrack} onLike={toggleFavorite} isLiked={liked} onAdd={openAdd} onShare={shareTrack} highlight={idFor(current)} queueContext/> : <Empty title="An empty space for your music" desc="Add songs using the plus button beside any track." action="Discover tracks" onAction={() => navigate('explore')}/>}</> : <><div className="library-overview"><button onClick={() => { setSelectedPlaylist(null); document.getElementById('favorites-section')?.scrollIntoView({ behavior: 'smooth' }); }} className="library-summary favorite-summary"><Heart size={27} fill="currentColor"/><strong>Liked songs</strong><small>{favorites.length} tracks</small></button><button onClick={() => { setPlaylistModal('new'); setNewPlaylist(''); }} className="library-summary create-summary"><Plus size={28}/><strong>Create playlist</strong><small>Your perfect mix starts here</small></button></div>{playlists.length > 0 && <><div className="section-head"><h2>Made by you</h2></div><div className="user-playlists">{playlists.map(p => <button onClick={() => setSelectedPlaylist(p.id)} className="user-playlist-card" key={p.id}><div className="user-playlist-art">{p.tracks.slice(0,4).map(t => <Cover track={t} key={idFor(t)}/>)}{!p.tracks.length && <ListMusic size={35}/>}</div><strong>{p.name}</strong><small>{p.tracks.length} songs</small></button>)}</div></>}<div className="section-head favorites-section" id="favorites-section"><div><span className="overline">THE ONES THAT STAY</span><h2>Favorite tracks</h2></div></div>{favorites.length ? <TrackRows tracks={favorites} onPlay={playTrack} onLike={toggleFavorite} isLiked={liked} onAdd={openAdd} onShare={shareTrack} highlight={idFor(current)}/> : <Empty icon={Heart} title="Fall in love with a song" desc="Heart your favorite tracks, and they'll live here." action="Discover music" onAction={() => navigate('explore')}/>}</>}
        </>}
        {!expanded && page === 'profile' && <><div className="page-heading"><span className="overline">YOUR SPACE. YOUR IDENTITY.</span><h1>The person behind the <em>playlist.</em></h1></div><div className="profile-hero"><div className="profile-avatar">{profile.name.charAt(0).toUpperCase()}<span className="profile-avatar-ring"/></div><div className="profile-about"><span className="overline">SWELLY LISTENER</span><h2>{profile.name}</h2><span className="profile-handle">@{profile.handle}</span><p>{profile.bio}</p><button className="btn ghost" onClick={() => { setProfileDraft(profile); setEditProfile(true); }}><UserRound size={17}/> Edit profile</button></div><div className="profile-pattern" aria-hidden="true"><AudioLines size={130}/></div></div><div className="profile-stats"><div><strong>{favorites.length}</strong><span>Liked tracks</span></div><div><strong>{playlists.length}</strong><span>Playlists created</span></div><div><strong>{recent.length}</strong><span>Recently played</span></div></div><div className="profile-details"><div className="section-head"><div><h2>Make it yours</h2><p>Personalize your listening space</p></div></div><div className="appearance-panel"><div><strong>Appearance</strong><p>Choose a feeling for your studio</p></div><div className="appearance-options"><button onClick={() => setTheme('dark')} className={theme === 'dark' ? 'active' : ''}><Moon size={18}/> Dark night {theme === 'dark' && <Check size={16}/>}</button><button onClick={() => setTheme('light')} className={theme === 'light' ? 'active' : ''}><Sun size={18}/> Daylight {theme === 'light' && <Check size={16}/>}</button></div></div><p className="storage-note"><CircleAlert size={16}/> This is a local listener profile. History and playlists are stored in this browser; syncing across devices requires account authentication and a database.</p></div></>}
        {expanded && <div className="expanded-player"><div className="expanded-header"><button onClick={() => setExpanded(false)} className="collapse-player"><ChevronDown size={21}/><span>BACK TO STUDIO</span></button><span className="expanded-label"><span className="live-pulse"/> NOW PLAYING</span><IconButton Icon={Heart} label="Like song" active={liked(current)} onClick={() => toggleFavorite(current)}/></div><div className={'expanded-stage ' + (!canRecommend(current?.source) ? 'solo' : '')}>
          <section className="expanded-art-zone"><div className="expanded-art-halo"/>{current ? <Cover track={current} className="expanded-art"/> : <div className="expanded-empty-cover"><Disc3 size={110}/></div>}<div className="expanded-track-info"><div><span className="overline">IN YOUR EARS RIGHT NOW</span><h1>{current?.title || 'Let the music in.'}</h1><p>{current?.artist || 'Pick your next favorite'}</p></div>{current && <div className="expanded-track-buttons"><SourceBadge source={current.source}/><IconButton Icon={Share2} label="Share original link" onClick={() => shareTrack(current)}/><IconButton Icon={Plus} label="Save to playlist" onClick={() => openAdd(current)}/></div>}</div></section>
          {current && canRecommend(current.source) && <aside className="related-pane"><div className="related-pane-top"><div><span className="overline">KEEP THE FEELING</span><h2>Related <em>sounds.</em></h2><p>More music that hits the same frequency</p></div><span className="related-mark"><Sparkles size={20}/></span></div><div className="related-pane-filter"><span><Radio size={16}/> Discover as you listen</span><label className="switch-label" title="Auto-play related music when your selected queue finishes"><input type="checkbox" checked={autoplay} onChange={e => setAutoplay(e.target.checked)}/><span className="switch-ui"/><span>Autoplay</span></label></div>
            <div className="related-list">{relatedLoading ? <LoadingTracks/> : related.length ? related.map((track, i) => <button className="related-row" key={idFor(track) + i} onClick={() => playTrack(track)}><Cover track={track} className="related-cover"/><span className="related-text"><strong title={track.title}>{track.title}</strong><small title={track.artist}>{track.artist}</small></span><span className="related-time">{time(track.duration)}</span><Play size={16} className="related-play"/></button>) : <div className="related-empty"><Waves size={28}/><h3>No similar tracks yet</h3><p>{relatedError || 'Recommendations are not available for this song on the connected music source.'}</p></div>}</div><p className="related-footer"><SourceBadge source={current.source} onlyIcon/> Suggestions from the selected music catalog</p>
          </aside>}
        </div></div>}
      </main>
    </div>

    <footer className={'player-bar ' + (current ? 'has-track' : '')}>
      <div className="player-track" role="button" tabIndex={0} title="Open full player" onKeyDown={e => { if (e.key === 'Enter' && current) setExpanded(!expanded); }} onClick={() => current && setExpanded(!expanded)}>{current ? <><Cover track={current} className="bar-cover"/><span className="bar-track-text"><strong title={current.title}>{current.title}</strong><small title={current.artist}>{current.artist}</small></span><IconButton Icon={Heart} label="Favorite" active={liked(current)} onClick={e => { e.stopPropagation(); toggleFavorite(current); }}/></> : <><div className="bar-cover bar-placeholder"><AudioLines size={22}/></div><span className="bar-track-text"><strong>Nothing playing yet</strong><small>Find your next favorite</small></span></>}</div>
      <div className="player-center"><div className="playback-actions"><IconButton Icon={Shuffle} label="Shuffle" disabled={!current} active={shuffle} onClick={() => setShuffle(o => !o)}/><IconButton Icon={SkipBack} label="Previous track" disabled={!current} onClick={prevTrack}/><button className="main-play" aria-label={status === 'playing' ? 'Pause' : 'Play'} disabled={!current || status === 'loading'} onClick={togglePlay}>{status === 'loading' ? <LoaderCircle className="spin" size={22}/> : status === 'playing' || status === 'buffering' ? <Pause size={22} fill="currentColor"/> : <Play size={23} fill="currentColor"/>}</button><IconButton Icon={SkipForward} label="Next track" disabled={!current} onClick={nextTrack}/><IconButton Icon={repeat === 'one' ? Repeat1 : Repeat} label="Repeat" disabled={!current} active={repeat !== 'off'} onClick={() => setRepeat(r => r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')}/></div><div className="progress-line"><span>{time(scrub !== null ? (scrub / 100) * duration : position)}</span><input type="range" min="0" max="100" step="0.1" disabled={!current || status === 'loading'} value={scrub !== null ? scrub : progress} style={{ '--progress': `${scrub !== null ? scrub : progress}%` }} onPointerDown={() => { seekRef.current = true; }} onChange={e => setScrub(Number(e.target.value))} onPointerUp={finishScrub} onKeyUp={finishScrub} onBlur={finishScrub} aria-label="Seek song"/><span>{time(duration)}</span></div></div>
      <div className="player-right"><IconButton Icon={current && expanded ? Minimize2 : Maximize2} label={expanded ? 'Collapse player' : 'Open full player'} disabled={!current} onClick={() => setExpanded(!expanded)}/><button className="player-volume-button" onClick={() => setMuted(!muted)} aria-label={muted ? 'Unmute' : 'Mute'}>{muted || volume === 0 ? <VolumeX size={19}/> : <Volume2 size={19}/>}</button><input type="range" className="volume-range" value={muted ? 0 : volume} onChange={e => { setVolume(Number(e.target.value)); setMuted(false); }} min="0" max="100" aria-label="Volume" style={{ '--progress': (muted ? 0 : volume) + '%' }}/><span className="volume-value">{muted ? 0 : volume}</span></div>
    </footer>
    {playError && current && <div className="play-notice" role="status"><CircleAlert size={18}/><span>{playError}</span><button onClick={() => setPlayError('')} aria-label="Dismiss"><X size={16}/></button></div>}
    {toast && <div className="toast" role="status"><CheckCircle2 size={17}/>{toast}</div>}
    {playlistModal && <div className="modal-scrim" onMouseDown={e => { if (e.target === e.currentTarget) setPlaylistModal(null); }}><div className="modal"><div className="modal-top"><span className="overline">YOUR COLLECTION</span><button onClick={() => setPlaylistModal(null)}><X size={19}/></button></div><h2>{playlistModal === 'new' ? 'Create your playlist' : 'Save to playlist'}</h2><p>Build your own collection, one track at a time.</p>{playlistModal !== 'new' && playlists.length > 0 && <div className="modal-playlists">{playlists.map(p => <button key={p.id} onClick={() => addToPlaylist(p.id, playlistModal)}><ListMusic size={18}/><span>{p.name}</span><Plus size={17}/></button>)}</div>}<label className="form-label" htmlFor="playlist-name">New playlist name</label><input id="playlist-name" className="form-input" autoFocus value={newPlaylist} maxLength="48" placeholder="For late-night drives..." onChange={e => setNewPlaylist(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') createPlaylist(playlistModal === 'new' ? null : playlistModal); }}/><button className="btn primary modal-submit" onClick={() => createPlaylist(playlistModal === 'new' ? null : playlistModal)}><Plus size={17}/> Create playlist</button></div></div>}
    {editProfile && <div className="modal-scrim" onMouseDown={e => { if (e.target === e.currentTarget) setEditProfile(false); }}><div className="modal"><div className="modal-top"><span className="overline">PERSONALIZE</span><button onClick={() => setEditProfile(false)}><X size={19}/></button></div><h2>Edit your profile</h2><p>Make Swelly Studio feel like your space.</p><label className="form-label">Display name</label><input className="form-input" value={profileDraft.name} maxLength="32" onChange={e => setProfileDraft(p => ({...p, name: e.target.value}))}/><label className="form-label">Username</label><input className="form-input" value={profileDraft.handle} maxLength="22" onChange={e => setProfileDraft(p => ({...p, handle: e.target.value}))}/><label className="form-label">Bio</label><textarea className="form-input profile-bio" rows={3} value={profileDraft.bio} maxLength="120" onChange={e => setProfileDraft(p => ({...p, bio: e.target.value}))}/><button className="btn primary modal-submit" onClick={saveProfile}><Check size={17}/> Save changes</button></div></div>}
  </div>;
}