// Where you were in each chat you left scrolled up: the message at the top, and how far down it sat.
const KEY = 'practice-chat:places';
let cache = null;

function load() {
  if (cache) return cache;
  cache = new Map();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [id, p] of Object.entries(raw)) if (typeof p?.id === 'string' && Number.isFinite(p.dy)) cache.set(id, { id: p.id, dy: p.dy });
    }
  } catch { /* unreadable: start with none */ }
  return cache;
}
function persist() {
  try {
    if (cache.size) localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(cache)));
    else localStorage.removeItem(KEY);
  } catch { /* storage full or blocked */ }
}

export const getPlace = (convId) => load().get(convId) ?? null;

/** place: { id, dy }, or null when the chat was left at its newest message. */
export function setPlace(convId, place) {
  const places = load();
  if (place) places.set(convId, { id: place.id, dy: Math.round(place.dy) });
  else if (!places.delete(convId)) return;
  persist();
}
export function clearPlaces() {
  cache = new Map();
  persist();
}
