import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLrc, lineIndex } from '../src/lib/lyrics.js';
import { createLyricsService } from '../server/lyrics.js';

const sample = { trackName: 'Sample song', artistName: 'Sample artist', duration: 180, syncedLyrics: '[00:01.50] First\n[00:05.00] Second\n[00:08.00]' };
const response = (body, status = 200) => ({ ok: status === 200, status, json: async () => body });

test('LRC handles fractions, repeated timestamps, metadata, blank instrumental gaps and Unicode', () => {
  assert.deepEqual(parseLrc('[ar:artist]\r\n[00:10.25][00:20.5] नमस्ते\r\n[00:01.01] First\n[00:10.25] Second voice\n[00:30.0]\n[00:65.00] Invalid'), [
    { t: 1010, text: 'First' }, { t: 10250, text: 'नमस्ते\nSecond voice' }, { t: 20500, text: 'नमस्ते' }, { t: 30000, text: '' }
  ]);
});
test('Active line tracks actual time, including forward/backward seek, exact boundaries and intro', () => {
  const lines = parseLrc(sample.syncedLyrics);
  for (const [pos, index] of [[0,-1],[1499,-1],[1500,0],[4999,0],[5000,1],[8000,2],[10000,2],[1000,-1],[2000,0]]) assert.equal(lineIndex(lines, pos), index);
  assert.equal(lineIndex([], 2000), -1);
});
test('Exact lookup uses browser track duration in seconds, cleans video suffix and caches concurrent requests', async () => {
  const calls = [];
  const find = createLyricsService({ fetchImpl: async url => { calls.push(new URL(url)); return response(sample); } });
  const track = { title: 'Sample song (Official Video) [4K]', artist: 'Sample artist - Topic', duration: 180 };
  const results = await Promise.all([find(track), find(track)]);
  assert.equal(results[0].kind, 'synced'); assert.deepEqual(results[0], results[1]);
  assert.equal(calls.length, 1); assert.equal(calls[0].searchParams.get('duration'), '180');
  assert.equal(calls[0].searchParams.get('track_name'), 'Sample song'); assert.equal(calls[0].searchParams.get('artist_name'), 'Sample artist');
  await find(track); assert.equal(calls.length, 1);
});
test('Artist - Song fallback and search reject wrong titles, artists and versions outside 5 seconds', async () => {
  const find = createLyricsService({ fetchImpl: async url => {
    if (url.includes('/get?')) return response(null, 404);
    return response([{ ...sample, trackName: 'Other song' }, { ...sample, artistName: 'Unrelated' }, { ...sample, duration: 190 }, { ...sample, duration: 183 }]);
  } });
  const result = await find({ title: 'Sample artist - Sample song (Official Audio)', artist: 'Record label', duration: 180 });
  assert.equal(result.kind, 'synced'); assert.equal(result.artist, 'Sample artist');
});
test('Wrong duration exact match is discarded and unrelated search returns missing', async () => {
  const find = createLyricsService({ fetchImpl: async url => url.includes('/get?') ? response({ ...sample, duration: 193 }) : response([{ ...sample, trackName: 'Other song' }]) });
  assert.equal((await find({ title: sample.trackName, artist: sample.artistName, duration: 180 })).kind, 'missing');
});
test('Plain lyrics, instrumental and live streams are not presented as timed lyrics', async () => {
  const plain = { ...sample, syncedLyrics: null, plainLyrics: 'Example text' };
  for (const [row, kind] of [[plain, 'plain'], [{...plain, instrumental:true}, 'instrumental']]) {
    const find = createLyricsService({ fetchImpl: async url => response(url.includes('/get?') ? row : [row]) });
    assert.equal((await find({ title: sample.trackName, artist: sample.artistName, duration: 180 })).kind, kind);
  }
  const find = createLyricsService({ fetchImpl: () => { throw new Error('Should not call provider'); } });
  assert.equal((await find({ title: 'Live', isStream: true })).kind, 'missing');
});
test('Provider failures are not cached as missing and a retry can recover', async () => {
  let fail = true;
  const find = createLyricsService({ fetchImpl: async () => fail ? response(null, 503) : response(sample) });
  const track = { title: sample.trackName, artist: sample.artistName, duration: 180 };
  await assert.rejects(find(track), /503/); fail = false;
  assert.equal((await find(track)).kind, 'synced');
});
