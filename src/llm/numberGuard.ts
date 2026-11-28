import type { AssistantTurn, Profile } from '../types';
import { extractNumbers, spellOut, toAscii } from './numberWords';

export { extractNumbers };

function addNumber(set: Set<number>, n: number | null | undefined) {
  if (n === null || n === undefined) return;
  set.add(n);
  set.add(Math.round(n));
  set.add(Math.round(n * 10) / 10);
}

function addHour(set: Set<number>, h: number) {
  set.add(h);
  set.add(h % 12 === 0 ? 12 : h % 12);
}

const IST_OFFSET_MS = 330 * 60_000;

// Date and time parts of a reading's timestamps, as an Indian reader sees them (IST).
function addTimestamp(set: Set<number>, iso: string) {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return;
  const d = new Date(ms + IST_OFFSET_MS);
  [d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear(), d.getUTCMinutes()].forEach((n) =>
    set.add(n),
  );
  addHour(set, d.getUTCHours());
}

// Numbers the screen itself shows (this turn's tool and engine output), numbers the user typed
// in the conversation window, timestamp parts and 0 to 10. Scale ranges and band boundaries are not allowed. Nothing the model wrote into the
// profile counts: that would let a value it invented be repeated next turn.
export function allowedNumbers(
  turn: Partial<AssistantTurn>,
  extra: number[] | Profile = [],
): Set<number> {
  // A Profile is accepted for older callers and deliberately ignored.
  const userNumbers = Array.isArray(extra) ? extra : [];
  const set = new Set<number>();
  for (let n = 0; n <= 10; n++) set.add(n);
  userNumbers.forEach((n) => addNumber(set, n));
  const { air, forecast, plan } = turn;
  if (air) [air.observedAt, air.fetchedAt].forEach((iso) => addTimestamp(set, iso));
  if (air) [air.aqi, air.pm25, air.pm10].forEach((n) => addNumber(set, n));
  forecast?.hours.forEach((h) => {
    addNumber(set, h.pm25);
    addHour(set, Number(h.time.slice(11, 13)));
  });
  for (const block of plan?.lowEmissionRoutine ?? []) {
    for (const item of block.items) {
      addHour(set, item.startHour);
      Object.values(item.params).forEach((v) => typeof v === 'number' && addHour(set, v));
    }
  }
  for (const s of plan?.sustainableSwaps ?? []) {
    [s.impact.exposureSavedUg, s.impact.exposureSavedPct, s.impact.co2SavedKg].forEach((n) =>
      addNumber(set, n),
    );
  }
  return set;
}

interface Readings {
  aqi: Set<number>;
  pm25: Set<number>;
  pm10: Set<number>;
  /** 24-hour clock hours the turn's timestamps and plan mention. */
  hours: Set<number>;
}

// The only values a reply may attach to the words AQI, PM2.5 and PM10 in this turn.
export function readings(turn: Partial<AssistantTurn>): Readings {
  const r: Readings = { aqi: new Set(), pm25: new Set(), pm10: new Set(), hours: new Set() };
  const { air, forecast, plan } = turn;
  if (air) {
    addNumber(r.aqi, air.aqi);
    addNumber(r.pm25, air.pm25);
    addNumber(r.pm10, air.pm10);
    for (const iso of [air.observedAt, air.fetchedAt]) {
      const ms = Date.parse(iso);
      if (!Number.isNaN(ms)) r.hours.add(new Date(ms + IST_OFFSET_MS).getUTCHours());
    }
  }
  forecast?.hours.forEach((h) => {
    addNumber(r.pm25, h.pm25);
    r.hours.add(Number(h.time.slice(11, 13)));
  });
  plan?.lowEmissionRoutine.forEach((b) => b.items.forEach((i) => r.hours.add(i.startHour)));
  return r;
}

// Labels may carry any punctuation around them ("**AQI**", "(AQI)", "AQI:").
const EDGE = String.raw`[^\p{L}\p{N}]*`;
const label = (core: string) => new RegExp(`^${EDGE}(?:${core})${EDGE}$`, 'u');
// Pollutant names are rewritten to letters so their own digits are never read as numbers.
const LABELS: [RegExp, 'aqi' | 'pm25' | 'pm10'][] = [
  [label('aqi|एक्यूआई'), 'aqi'],
  [label('pmtwofive'), 'pm25'],
  [label('pmten'), 'pm10'],
];
const kindOf = (w: string) => LABELS.find(([re]) => re.test(w))?.[1];
const MERIDIEM = /^(a|p)\.?m\.?\W*$/;
const NUM = String.raw`\d+(?:\.\d+)?`;

// To 24-hour time: "4" + "pm" -> 16.
const to24 = (h: number, pm: boolean) => (h % 12) + (pm ? 12 : 0);

// In a sentence that names AQI, PM2.5 or PM10, every number must be that reading (the nearest
// label before it). Clock times are the only exception, and the hour must come from the turn.
function misattributed(reply: string, facts: Readings): boolean {
  const named = toAscii(reply)
    .replace(/pm\s?2\.5/gi, ' pmtwofive ')
    .replace(/pm\s?10/gi, ' pmten ');
  const sentences = named.split(/[!?।\n]+|\.(?=\s|$)/);
  return sentences.some((raw) => {
    const text = spellOut(raw, 1)
      .replace(/[*_`~#>()[\]{}“”"'‘’=≈→,;]/g, ' ')
      .replace(/(?<!\d):|:(?!\d)/g, ' ');
    const words = text.split(/\s+/).filter(Boolean);
    let current = words.map(kindOf).find((k) => k !== undefined);
    if (!current) return false;
    return words.some((w, i) => {
      const kind = kindOf(w);
      if (kind) {
        current = kind;
        return false;
      }
      const time = badClockTime(w, words[i + 1] ?? '', facts.hours);
      if (time !== null) return time;
      return (w.match(new RegExp(NUM, 'g')) ?? []).some(
        (n) => !facts[current as 'aqi'].has(Number(n)),
      );
    });
  });
}

// For a clock time ("18:00", "6pm", "6 pm"): true when its hour is not one the turn produced.
// Null when the word is not a clock time at all.
function badClockTime(w: string, next: string, hours: Set<number>): boolean | null {
  const clock = /^(\d{1,2}):(\d{2})$/.exec(w);
  const suffixed = /^(\d{1,2})(?::(\d{2}))?(a|p)\.?m\.?\W*$/.exec(w);
  const spaced = /^(\d{1,2})$/.exec(w) && MERIDIEM.exec(next);
  if (clock && !MERIDIEM.test(next)) {
    const h = Number(clock[1]); // no am/pm given: either half of the day may be meant
    return !(hours.has(h) || hours.has((h + 12) % 24));
  }
  if (!clock && !suffixed && !spaced) return null;
  const h = Number((clock ?? suffixed ?? /^\d+/.exec(w))?.[1] ?? w);
  const pm = (suffixed?.[3] ?? MERIDIEM.exec(next)?.[1]) === 'p';
  return !hours.has(to24(h, pm));
}

// The caller substitutes the template reply when `guarded` is true.
export function guardReply(
  reply: string,
  allowed: Set<number>,
  facts?: Readings,
): { reply: string; guarded: boolean } {
  const unknown = extractNumbers(reply).some((n) => !allowed.has(n));
  return { reply, guarded: unknown || (facts !== undefined && misattributed(reply, facts)) };
}
