import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createLavalink, identifyLink, SOURCES} from '../server/lavalink.js';
import {createStream, youtubeIdFromTrack} from '../server/stream.js';

async function serve(fn,t) {
  const server=http.createServer(fn);
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  t.after(()=>server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

test('Eight search sources retain original track + encoded source; no YT match',async t=>{
  const calls=[];
  const enc=Buffer.from('source-test-track-encoding').toString('base64');
  const sourceUrl=await serve((req,res)=>{
    const q=new URL(req.url,'http://localhost').searchParams.get('identifier');
    calls.push(q);
    res.setHeader('Content-Type','application/json');
    if(req.url==='/v4/info') return res.end(JSON.stringify({version:{semver:'4.2.0'},sourceManagers:['youtube','spotify','audiomack']}));
    if(q?.includes('playlist')) return res.end(JSON.stringify({loadType:'playlist',data:{info:{name:'External'},tracks:[]}}));
    if(q?.includes('missing')) return res.end(JSON.stringify({loadType:'empty',data:[]}));
    res.end(JSON.stringify({loadType: q?.startsWith('http')?'track':'search',data:q?.startsWith('http')?sample():[sample()]}));
    function sample(){return {encoded:enc,info:{sourceName:'audiomack',title:'Original song',author:'Aira',identifier:'abc',length:188000,uri:'https://audiomack.com/airavelle/song/thoda-kam'}};}
  },t);
  const node=createLavalink({url:sourceUrl,password:'supersecret'});
  assert.equal((await node.health()).connected,true);
  for(const [source,config] of Object.entries(SOURCES)) {
    const v=await node.search(`a song ${source}`,source);
    assert.equal(v.kind,'search');
    assert.equal(v.tracks[0].source,'audiomack');
    assert.equal(v.tracks[0].encoded,enc);
    assert.equal(calls.at(-1),config.prefix+`a song ${source}`);
  }
  const single=await node.search('https://audiomack.com/airavelle/song/thoda-kam','youtube');
  assert.equal(single.kind,'track');
  assert.equal(single.tracks[0].encoded,enc);
  const older=await node.resolveTrack('https://audiomack.com/airavelle/song/thoda-kam');
  assert.equal(older.encoded,enc);
  const list=await node.search('https://open.spotify.com/playlist/123','spotify');
  assert.equal(list.kind,'error');
  assert.equal(calls.at(-1),'https://audiomack.com/airavelle/song/thoda-kam');
  const empty=await node.search('missing','audiomack');
  assert.equal(empty.tracks.length,0);
});

test('Track-only external URLs; user-created playlists are not affected',()=>{
  const good=[
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123',
    'https://open.spotify.com/track/1234',
    'https://www.deezer.com/track/1234',
    'https://www.jiosaavn.com/song/name/123',
    'https://gaana.com/song/test-song',
    'https://soundcloud.com/artist/song-name',
    'https://audiomack.com/airavelle/song/thoda-kam'
  ];
  for(const v of good) assert.ok(identifyLink(v).url, v);
  assert.ok(!identifyLink(good[0]).url.includes('list='));
  const blocked=[
    'https://open.spotify.com/playlist/123',
    'https://www.youtube.com/playlist?list=PL123',
    'https://www.deezer.com/album/123',
    'https://audiomack.com/airavelle/album/test',
    'https://soundcloud.com/artist/sets/coll',
    'https://open.spotify.com/artist/123',
    'http://127.0.0.1/secret'
  ];
  for(const v of blocked) assert.ok(identifyLink(v).error,v);
});

