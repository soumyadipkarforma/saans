// Reading numbers out of text the way a person would: any digit script, number words in English
// and Hindi, and 12-hour times. The guard (numberGuard.ts) decides which of them are allowed.

// Pollutant names carry digits that are not readings.
const POLLUTANT = /PM\s?(?:2\.5|10)/gi;
const TIME_12H = /(\d{1,2})(?::\d{2})?\s*(am|pm)\b/gi;

// Zero-width characters are dropped and every digit script is mapped to ASCII, so "3<ZWSP>00" is 300.
export function toAscii(text: string): string {
  const digit = (zero: number) => (d: string) => String((d.codePointAt(0) ?? zero) - zero);
  return text
    .replace(/[\u200B-\u200F\u2060\uFEFF]/g, '')
    .replace(/[०-९]/g, digit(0x0966))
    .replace(/[٠-٩]/g, digit(0x0660))
    .replace(/[۰-۹]/g, digit(0x06f0))
    .replace(/[０-９]/g, digit(0xff10));
}

// Hindi numerals 1 to 99, in order, so any compound such as पचपन or निन्यानवे counts.
const HINDI_UNDER_100 =
  `एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस
इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस
इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ
इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उनासी अस्सी
इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पंचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे`.split(
    /\s+/,
  );

// Number words for values of 11 and up count as numbers; one to ten stay free, like small digits.
// Keys are NFD-normalised so Hindi words with a nukta match however they were typed.
const WORD_VALUES: Record<string, number> = Object.fromEntries(
  Object.entries({
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10,
    eleven: 11,
    twelve: 12,
    thirteen: 13,
    fourteen: 14,
    fifteen: 15,
    sixteen: 16,
    seventeen: 17,
    eighteen: 18,
    nineteen: 19,
    twenty: 20,
    thirty: 30,
    forty: 40,
    fifty: 50,
    sixty: 60,
    seventy: 70,
    eighty: 80,
    ninety: 90,
    hundred: 100,
    thousand: 1000,
    lakh: 100000,
    crore: 10000000,
    एक: 1,
    दो: 2,
    तीन: 3,
    चार: 4,
    पांच: 5,
    पाँच: 5,
    छह: 6,
    छः: 6,
    सात: 7,
    आठ: 8,
    नौ: 9,
    दस: 10,
    ग्यारह: 11,
    बारह: 12,
    तेरह: 13,
    चौदह: 14,
    पंद्रह: 15,
    सोलह: 16,
    सत्रह: 17,
    अठारह: 18,
    उन्नीस: 19,
    बीस: 20,
    तीस: 30,
    चालीस: 40,
    पचास: 50,
    साठ: 60,
    सत्तर: 70,
    अस्सी: 80,
    नब्बे: 90,
    सौ: 100,
    हज़ार: 1000,
    हजार: 1000,
    लाख: 100000,
    करोड़: 10000000,
    hundreds: 100,
    thousands: 1000,
    lakhs: 100000,
    crores: 10000000,
    ...Object.fromEntries(HINDI_UNDER_100.map((w, i) => [w, i + 1])),
  }).map(([w, v]) => [w.normalize('NFD'), v]),
);

// Rewrites runs of number words that total `minTotal` or more as digits: "three hundred" -> "300".
export function spellOut(text: string, minTotal = 11): string {
  const src = text.normalize('NFD').toLowerCase();
  let out = '';
  let copied = 0;
  let run: { start: number; end: number; total: number; current: number } | null = null;
  const flush = () => {
    if (run && run.total + run.current >= minTotal) {
      out += src.slice(copied, run.start) + ` ${run.total + run.current} `;
      copied = run.end;
    }
    run = null;
  };
  for (const m of src.matchAll(/[\p{L}\p{M}]+/gu)) {
    const v = WORD_VALUES[m[0]];
    const start = m.index;
    if (run && /[^\s-]/.test(src.slice(run.end, start))) flush();
    if (v === undefined) {
      flush();
      continue;
    }
    run ??= { start, end: start, total: 0, current: 0 };
    run.end = start + m[0].length;
    if (v < 100) run.current += v;
    else if (v === 100) run.current = (run.current || 1) * 100;
    else {
      run.total += (run.current || 1) * v;
      run.current = 0;
    }
  }
  flush();
  return out + src.slice(copied);
}

// Every number a reader could take as a reading, including the 24-hour form of "5pm".
export function extractNumbers(text: string): number[] {
  const clean = spellOut(toAscii(text)).replace(POLLUTANT, ' ');
  const out = (clean.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  for (const [, h, ap] of clean.matchAll(TIME_12H)) {
    const hour = Number(h) % 12;
    out.push(ap?.toLowerCase() === 'pm' ? hour + 12 : hour);
  }
  return out;
}
