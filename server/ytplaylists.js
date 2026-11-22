const text = v => v?.simpleText || v?.runs?.map(r => r.text).join('') || v?.content || '';
const fixUrl = u => (u && u.startsWith('//') ? 'https:' + u : u || '');

function fromRenderer(r) {
  const thumbs = r.thumbnails?.[0]?.thumbnails || [];
  return {
    id: r.playlistId, title: text(r.title), author: text(r.shortBylineText),
    count: String(r.videoCount || '').replace(/\D/g, ''), image: fixUrl(thumbs.at(-1)?.url)
  };
}
function fromLockup(l) {
  const meta = l.metadata?.lockupMetadataViewModel;
  const rows = meta?.metadata?.contentMetadataViewModel?.metadataRows || [];
  const count = JSON.stringify(l).match(/"text":"([\d,]+) (?:videos?|songs?)"/)?.[1] || '';
  return {
    id: l.contentId, title: meta?.title?.content || '',
    author: rows[0]?.metadataParts?.[0]?.text?.content || '',
    count: count.replace(/\D/g, ''),
    image: fixUrl(l.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.image?.sources?.[0]?.url)
  };
}
function walk(node, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach(n => walk(n, out)); return; }
  if (node.playlistRenderer) out.push(fromRenderer(node.playlistRenderer));
  if (node.lockupViewModel?.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST') out.push(fromLockup(node.lockupViewModel));
  for (const v of Object.values(node)) walk(v, out);
}

export async function searchYoutubePlaylists(query) {
  const res = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US,en;q=0.9' },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'en', gl: 'IN' } },
      query, params: 'EgIQAw=='            // filter = Playlists only
    }),
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error(`YouTube search HTTP ${res.status}`);
  const found = []; walk(await res.json(), found);
  const seen = new Set();
  return found
    .filter(p => /^[\w-]{10,64}$/.test(p.id || '') && !p.id.startsWith('RD') && p.title && !seen.has(p.id) && seen.add(p.id))
    .slice(0, 12);
}