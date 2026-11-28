import type { searchIndia } from '../data/geocode';
import type { Location } from '../types';
import { placeCandidates } from './places';

type Geocode = typeof searchIndia;

export const label = (l: Location): string => (l.state ? `${l.city}, ${l.state}` : l.city);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
// Matches the geocoder's own cap; candidate chips such as "Delhi, National Capital Territory of Delhi" are long.
const MAX_PLACE_CHARS = 80;

// A candidate chip reads "City, State" and selects that exact place; plain text is a name search.
export async function findPlace(
  geocode: Geocode,
  text: string,
  exactOnly: boolean,
): Promise<Location[]> {
  const found = await geocode(text.split(',')[0]?.trim() ?? '');
  const chip = found.filter((l) => same(label(l), text));
  if (chip.length > 0) return chip.slice(0, 1);
  const name = text.split(',')[0] ?? '';
  const exact = found.filter((l) => same(l.city, name));
  // The geocoder ranks by size, so "Delhi" means the capital, not a village of the same name.
  // Someone who meant the other one can say "Delhi, Madhya Pradesh".
  if (exact.length > 0 || exactOnly) return exact.slice(0, 1);
  return found;
}

// What to look up as a place: named places in a sentence, plus the whole text when it is a bare
// name or a "City, State" chip. The flag means only an exact city-name match counts.
function placeQueries(text: string, question: boolean, hasQuick: boolean): [string, boolean][] {
  const words = text.split(/\s+/).length;
  const labelLike =
    text.includes(',') && (text.split(',')[0] ?? '').trim().split(/\s+/).length <= 3;
  const bare =
    !question && text.length <= MAX_PLACE_CHARS && ((words <= 3 && !hasQuick) || labelLike);
  const tries = placeCandidates(text).map((c): [string, boolean] => [c, true]);
  if (bare) tries.splice(labelLike ? 0 : tries.length, 0, [text, false]);
  return tries;
}

// First query with a hit wins; a network failure is reported, not thrown.
async function searchPlaces(
  geocode: Geocode,
  tries: [string, boolean][],
  exact: boolean,
): Promise<{ found: Location[]; failed: boolean }> {
  try {
    for (const [query, exactOnly] of tries) {
      const found = await findPlace(geocode, query, exactOnly || exact);
      if (found.length > 0) return { found, failed: false };
    }
    return { found: [], failed: false };
  } catch {
    return { found: [], failed: true };
  }
}

export type PlaceOutcome =
  | { kind: 'none' } // nothing to look up, or nothing found alongside other details
  | { kind: 'same' } // the city already set
  | { kind: 'switch'; location: Location }
  | { kind: 'choose'; candidates: Location[] }
  | { kind: 'missing' } // a city is set and the text named no other one
  | { kind: 'notFound' } // no city yet and nothing matched
  | { kind: 'failed' }; // no city yet and the lookup failed

// With a city already set, only an exact city-name hit switches it; anything else is chat.
export async function resolvePlace(
  geocode: Geocode,
  text: string,
  current: Location | undefined,
  o: { question: boolean; hasQuick: boolean },
): Promise<PlaceOutcome> {
  const tries = placeQueries(text, o.question, o.hasQuick);
  if (tries.length === 0 && (o.hasQuick || !current)) return { kind: 'none' };
  const { found, failed } = await searchPlaces(geocode, tries, current !== undefined);
  const [first] = found;
  if (current) {
    if (found.some((l) => l.lat === current.lat && l.lon === current.lon)) return { kind: 'same' };
    if (found.length > 1) return { kind: 'choose', candidates: found };
    return first ? { kind: 'switch', location: first } : { kind: 'missing' };
  }
  if (failed) return { kind: 'failed' };
  if (found.length > 1) return { kind: 'choose', candidates: found };
  if (first) return { kind: 'switch', location: first };
  return o.hasQuick ? { kind: 'none' } : { kind: 'notFound' };
}
