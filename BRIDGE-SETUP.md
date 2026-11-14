# Swelly Browser Bridge — current plugin compatibility

The `bridge-plugin/` folder includes the v2.0 source used by prior Swelly Studio builds. If `swelly-browser-bridge-2.0.0.jar` is already installed and functional, **do not replace or rebuild it merely for the v3 UI**.

If installing on a new node, from Windows CMD with JDK 17+ and Gradle installed:

```bat
cd bridge-plugin
gradle clean build
```

Install the generated JAR from `build\libs\` into the music node's `plugins` directory and restart the node. Avoid installing two versions of the same bridge at once.

Expected routes:

- `POST /swelly/stream` with JSON `{ "encoded": "<track encoded data>", "startMs": 0 }` authenticated using the music node password. Source-specific decoded output is Ogg/Opus.
- `GET /youtube/stream/{videoId}` from `youtube-source` (YouTube playback).

A `GET /swelly/stream` may respond HTTP 405 Method Not Allowed, because it accepts POST. A POST with empty encoded data should respond 400. Neither alone verifies actual playback. Validate real source tracks in the browser.

`node server/index.js` is the web application's Node backend, **not** a Lavalink plugin. Music node credentials belong in backend-only `config.json`.
