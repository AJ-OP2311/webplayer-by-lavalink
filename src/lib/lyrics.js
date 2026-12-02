// LRC timestamps and browser media clock both use milliseconds here.
export function parseLrc(lrc) {
  const lines = [];
  const offset = Number(String(lrc).match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] || 0);
  for (const raw of String(lrc).split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[\d+:\d+(?:\.\d+)?\]/g, '').trim();
    for (const m of stamps) {
      const seconds = Number(m[2]);
      const t = Math.max(0, Math.round((Number(m[1]) * 60 + seconds) * 1000 + offset));
      if (seconds < 60 && Number.isFinite(t)) lines.push({ t, text });
    }
  }
  // Same timestamp can contain multiple vocal parts or translations.
  const merged = [];
  for (const line of lines.sort((a, b) => a.t - b.t)) {
    const previous = merged.at(-1);
    if (previous?.t === line.t) {
      if (line.text && !previous.text.split('\n').includes(line.text)) previous.text = [previous.text, line.text].filter(Boolean).join('\n');
    } else merged.push({ ...line });
  }
  return merged;
}

export function lineIndex(lines, pos) {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= pos) { ans = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  return ans;
}
