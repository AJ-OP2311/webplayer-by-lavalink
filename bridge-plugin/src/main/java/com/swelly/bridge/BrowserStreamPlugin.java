package com.swelly.bridge;

import com.sedmelluq.discord.lavaplayer.player.AudioPlayer;
import com.sedmelluq.discord.lavaplayer.player.AudioPlayerManager;
import com.sedmelluq.discord.lavaplayer.player.event.AudioEventAdapter;
import com.sedmelluq.discord.lavaplayer.tools.FriendlyException;
import com.sedmelluq.discord.lavaplayer.tools.io.MessageInput;
import com.sedmelluq.discord.lavaplayer.track.AudioTrack;
import com.sedmelluq.discord.lavaplayer.track.AudioTrackEndReason;
import com.sedmelluq.discord.lavaplayer.track.playback.AudioFrame;
import dev.arbjerg.lavalink.api.AudioPlayerManagerConfiguration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Reuses the *existing* configured source managers and encoded tracks.
 * No YouTube search, client override, proxy scrape, or separate resolver.
 * Packages Lavalink's managed Opus output frames as browser-playable Ogg/Opus.
 * Source metadata is not a guaranteed file/codec URL. This is a media-timeline
 * seekable streaming fallback, not original-byte passthrough or lossless FLAC.
 * The node's normal Authorization middleware protects this route.
 */
@Service
@RestController
public final class BrowserStreamPlugin implements AudioPlayerManagerConfiguration {
    private volatile AudioPlayerManager manager;
    @Value("${lavalink.server.password:}")
    private String serverPassword;
    private final Semaphore slots = new Semaphore(4, true); // configurable capacity planned; protect node

    @Override
    public AudioPlayerManager configure(AudioPlayerManager current) {
        manager = current;
        return current;
    }

    public record StreamRequest(String encoded, Long startMs) { }

    @PostMapping(path = "/swelly/stream", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<StreamingResponseBody> stream(
        @RequestHeader(value = "Authorization", required = false) String authorization,
        @RequestBody StreamRequest request) {
        // Custom plugin routes must not assume the core REST filter covers them.
        // Require the configured server password explicitly, even on public nodes.
        if (serverPassword == null || serverPassword.isBlank())
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Server password is not configured");
        if (authorization == null || !MessageDigest.isEqual(
            authorization.getBytes(StandardCharsets.UTF_8),
            serverPassword.getBytes(StandardCharsets.UTF_8)))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid music node authorization");
        AudioPlayerManager m = manager;
        if (m == null) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Audio manager is not ready");
        String code = request == null ? null : request.encoded();
        if (code == null || code.length() < 8 || code.length() > 26000)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Missing or invalid encoded track");
        long startMs = request == null || request.startMs() == null ? 0 : request.startMs();
        if (startMs < 0 || startMs > 24L * 60L * 60L * 1000L)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid seek timestamp");
        if (!slots.tryAcquire()) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many active streams");

        final AudioTrack track;
        try {
            track = m.decodeTrack(new MessageInput(new ByteArrayInputStream(Base64.getDecoder().decode(code)))).decodedTrack;
            if (track == null) throw new IllegalArgumentException("Track source manager not available on this node");
            if (startMs > 0 && !track.isSeekable())
                throw new ResponseStatusException(HttpStatus.CONFLICT, "This original track cannot be seeked");
            if (startMs > 0 && track.getDuration() > 0 && startMs >= track.getDuration())
                throw new ResponseStatusException(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE, "Seek is beyond track duration");
        } catch (ResponseStatusException ex) {
            slots.release();
            throw ex;
        } catch (Exception ex) {
            slots.release();
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Unable to decode original audio track", ex);
        }

        StreamingResponseBody body = out -> {
            AudioPlayer player = m.createPlayer();
            AtomicBoolean done = new AtomicBoolean(false);
            AtomicBoolean failed = new AtomicBoolean(false);
            player.addListener(new AudioEventAdapter() {
                @Override public void onTrackEnd(AudioPlayer p, AudioTrack t, AudioTrackEndReason reason) { done.set(true); }
                @Override public void onTrackException(AudioPlayer p, AudioTrack t, FriendlyException error) { failed.set(true); done.set(true); }
            });
            try {
                // LavaPlayer's source manager performs a real media-timeline seek.
                // No byte-offset guessing and no full-song prebuffer.
                if (startMs > 0) track.setPosition(startMs);
                player.playTrack(track);
                OggOpusMuxer mux = new OggOpusMuxer(out);
                long idleSince = System.nanoTime();
                long deadline = System.nanoTime() + TimeUnit.HOURS.toNanos(2);
                while (!Thread.currentThread().isInterrupted() && System.nanoTime() < deadline) {
                    AudioFrame frame = player.provide();
                    if (frame != null) {
                        mux.frame(frame.getData());
                        idleSince = System.nanoTime();
                    } else if (done.get()) break;
                    else {
                        if (System.nanoTime() - idleSince > TimeUnit.SECONDS.toNanos(35))
                            throw new IOException("Source stalled while preparing browser audio");
                        try { Thread.sleep(15); }
                        catch (InterruptedException ex) { Thread.currentThread().interrupt(); throw new IOException("Stream interrupted", ex); }
                    }
                }
                if (failed.get()) throw new IOException("Original source failed to decode audio");
                mux.finish();
            } finally {
                player.stopTrack();
                player.destroy();
                slots.release();
            }
        };
        return ResponseEntity.ok()
            .header(HttpHeaders.CACHE_CONTROL, "no-store")
            .header("X-Accel-Buffering", "no")
            .contentType(MediaType.parseMediaType("audio/ogg; codecs=opus"))
            .body(body);
    }
}
