# Architecture — verified behavior vs future native transport

## Swelly Studio v3 implementation

```text
Vite + React frontend (static build, can run on Vercel)
    |  /api/search, /api/related, /api/prepare
    v
Node 22 server (persistent host; private config.json)
    |  auth to music node
    v
Lavalink v4 / LavaPlayer + existing source plugins
    |-- YouTube stream endpoint -> Node cache -> HTTP 206 -> <audio>
    |-- Direct sources -> Swelly bridge Ogg/Opus -> Node cache -> HTTP 206 -> <audio>
    `-- Spotify/Apple metadata -> configured mirrors -> bridge
```

Never treat decoded Lavalink frames as a file's original bytes. An encoded track string contains metadata and source-specific loader fields, **not** an MP3/FLAC byte stream.

## Why the bridge still uses Ogg / cache

The previously delivered bridge obtains decoded audio frames from the source manager and packages Opus into Ogg. It does not expose raw source URLs. A completed file makes native HTML `<audio>` seeking reliable via standard HTTP byte ranges without reinitializing the source on every seek. The tradeoff is first-play startup latency and potential audio transcoding.

## Future per-source original-media passthrough (not implemented)

A correct source adapter should:

1. Identify the actual resolved media URL **internally** in the source-manager plugin, not from untrusted browser input.
2. Detect format/container and browser compatibility. MP3, MP4/M4A AAC, WebM/Opus, Ogg/Opus and FLAC vary by browser/version. An HLS manifest or encrypted stream is not interchangeable with a raw media file.
3. Proxy signed media securely and faithfully pass `Range`, `If-Range`, upstream `206`/`416`, `Content-Range`, ETag and `Content-Type` headers. No fabricated byte offsets.
4. Correctly refresh expired short-lived signatures or upstream sessions, using source-specific APIs.
5. Deny arbitrary upstream URLs (SSRF risk), limit redirects, enforce allowlisted endpoints, and keep source auth server-side.
6. Fallback to decoded Ogg/Opus only where raw media cannot be safely delivered.

External JioSaavn, Gaana, Audiomack, Deezer or custom SoundCloud source plugins differ in their stream resolution. Until those exact implementations are reviewed, advertising universal native passthrough is incorrect.

## Related recommendations

Spotify: `sprec:seed_tracks=<id1,id2,...>`. JioSaavn: `jsrec:<identifier>`. YouTube: mix URL `watch?v=ID&list=RDID`. These queries are internal, never exported as imported playlists. The UI does not enable recommendations for any other source.

## Spotify / Apple metadata and mirrors

Search and track data remain attached to the metadata provider. The **music node's configured mirrors** decide audio resolution (e.g. YouTube). The web player does not substitute YouTube metadata for a Spotify or Apple Music track. Browser playback is still subject to the bridge's actual output format.
