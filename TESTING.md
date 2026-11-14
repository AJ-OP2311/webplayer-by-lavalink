# Test and release notes

## Automated checks included

- Native source-prefixed track search and track-only URL rules
- Disabling external collection imports while retaining local playlists
- Spotify `sprec`, JioSaavn `jsrec`, YouTube RD mix recommendations
- No recommendations for other five sources
- One upstream fetch/render per uncached audio track
- Repeated browser `206 Partial Content` seeks reuse cached file, no repeated source-manager playback requests
- Upstream error handling, invalid media and HTTP 416 handling

Execute: `npm test`.

## Browser smoke steps (must be tested on your machine)

1. `npm install && npm run dev`, then open `http://localhost:5173`.
2. Use source picker to search each source, including Spotify and Apple Music; confirm metadata/artwork remain original.
3. Paste a single track link. Paste a playlist/album link and confirm it is rejected.
4. Start YouTube playback and test forward/back seeking.
5. Start JioSaavn and Audiomack tracks: allow initial cache; after playback begins, repeatedly seek and verify no new `/swelly/stream` POST appears in node logs.
6. Open expanded player; for Spotify/JioSaavn/YouTube, Related is shown. Other sources show only artwork (no Related, Up Next, Lyrics or Canvas).
7. Toggle related Autoplay; verify no auto-recommendation on unsupported sources.
8. Create local playlist, add song, reload, confirm it remains. Test favorites/history and local profile updates.
9. Verify dark and light theme on 390px mobile and 1440px desktop.
10. `npm run build && npm start` and verify the built frontend is served on port 3000.
11. With a hosted HTTPS backend, test Vercel CORS and cross-origin audio seeking in modern browsers.

## Validation performed when generated

- Node/backend: automated suite of 12 tests passed.
- React JSX: TypeScript transpiler syntax check passed without diagnostics.
- Node server: `GET /api/health` and same-origin `POST /api/related` smoke checked.
- CSS: static design previews rendered in Chromium for desktop and mobile and checked for horizontal overflow.
- **Not tested:** npm registry-dependent Vite build (registry unreachable in generation environment), compiled React running in-browser, every live provider, native-source passthrough, actual production scalability.

The preview PNGs were created from a static design mock sharing the app CSS, not from a compiled React build. Do not interpret them as screenshots of live tracks.
