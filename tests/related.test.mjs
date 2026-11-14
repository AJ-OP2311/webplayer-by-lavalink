import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLavalink, identifyLink, SOURCES } from '../server/lavalink.js';

const make = (source, id, title='Sample track') => ({ encoded: 'abc123', info: { sourceName: source, identifier: id, title, author: 'Example artist', length: 191000, uri: `https://music.example/track/${id}`, artworkUrl: 'https://example.com/cover.jpg' } });

async function withMock(callback) {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(new URL(url).searchParams.get('identifier'));
    const value = String(calls.at(-1) || '');
    if (value.startsWith('https://www.youtube.com/watch?v=')) return { ok: true, json: async () => ({ loadType:'playlist', data:{ info: { name:'Mix' }, tracks:[make('youtube','XZXZXZXZXZX','Song A'), make('youtube','BBBBBBBBBBB','Song B')] } }) };
    return { ok: true, json: async () => ({ loadType: 'search', data: [ make(value.startsWith('jsrec:') ? 'jiosaavn' : 'spotify', 'recommended123', 'Other song') ] }) };
  };
  try { await callback(createLavalink({ url:'http://127.0.0.1:2333',password:'x' }), calls); }
  finally { globalThis.fetch = previous; }
}

test('Spotify related uses configured recommendation source and preserves Spotify metadata', async () => withMock(async (node, calls) => {
  const out = await node.related({source:'spotify',identifier:'0eG08cBeKk0mzykKjw4hcQ'},[{source:'spotify',identifier:'6I5zXzSDByTEmYZ7ePVQeB'}]);
  assert.equal(out.supported,true);
  assert.equal(out.tracks[0].source,'spotify');
  assert.match(calls[0],/^sprec:seed_tracks=/);
  assert.equal(out.tracks[0].title,'Other song');
}));

test('JioSaavn related uses jsrec without YouTube matching', async () => withMock(async (node, calls) => {
  const out = await node.related({source:'jiosaavn',identifier:'abc_123'});
  assert.equal(calls[0],'jsrec:abc_123');
  assert.equal(out.tracks[0].source,'jiosaavn');
}));

test('YouTube RD mix is internal-only and never imports a playlist through search', async () => withMock(async (node,calls) => {
  const out = await node.related({source:'youtube',identifier:'dQw4w9WgXcQ'});
  assert.equal(calls[0], 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ');
  assert.equal(out.tracks.length,2);
  const blocked = identifyLink('https://www.youtube.com/playlist?list=PLabc');
  assert.match(blocked.error,/playlist/i);
}));

test('Other platforms show no related recommendations and make no network request', async () => withMock(async (node,calls) => {
  for (const source of ['deezer','audiomack','gaana','apple','soundcloud']) {
    const out = await node.related({source,identifier:'abc'});
    assert.equal(out.supported,false);
    assert.deepEqual(out.tracks,[]);
  }
  assert.equal(calls.length,0);
}));

test('All eight search prefixes are configured', () => {
  assert.deepEqual(Object.keys(SOURCES).sort(), ['apple','audiomack','deezer','gaana','jiosaavn','soundcloud','spotify','youtube'].sort());
  assert.equal(SOURCES.youtube.prefix,'ytsearch:');
});
