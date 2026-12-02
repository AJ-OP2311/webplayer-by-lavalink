import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, ChevronDown, LoaderCircle, Mic2, RefreshCw, Timer, Music2 } from 'lucide-react';
import { api } from '../lib/api';
import { lineIndex } from '../lib/lyrics';
import { time } from '../lib/core';

const EMPTY = [];

function useActiveLine(audio, lines, offset) {
  const [index, setIndex] = useState(-1);
  useEffect(() => {
    let frame = 0, last = -2;
    const sync = () => {
      const next = lineIndex(lines, audio.currentTime * 1000 + offset);
      if (next !== last) { last = next; setIndex(next); }
    };
    const loop = () => { sync(); frame = requestAnimationFrame(loop); };
    const start = () => { cancelAnimationFrame(frame); if (lines.length) loop(); };
    const stop = () => { cancelAnimationFrame(frame); sync(); };
    const events = ['timeupdate', 'seeking', 'seeked', 'loadedmetadata', 'emptied', 'ended'];
    for (const event of events) audio.addEventListener(event, sync);
    audio.addEventListener('playing', start);
    audio.addEventListener('pause', stop);
    audio.addEventListener('waiting', stop);
    sync();
    if (!audio.paused && lines.length) start();
    return () => {
      cancelAnimationFrame(frame);
      for (const event of events) audio.removeEventListener(event, sync);
      audio.removeEventListener('playing', start);
      audio.removeEventListener('pause', stop);
      audio.removeEventListener('waiting', stop);
    };
  }, [audio, lines, offset]);
  return index;
}

export default function LiveLyrics({ track, audio, onSeek, canSeek }) {
  const [state, setState] = useState({ status: 'loading' });
  const [retry, setRetry] = useState(0);
  const [offset, setOffset] = useState(0);
  const [settings, setSettings] = useState(false);
  const [follow, setFollow] = useState(true);
  const scrollRef = useRef(null);
  const activeRef = useRef(null);
  const lines = state.data?.lines || EMPTY;
  const index = useActiveLine(audio, lines, offset);

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    setFollow(true);
    if (track.isStream) { setState({ status: 'ready', data: { kind: 'missing' } }); return; }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    api('/api/lyrics', {
      method: 'POST', signal: controller.signal,
      body: JSON.stringify({ title: track.title, artist: track.artist, duration: track.duration, isStream: track.isStream })
    }).then(data => {
      if (!['synced', 'plain', 'instrumental', 'missing'].includes(data?.kind)) throw new Error('Invalid lyrics response');
      if (active) setState({ status: 'ready', data });
    }).catch(() => {
      if (active) setState({ status: 'error' });
    }).finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [track.title, track.artist, track.duration, track.isStream, retry]);

  useEffect(() => {
    if (!follow || !scrollRef.current) return;
    const box = scrollRef.current, row = activeRef.current;
    const top = row ? row.offsetTop + row.offsetHeight / 2 - box.clientHeight * 0.43 : 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollTo({ top: Math.max(0, top), behavior: reduced ? 'auto' : 'smooth' });
  }, [index, follow, lines]);

  const synced = state.data?.kind === 'synced' && lines.length > 0;
  const kind = state.data?.kind;
  const browse = () => {
    if (!synced || !follow) return;
    const box = scrollRef.current;
    if (box) box.scrollTo({ top: box.scrollTop, behavior: 'instant' });
    setFollow(false);
  };
  const adjust = amount => setOffset(old => Math.max(-5000, Math.min(5000, old + amount)));
  const seekLine = line => {
    if (onSeek(Math.max(0, (line.t - offset) / 1000))) setFollow(true);
  };
  return <section className="live-lyrics" aria-label="Song lyrics">
    <header className="lyrics-heading">
      <div><span className="lyrics-eyebrow"><Mic2 size={14}/> THE WORDS BEHIND THE MUSIC</span><h2>Lyrics<span>.</span></h2><p>{track.title} <span>·</span> {track.artist}</p></div>
      {synced && <button type="button" className={'lyrics-settings-button ' + (settings ? 'selected' : '')} onClick={() => setSettings(v => !v)} aria-label="Adjust lyrics timing" aria-expanded={settings} title="Adjust lyrics timing"><Timer size={20}/></button>}
    </header>
    {synced && <div className="lyrics-toolbar"><span className="lyrics-live-status"><span/> TIME-SYNCED</span><span className="lyrics-instruction">{canSeek ? 'Select a line to jump to it' : 'Following your playback'}</span></div>}
    {synced && settings && <div className="lyrics-timing"><div><strong>Timing adjustment</strong><small>Fine-tune lyrics for this recording.</small></div><div className="lyrics-offset-controls"><button onClick={() => adjust(-250)} disabled={offset <= -5000} aria-label="Delay lyrics by 250 milliseconds">−</button><span>{offset > 0 ? '+' : ''}{(offset / 1000).toFixed(2)}s</span><button onClick={() => adjust(250)} disabled={offset >= 5000} aria-label="Advance lyrics by 250 milliseconds">+</button><button onClick={() => setOffset(0)} title="Reset timing" aria-label="Reset timing"><RefreshCw size={14}/></button></div></div>}
    {state.status === 'loading' ? <div className="lyrics-state" role="status"><LoaderCircle className="spin" size={29}/><h3>Finding the lyrics</h3><p>Matching the words to your track.</p><div className="lyrics-skeleton"><i/><i/><i/></div></div>
      : state.status === 'error' ? <div className="lyrics-state" role="status"><Music2 size={32}/><h3>Lyrics couldn’t load</h3><p>The lyrics service may be temporarily unavailable.</p><button className="lyrics-retry" onClick={() => setRetry(v => v + 1)}><RefreshCw size={15}/> Try again</button></div>
      : synced ? <div className="lyrics-scroll-wrap"><div className="lyrics-scroll" ref={scrollRef} onWheel={browse} onTouchMove={browse} onPointerDown={e => { if (e.target === e.currentTarget) browse(); }} onKeyDown={e => { if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(e.key)) browse(); }} tabIndex={0} aria-label="Synced lyrics">
        {lines.map((line, i) => <button key={line.t} ref={i === index ? activeRef : null} type="button" className={'lyrics-line ' + (i === index ? 'current' : i < index ? 'past' : 'upcoming') + (!line.text ? ' instrumental' : '')} aria-current={i === index ? 'true' : undefined} disabled={!canSeek} onClick={() => seekLine(line)} title={canSeek ? `Jump to ${time(line.t / 1000)}` : undefined}>{line.text || <AudioLines size={26}/>}</button>)}
      </div>{!follow && <button className="lyrics-follow" onClick={() => setFollow(true)}><ChevronDown size={16}/> Follow current line</button>}</div>
      : kind === 'plain' ? <div className="lyrics-scroll-wrap"><div className="lyrics-toolbar plain-label">TEXT LYRICS · NOT TIME-SYNCED</div><div className="lyrics-scroll plain-lyrics" tabIndex={0}>{state.data.text}</div></div>
      : <div className="lyrics-state"><AudioLines size={35}/><h3>{kind === 'instrumental' ? 'Just the music' : 'No lyrics available'}</h3><p>{kind === 'instrumental' ? 'This track is listed as instrumental.' : track.isStream ? 'Live streams don’t have a fixed lyrics timeline.' : 'We couldn’t find matching lyrics for this recording.'}</p>{kind !== 'instrumental' && !track.isStream && <button className="lyrics-retry" onClick={() => setRetry(v => v + 1)}><RefreshCw size={15}/> Check again</button>}</div>}
    <footer className="lyrics-credit"><span><AudioLines size={15}/> {synced ? 'Synced to your playback' : 'Lyrics by LRCLIB'}</span>{(synced || kind === 'plain') && <a href="https://lrclib.net/" target="_blank" rel="noreferrer">LRCLIB ↗</a>}</footer>
  </section>;
}
