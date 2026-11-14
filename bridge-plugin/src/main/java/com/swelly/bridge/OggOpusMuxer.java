package com.swelly.bridge;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ThreadLocalRandom;

/** Minimal standards-based Ogg packetizer for Lavaplayer's 20 ms Opus frames. */
public final class OggOpusMuxer {
    private final OutputStream out;
    private final int serial = ThreadLocalRandom.current().nextInt();
    private int sequence = 0;
    private long samples = 0;
    private int bufferedFrames = 0;
    private byte[] pendingOpus = null;

    public OggOpusMuxer(OutputStream out) throws IOException {
        this.out = out;
        ByteArrayOutputStream head = new ByteArrayOutputStream();
        head.write("OpusHead".getBytes(StandardCharsets.US_ASCII));
        head.write(1); // version
        head.write(2); // stereo (Lavalink's normal output)
        head.write(0x38); head.write(0x01); // 312 preskip samples, LE
        writeLE(head, 48_000, 4);
        writeLE(head, 0, 2); // output gain
        head.write(0); // channel mapping family 0
        page(head.toByteArray(), 0, 2);

        ByteArrayOutputStream tags = new ByteArrayOutputStream();
        tags.write("OpusTags".getBytes(StandardCharsets.US_ASCII));
        byte[] vendor = "SWELLY STUDIO".getBytes(StandardCharsets.UTF_8);
        writeLE(tags, vendor.length, 4); tags.write(vendor);
        writeLE(tags, 0, 4); // zero comments
        page(tags.toByteArray(), 0, 0);
        out.flush(); // Send Ogg headers before the first decoded frame.
    }

    public void frame(byte[] opus) throws IOException {
        if (opus == null || opus.length == 0) return;
        // Hold one Opus packet so the real final packet can carry the EOS flag.
        // A separate empty EOS packet is invalid and breaks some decoders.
        if (pendingOpus != null) emit(pendingOpus, 0);
        pendingOpus = opus;
    }

    private void emit(byte[] opus, int headerType) throws IOException {
        // Lavalink outputs 20-ms stereo Opus frames at 48 kHz.
        samples += 960;
        page(opus, samples, headerType);
        if (++bufferedFrames >= 4 || (headerType & 4) != 0) {
            out.flush();
            bufferedFrames = 0;
        }
    }

    public void finish() throws IOException {
        if (pendingOpus != null) {
            emit(pendingOpus, 4); // EOS on final actual Opus packet
            pendingOpus = null;
        }
        out.flush();
    }

    private void page(byte[] payload, long granule, int type) throws IOException {
        int segments = payload.length / 255 + 1;
        if (segments > 255) throw new IOException("Opus packet exceeds Ogg page capacity");
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        b.write('O'); b.write('g'); b.write('g'); b.write('S');
        b.write(0); b.write(type);
        writeLE(b, granule, 8);
        writeLE(b, serial, 4);
        writeLE(b, sequence++, 4);
        writeLE(b, 0, 4); // CRC placeholder
        b.write(segments);
        int remaining = payload.length;
        for (int i = 0; i < segments; i++) {
            int lacing = Math.min(remaining, 255);
            b.write(lacing); remaining -= lacing;
        }
        b.write(payload);
        byte[] page = b.toByteArray();
        int crc = 0;
        for (byte a : page) {
            crc ^= (a & 0xFF) << 24;
            for (int i = 0; i < 8; i++) crc = (crc & 0x80000000) != 0
                ? (crc << 1) ^ 0x04C11DB7 : (crc << 1);
        }
        for (int i = 0; i < 4; i++) page[22 + i] = (byte) (crc >>> (i * 8));
        out.write(page);
    }

    private static void writeLE(OutputStream out, long value, int count) throws IOException {
        for (int i = 0; i < count; i++) out.write((int) (value >>> (8 * i)) & 255);
    }
}
