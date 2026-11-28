import type { searchIndia } from '../data/geocode';
import type { Location } from '../types';
import { placeCandidates } from './places';

// An area must sit this close to the chosen city to count as part of it (Delhi NCR spans about 50 km).
const MAX_AREA_KM = 45;

function km(a: Location, b: Location): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// "Dwarka" inside Delhi resolves to Dwarka, Delhi, not Dwarka in Gujarat: the nearest match to the city wins.
export async function findArea(
  geocode: typeof searchIndia,
  text: string,
  city: Location,
): Promise<Location | null> {
  const found = await geocode(text);
  const near = found
    .map((l) => ({ l, d: km(city, l) }))
    .filter((x) => x.d <= MAX_AREA_KM)
    .sort((x, y) => x.d - y.d);
  const hit = near[0]?.l;
  if (!hit || hit.city.toLowerCase() === city.city.toLowerCase()) return null;
  return { ...city, area: hit.city, lat: hit.lat, lon: hit.lon };
}

// The reply to "which part of the city?": the skip chip, an area found near the city, or nothing.
// `tried` says a lookup ran and missed, so the reply can admit it.
export async function answerArea(
  geocode: typeof searchIndia,
  text: string,
  city: Location,
  o: { skip: boolean; search: boolean; hasQuick: boolean },
): Promise<{ location?: Location; key?: 'ack.area' | 'ack.areaSkip'; tried: boolean }> {
  if (o.skip) return { location: { ...city, area: '' }, key: 'ack.areaSkip', tried: false };
  if (!o.search) return { tried: false };
  const short = text.split(/\s+/).length <= 4 && !o.hasQuick;
  const queries = [...(short ? [text] : []), ...placeCandidates(text)];
  for (const q of queries) {
    const hit = await findArea(geocode, q, city).catch(() => null);
    if (hit) return { location: hit, key: 'ack.area', tried: true };
  }
  return { tried: queries.length > 0 };
}

// "Dwarka, Delhi" once an area is known, else just the city.
export const placeName = (l: Location): string => (l.area ? `${l.area}, ${l.city}` : l.city);

const GREETING =
  /^(hi+|hello+|hey+|hiya|yo|namaste|namaskar|good (morning|afternoon|evening)|नमस्ते|नमस्कार|हेलो|हाय)\b/i;
// A greeting on its own ("hi there", "hello Saans"), not "hi, I live in Pune".
export const isGreeting = (text: string): boolean =>
  GREETING.test(text.trim()) && text.trim().split(/\s+/).length <= 4 && !text.includes(',');
