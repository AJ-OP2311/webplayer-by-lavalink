import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createStream } from '../server/stream.js';

const encoded = Buffer.from('original-source-specific-track').toString('base64');
const data = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(148_000, 37)]);

async function serve(fn, t) {
  const server = http.createServer(fn);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.closeAllConnections?.());
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}
async function harness(t, upstream, track, options = {}) {
  const stream = createStream({url: upstream, password: 'example-secret'}, options);
  t.after(() => stream.dispose());
  const base = await serve((req, res) => {
    const u = new URL(req.url, 'http://local');
    stream.pipe(u.pathname.slice(1), req, res, u.searchParams.get('startMs') || '0');
  }, t);
  return { stream, base, track };
}

test('Direct source caches once and local HTTP Range handles ALL subsequent seeks', async t => {
  const calls = [];
  const upstream = await serve(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    calls.push({method: req.method, path: req.url, auth: req.headers.authorization, payload: JSON.parse(body)});
    res.writeHead(200, {'Content-Type': 'audio/ogg; codecs=opus'});
    res.end(data);
  }, t);
  const {stream, base} = await harness(t, upstream, {source:'jiosaavn', encoded, duration:250});
  const first = await stream.prepare({source:'jiosaavn', encoded, duration:250});
  assert.equal(first.seekMode, 'browser');
  assert.equal(first.ext, 'ogg');
  assert.equal(first.size, data.length);
  const token = first.streamUrl.split('/').pop();
  const url = `${base}/${token}`;
  const full = await fetch(url);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('accept-ranges'), 'bytes');
  assert.equal(full.headers.get('content-length'), String(data.length));
  assert.deepEqual(Buffer.from(await full.arrayBuffer()), data);

  const ranges = [
    ['bytes=0-19', data.subarray(0,20), 'bytes 0-19/'+data.length],
    ['bytes=110-150', data.subarray(110,151), 'bytes 110-150/'+data.length],
    ['bytes=40000-', data.subarray(40000), 'bytes 40000-'+(data.length-1)+'/'+data.length],
    ['bytes=-64', data.subarray(-64), 'bytes '+(data.length-64)+'-'+(data.length-1)+'/'+data.length],
  ];
  for (const [range, expected, contentRange] of ranges) {
    const r = await fetch(url, { headers: { Range: range }});
    assert.equal(r.status, 206);
    assert.equal(r.headers.get('content-range'), contentRange);
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), expected);
  }
  const head = await fetch(url, {method:'HEAD', headers:{Range:'bytes=20-40'}});
  assert.equal(head.status, 206);
  assert.equal(head.headers.get('content-length'), '21');
  const bad = await fetch(url, {headers:{Range:`bytes=${data.length}-`}});
  assert.equal(bad.status, 416);
  assert.equal(bad.headers.get('content-range'), `bytes */${data.length}`);
  const malformed = await fetch(url, {headers:{Range:'bytes=0-10,20-30'}});
  assert.equal(malformed.status, 416);
  const second = await stream.prepare({source:'jiosaavn', encoded, duration:250});
  assert.equal(second.cacheState, 'ready');
  assert.equal(calls.length, 1, 'cache hit and all Range seeks must not call the source node again');
  assert.deepEqual(calls[0], {method:'POST',path:'/swelly/stream',auth:'example-secret',payload:{encoded,startMs:0}});
  assert.equal(stream._stats().nodeRequestsOnSeek, 0);
});

test('YouTube uses its existing native endpoint only once; Range seeking remains local', async t => {
  const calls = [];
  const upstream = await serve((req,res) => {
    calls.push(`${req.method} ${req.url}`);
    res.writeHead(200, {'Content-Type':'audio/webm'});
    res.end(Buffer.concat([Buffer.from([0x1a,0x45,0xdf,0xa3]), Buffer.alloc(10000)]));
  }, t);
  const {stream,base} = await harness(t, upstream);
  const result = await stream.prepare({source:'youtube', identifier:'dQw4w9WgXcQ', duration:210});
  const token = result.streamUrl.split('/').pop();
  const url = `${base}/${token}`;
  assert.equal((await fetch(url, {headers:{Range:'bytes=300-600'}})).status, 206);
  assert.equal((await fetch(url, {headers:{Range:'bytes=700-900'}})).status, 206);
  assert.deepEqual(calls, ['GET /youtube/stream/dQw4w9WgXcQ']);
  assert.equal(result.ext, 'webm');
});

test('Concurrent duplicate song preparations share one upstream request', async t => {
  let calls = 0;
  const upstream = await serve(async(_req,res) => {
    calls++;
    res.writeHead(200, {'Content-Type':'audio/ogg; codecs=opus'});
    res.write('OggS');
    await new Promise(r => setTimeout(r, 40));
    res.end(Buffer.alloc(400));
  }, t);
  const {stream} = await harness(t,upstream);
  const track = {source:'audiomack', encoded, duration:190};
  const [a,b] = await Promise.all([stream.prepare(track), stream.prepare(track)]);
  assert.notEqual(a.streamUrl,b.streamUrl);
  assert.equal(calls,1);
});

test('Invalid media, node errors and live streams fail cleanly; no hidden YouTube mirror', async t => {
  const calls=[];
  const upstream = await serve((req,res) => {
    calls.push(req.url);
    res.writeHead(404, {'Content-Type':'application/json'});res.end('{"error":"no plugin"}');
  },t);
  const {stream} = await harness(t,upstream);
  await assert.rejects(stream.prepare({source:'deezer', encoded}),/HTTP 404/);
  assert.deepEqual(calls,['/swelly/stream']);
  await assert.rejects(stream.prepare({source:'jiosaavn', isStream:true, encoded}),/Live streams/);
  await assert.rejects(stream.prepare({source:'jiosaavn', duration:30}),/encoded track missing/);
});

test('Byte range If-Range ETag mismatch sends full response; seek timestamp is rejected',async t=>{
  const upstream=await serve((_req,res)=>{res.writeHead(200, {'Content-Type':'audio/ogg'});res.end(data)},t);
  const {stream,base}=await harness(t,upstream);
  const {streamUrl}=await stream.prepare({source:'soundcloud',encoded});
  const url=base+'/'+streamUrl.split('/').pop();
  const mismatch=await fetch(url,{headers:{Range:'bytes=10-20','If-Range':'"wrong"'}});
  assert.equal(mismatch.status,200);
  assert.equal((await mismatch.arrayBuffer()).byteLength,data.length);
  const seek=await fetch(url+'?startMs=90000');
  assert.equal(seek.status,400);
});
