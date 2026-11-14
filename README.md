# SWELLY STUDIO — React music player (v3.0)

An original React/Vite music web player with a red/charcoal design, switchable dark/light mode, local listener profiles, personal playlists, source-selectable search and an expanded playback view with **Related** recommendations. No lyrics panel, Canvas, Up Next panel, yt-dlp, or public-facing backend branding.

## Quick start — Windows CMD

Requirements: **Node.js 22+**, an accessible **Lavalink v4** node, the YouTube source plugin, and your already-installed **Swelly Browser Bridge v2.0** (for non-YouTube tracks).

```bat
cd Swelly-Studio-React
copy config.example.json config.json
notepad config.json
npm install
npm run dev
```

Open **http://localhost:5173**. Vite serves readable React JSX during development; the Node API runs simultaneously on port 3000.

Update `config.json` with your server address/password (never store this password in `.env` variables prefixed with `VITE_` or send it to the frontend). If you previously installed Swelly Browser Bridge v2.0, you can continue using that JAR; this version does **not** require another Java plugin build.

### Production-style local build

```bat
npm run build
npm start
```

Open **http://localhost:3000**. Production assets are minified by Vite with source maps disabled. **JavaScript sent to a browser remains inspectable**, even after minification. Node server code and music node password stay server-side.

To run tests:

```bat
npm test
```

## Design and user features

- Original responsive React JSX and custom CSS: red/charcoal aesthetic, rich typography, abstract music-vibe visuals, responsive hero and editorial shelves.
- Eight-source dropdown: YouTube (`ytsearch:` default), Spotify (`spsearch:`), Apple Music (`amsearch:`), JioSaavn (`jssearch:`), Gaana (`gnsearch:`), Deezer (`dzsearch:`), SoundCloud (`scsearch:`), Audiomack (`amksearch:`).
- Paste an **individual song URL**; its original platform is auto-detected. **External album/playlist links are rejected.**
- Play/pause, previous/next, repeat, shuffle, volume, native seeking, song sharing, local favorites, manually created playlists, listening history.
- Search field clears after submission while keeping the results visible.
- Click bottom player's song or expand icon to open immersive large-cover player. **No Up Next, Lyrics, Comments or Canvas** panels.
- **Related** appears only for YouTube/YouTube Music, Spotify and JioSaavn tracks. Autoplay similar songs is opt-in and only used for those sources after the explicitly selected queue completes.
- Listener profile with name, handle, bio, favorite/playlist stats, and theme preference. **This is browser-local; no actual sign-in or cross-device sync is claimed.**
- Music-reactive ambient glow uses Web Audio Analyser when the audio response allows it; otherwise subtle CSS ambience remains.

## Recommendation implementation

| Source | Internal lookup | Note |
|---|---|---|
| Spotify | `sprec:seed_tracks=...` | Uses 1–5 valid Spotify IDs from current/recent Spotify tracks; plugin may require specific seed combinations |
| YouTube | `https://www.youtube.com/watch?v=ID&list=RDID` | YouTube-source mix (internal recommendations only, NOT playlist import) |
| JioSaavn | `jsrec:TRACK_ID` | Requires JioSaavn plugin to implement this prefix |
| Apple, Deezer, Gaana, SoundCloud, Audiomack | None | No Related or autoplayer suggestions |

Source plugins vary. An empty recommendation response is shown gracefully, not replaced with unrelated YouTube search results.

## Playback architecture — important

The **v3 React/UI redesign preserves the previously working v2.1 transport**; it is not a newly tested native-media passthrough implementation.

- **YouTube:** existing `GET /youtube/stream/{videoId}` source plugin endpoint, one cached retrieval per track.
- **JioSaavn/Gaana/Audiomack/Deezer/SoundCloud:** original encoded LavaPlayer track is sent to `POST /swelly/stream` of your installed bridge. The bridge currently returns **Ogg/Opus**, with a completed temporary server cache enabling browser-native HTTP `206 Partial Content` seeks. It never forces these sources to YouTube.
- **Spotify/Apple Music:** track information stays from its original source, while audio resolution uses the **mirror providers configured on your music node** (YouTube, as per your configuration). Swelly does not arbitrarily replace Spotify/Apple metadata with YouTube titles.
- **Seek:** `audio.currentTime` requests ranges from Node's completed local file. A seek does **not** start a new LavaPlayer job. Initial track preparation can take longer because the current bridge caches the complete output.

**Native format passthrough** (MP3/M4A/WebM/FLAC original bytes, no conversion or full cache) requires *source-specific resolvers* that expose real signed media URLs and preserve upstream HTTP `Range`, authentication and validity. LavaPlayer playing a source does not guarantee its source manager exposes a browser-safe URL. None of the user's custom JioSaavn/Gaana/Audiomack plugins were supplied here. We do not claim a universal native bridge was completed. Details in [ARCHITECTURE.md](ARCHITECTURE.md).

## Hosting

- Easiest: run `npm run build && npm start` on a Node VPS, reverse-proxy HTTPS, keep Java/Lavalink on your controlled music node.
- For **Vercel frontend**: see [DEPLOYMENT.md](DEPLOYMENT.md). Vercel serves the static `dist/` build; Node API + audio streaming stay on a separate persistent host. The environment variable `VITE_API_BASE` contains only the **public HTTPS API URL**, not credentials.

## Security and release status

No real multi-device authentication, shared playlists, distributed cache, database, billing/quotas, global CDN or licensing system is implemented. The simple IP rate limiter protects only a single Node process. Public production release requires authentication, observability, legal review of source-provider terms/music rights, a scalable media transport and per-source integration tests.

**Validation:** 12 backend automated tests, server smoke test, JSX syntax transpilation, and desktop/mobile **CSS design previews**. Package dependencies could not be installed in the generation environment because access to the npm registry was unavailable, so an actual Vite production build and live end-to-end playback on your node are still unverified. Preview images are **static design mocks**, not claimed screenshots of the compiled React app.
