import { describe, expect, it } from 'vitest';
import type { AirReading, AqiBand, DayPlan, Forecast } from '../types';
import { answerQuestion, questionKind, type QuestionContext } from './questions';

const air = (band: AqiBand, aqi: number): AirReading => ({
  aqi,
  band,
  pm25: 80,
  pm10: 130,
  dominantPollutant: 'pm25',
  source: 'CAMS via Open-Meteo',
  stationOrGrid: 'x',
  observedAt: '2026-11-22T02:00:00.000Z',
  fetchedAt: '2026-11-22T02:00:00.000Z',
  isModelled: true,
  isStale: false,
});
// Today and tomorrow: PM2.5 100 everywhere, clean (20) at 15:00, dirty (200) at 19:00.
const day = (d: string) =>
  Array.from({ length: 24 }, (_, h) => ({
    time: `${d}T${String(h).padStart(2, '0')}:00`,
    pm25: ({ 15: 20, 19: 200 } as Record<number, number>)[h] ?? 100,
  }));
const forecast: Forecast = {
  hours: [...day('2026-11-22'), ...day('2026-11-23')],
  source: 'CAMS via Open-Meteo',
  fetchedAt: '2026-11-22T02:00:00.000Z',
};
const plan = (over: Partial<DayPlan> = {}): DayPlan => ({
  lowEmissionRoutine: [],
  sustainableSwaps: [],
  indoorAirTips: [
    { key: 'airOut', params: { from: 15, to: 17 } },
    { key: 'windowsShut', params: { from: 18, to: 21 } },
  ],
  sensitive: false,
  ...over,
});
const ctx = (over: Partial<QuestionContext> = {}): QuestionContext => ({
  lang: 'en',
  city: 'Dwarka, Delhi',
  air: air('veryPoor', 349),
  forecast,
  plan: plan(),
  text: '',
  now: '2026-11-22T09:00',
  ...over,
});

describe('questionKind', () => {
  it.each([
    ['do I need a mask?', 'mask'],
    ['Should I buy an air purifier', 'purifier'],
    ['my son keeps coughing', 'health'],
    ['thanks!', 'thanks'],
    ['what about tomorrow?', 'tomorrow'],
    ['why is the air so bad?', 'why'],
    ['when should I open the windows?', 'windows'],
    ['is it safe to go for a run?', 'outside'],
    ['how is the air right now?', 'airNow'],
    ['what can you do?', 'help'],
    ['क्या मास्क चाहिए?', 'mask'],
  ])('%s → %s', (text, kind) => expect(questionKind(text)).toBe(kind));

  it('ignores statements that only mention a keyword', () => {
    expect(questionKind('Great, I live in Pune')).toBeNull();
    expect(questionKind('We go for an evening walk')).toBeNull();
    expect(questionKind('I have a meeting tomorrow')).toBeNull();
  });
});

describe('answerQuestion', () => {
  it('outside: an hour ending after 21:00 is not offered, matching the planner', () => {
    const late: Forecast = {
      ...forecast,
      hours: forecast.hours.map((h) => ({ ...h, pm25: h.time.endsWith('T21:00') ? 20 : 150 })),
    };
    const r = answerQuestion('outside', ctx({ forecast: late, now: '2026-11-22T19:00' }));
    expect(r).not.toContain('21:00');
  });

  it('mask advice follows the band, with the N95 cut from the engine factor', () => {
    expect(answerQuestion('mask', ctx())).toContain('N95');
    expect(answerQuestion('mask', ctx())).toContain('70%');
    expect(answerQuestion('mask', ctx({ air: air('moderate', 150) }))).toContain(
      'children, elders',
    );
    expect(answerQuestion('mask', ctx({ air: air('good', 40) }))).toContain('Not today');
  });

  it('outside: yes in clean air, otherwise the cleanest hour left today', () => {
    expect(answerQuestion('outside', ctx({ air: air('satisfactory', 80) }))).toMatch(/^Yes/);
    const later = answerQuestion(
      'outside',
      ctx({ air: air('poor', 250), plan: plan({ sensitive: true }) }),
    );
    expect(later).toContain('15:00');
  });

  it('outside: says stay in when no hour clears, and warns runners', () => {
    const r = answerQuestion(
      'outside',
      ctx({
        now: '2026-11-22T16:00',
        text: 'can I go for a run?',
        plan: plan({ sensitive: true }),
      }),
    );
    expect(r).toContain("I'd stay in");
    expect(r).toContain('2.2 times');
  });

  it('tomorrow: cleanest and worst hours from the forecast, or an honest gap', () => {
    const r = answerQuestion('tomorrow', ctx());
    expect(r).toContain('15:00');
    expect(r).toContain('19:00');
    expect(answerQuestion('tomorrow', ctx({ forecast: null }))).toContain("won't guess");
  });

  it('windows reuse the plan tips; air now states the reading with its source', () => {
    expect(answerQuestion('windows', ctx())).toContain('15:00');
    expect(answerQuestion('windows', ctx({ plan: plan({ indoorAirTips: [] }) }))).toContain(
      'rush hours',
    );
    const now = answerQuestion('airNow', ctx());
    expect(now).toContain('Dwarka, Delhi');
    expect(now).toContain('349');
    expect(now).toContain('CAMS via Open-Meteo');
  });

  it('health never gives medical advice; other kinds answer in words', () => {
    expect(answerQuestion('health', ctx())).toContain("can't give medical advice");
    expect(answerQuestion('why', ctx())).toContain('PM2.5');
    expect(answerQuestion('purifier', ctx())).toContain('HEPA');
    expect(answerQuestion('purifier', ctx({ air: air('good', 30) }))).toContain("isn't essential");
    expect(answerQuestion('thanks', ctx())).toContain('welcome');
    expect(answerQuestion('help', ctx())).toContain('mask');
  });

  it('replies in Hindi when asked to', () => {
    expect(answerQuestion('mask', ctx({ lang: 'hi' }))).toMatch(/[ऀ-ॿ]/);
  });
});
