const origin = (import.meta.env.VITE_API_BASE || '').replace(/\/+$/, '');
export async function api(path, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeout ?? 45000);
  try {
    const response = await fetch(origin + path, {
      ...options,
      signal: options.signal || controller.signal,
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (HTTP ${response.status})`);
    return data;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('The request timed out. Try again.');
    if (error instanceof TypeError) throw new Error('Cannot connect to the music service. Check your network or API configuration.');
    throw error;
  } finally { clearTimeout(timeout); }
}
export function streamURL(path) { return origin + path; }
