/**
 * OSRM Table service client. Returns road distances (metres) from one origin to many
 * destinations, or null on ANY failure (timeout, HTTP error, unroutable pair) so the caller can
 * fall back to straight-line distance, as the paper requires when OSRM fails or the phone is
 * offline. Never throws.
 */
const USER_AGENT = 'BiliRoute-Thesis-App/1.0';

async function tableDistances({ baseUrl, profile, origin, destinations, timeoutMs = 5000 }) {
  if (!baseUrl || destinations.length === 0) return null;
  const coords = [origin, ...destinations].map((p) => `${p.lng},${p.lat}`).join(';');
  const url = `${baseUrl.replace(/\/$/, '')}/table/v1/${profile}/${coords}?sources=0&annotations=distance`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: controller.signal });
    if (!res.ok) return null;
    const body = await res.json();
    if (body.code !== 'Ok' || !Array.isArray(body.distances) || !Array.isArray(body.distances[0])) return null;
    const row = body.distances[0].slice(1); // drop the origin→origin 0
    if (row.length !== destinations.length || row.some((d) => typeof d !== 'number')) return null;
    return row;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { tableDistances };
