import type { Content, Part } from '@google/genai';
import type { Assistant } from '../chat/useConversation';
import type { AirService } from '../data/airService';
import type { searchIndia } from '../data/geocode';
import { computeSwapImpact } from '../engine/impact';
import { buildDayPlan } from '../engine/planner';
import { t } from '../i18n/i18n';
import { istNow } from '../time';
import { GEMINI_TURN_BUDGET_MS } from '../config';
import { allowedNumbers, extractNumbers, guardReply, readings } from './numberGuard';
import {
  ProfileSchema,
  type AirReading,
  type AssistantTurn,
  type DayPlan,
  type Forecast,
  type Location,
  type Profile,
} from '../types';
import { findArea } from './area';
import { findPlace, label } from './placeLookup';
import { LlmError, type LlmClient } from './llmClient';
import { systemPrompt } from './systemPrompt';
import { chipsFor, FOLLOW_UP_CHIPS } from './templates';
import { SwapArgs, toolDeclarations, UpdateProfileArgs } from './tools';

const MAX_ITERATIONS = 5;
const FORECAST_HOURS = 12;
const adult = { group: 'adult' as const, respiratory: false, pregnant: false };

export function createGeminiAssistant(deps: {
  llm: LlmClient;
  geocode: typeof searchIndia;
  air: AirService;
  budgetMs?: number;
}): Assistant {
  const { budgetMs = GEMINI_TURN_BUDGET_MS } = deps;
  const runTurn: (...a: [...Parameters<Assistant>, AbortSignal]) => ReturnType<Assistant> = async (
    { messages, profile, lang, now },
    signal,
  ) => {
    let next: Profile = profile;
    let air: AirReading | null = null;
    let forecast: Forecast | null = null;
    let plan: DayPlan | null = null;
    let candidates: Location[] = [];
    // Numbers the user typed anywhere in the window; model-written profile values never count.
    const userNumbers = messages
      .filter((m) => m.role === 'user')
      .flatMap((m) => extractNumbers(m.text));
    const swapNumbers: number[] = []; // swap results are engine output the model may quote
    const say = (key: string) => t(key, {}, lang);

    const turn = (over: Partial<AssistantTurn>): AssistantTurn => {
      let chips = chipsFor(next, plan, lang);
      // A follow-up answered in words has no plan of its own; keep offering follow-ups.
      if (chips.length === 0 && next.location && next.household.length && next.activities.length) {
        chips = FOLLOW_UP_CHIPS.map((k) => t(k, {}, lang));
      }
      return {
        reply: '',
        chips,
        profile: next,
        air,
        forecast,
        plan,
        candidates,
        degraded: false,
        guarded: false,
        ...over,
      };
    };

    async function loadAir(loc: Location) {
      if (air) return air;
      const got = await deps.air.getAir(loc, now);
      air = got.air;
      forecast = got.forecast;
      return air;
    }

    function makePlan(a: AirReading, f: Forecast | null): DayPlan {
      const planProfile = next.household.length ? next : { ...next, household: [adult] };
      return buildDayPlan({ profile: planProfile, air: a, forecast: f, now: istNow(now) });
    }

    type ToolResult = Record<string, unknown>;
    const fail = (error: string): ToolResult => ({ error });
    // A new place never keeps the old place's data.
    const forgetAir = () => {
      air = null;
      forecast = null;
      plan = null;
    };

    // The city the model named: switch to it, ask the user to choose, or report it missing.
    async function applyPlace(draft: Profile, place: string): Promise<[Profile, ToolResult]> {
      const current = next.location;
      const found = await findPlace(deps.geocode, place, current !== undefined);
      const stay =
        current !== undefined && found.some((l) => l.lat === current.lat && l.lon === current.lon);
      if (found.length > 1 && !stay) {
        candidates = found;
        return [draft, { ok: false, ambiguous: found.map(label) }];
      }
      if (found.length === 0) return [draft, { ok: false, error: 'Place not found in India.' }];
      if (stay || !found[0]) return [draft, { ok: true }];
      forgetAir();
      return [{ ...draft, location: found[0] }, { ok: true }];
    }

    // The area inside the city; not found keeps the whole city and says so rather than guess.
    async function applyArea(
      draft: Profile,
      area: string,
      city: Location,
    ): Promise<[Profile, string]> {
      const hit = await findArea(deps.geocode, area, city).catch(() => null);
      forgetAir();
      return [
        { ...draft, location: hit ?? { ...city, area: '' } },
        hit?.area ?? 'not found; using the whole city',
      ];
    }

    async function updateProfile(args: unknown): Promise<ToolResult> {
      const parsed = UpdateProfileArgs.safeParse(args);
      if (!parsed.success) return fail('Invalid arguments for update_profile.');
      const { place, area, household, activities } = parsed.data;
      const checked = ProfileSchema.safeParse({
        ...next,
        ...(household && { household }),
        ...(activities && { activities }),
      });
      if (!checked.success) return fail('Profile is not valid.');
      let draft: Profile = checked.data;
      let result: ToolResult = { ok: true };
      if (place) {
        try {
          [draft, result] = await applyPlace(draft, place);
        } catch {
          return fail('Place lookup failed; ask the user to try again.');
        }
        if (candidates.length > 0) return result;
      }
      if (area && draft.location) {
        const [withArea, found] = await applyArea(draft, area, draft.location);
        draft = withArea;
        result = { ...result, area: found };
      }
      next = draft;
      return result;
    }

    async function swapImpact(args: unknown): Promise<ToolResult> {
      const parsed = SwapArgs.safeParse(args);
      if (!parsed.success) return fail('Invalid arguments for compute_swap_impact.');
      if (!next.location) return fail('Location unknown; ask the user for their city.');
      const a = await loadAir(next.location);
      if (a.pm25 === null) return fail('PM2.5 is unavailable.');
      const { personGroup, ...rest } = parsed.data;
      const impact = computeSwapImpact({ ...rest, pm25: a.pm25, group: personGroup });
      swapNumbers.push(...Object.values(impact));
      return { ...impact };
    }

    // Tools that read the reading for the profile location.
    const readers: Record<string, (a: AirReading) => ToolResult> = {
      get_air_quality: ({
        aqi,
        band,
        pm25,
        pm10,
        dominantPollutant,
        source,
        observedAt,
        isStale,
      }) => ({
        aqi,
        band,
        pm25,
        pm10,
        dominantPollutant,
        source,
        observedAt,
        isStale,
        modelled: true,
      }),
      get_forecast: () => ({
        source: forecast?.source,
        hours: (forecast?.hours ?? [])
          .filter((h) => h.time >= istNow(now).slice(0, 13))
          .slice(0, FORECAST_HOURS),
      }),
      build_day_plan: (a) => {
        const built = makePlan(a, forecast);
        plan = built;
        return {
          routine: built.lowEmissionRoutine.flatMap((b) =>
            b.items.map((i) => ({
              startHour: i.startHour,
              advice: t(i.adviceKey, i.params, lang),
              reason: t(i.reasonKey, i.params, lang),
            })),
          ),
          swaps: built.sustainableSwaps.map((sw) => ({
            from: sw.fromMode,
            to: sw.toMode,
            ...sw.impact,
          })),
          sensitive: built.sensitive,
        };
      },
    };

    // The tool result for the model; a place that needs the user to choose sets `candidates`.
    async function run(name: string, args: unknown): Promise<ToolResult> {
      if (name === 'update_profile') return updateProfile(args);
      if (name === 'compute_swap_impact') return swapImpact(args);
      // hasOwn: a tool named "toString" must not reach Object.prototype.
      const read = Object.hasOwn(readers, name) ? readers[name] : undefined;
      if (!read) return fail(`Unknown tool ${name}.`);
      if (!next.location) return fail('Location unknown; ask the user for their city.');
      return read(await loadAir(next.location));
    }

    // Gemini gave up (loop limit) or failed the number guard twice: assistant.ts answers with the
    // code-built assistant instead, so this only carries the profile and the flags.
    const handOff = (guarded: boolean) => turn({ degraded: true, guarded });

    const contents: Content[] = messages.map((m) => ({ role: m.role, parts: [{ text: m.text }] }));
    const tools = [{ functionDeclarations: toolDeclarations }];
    let retried = false;
    // A function, not an inline check: the budget can run out while a call is awaited.
    const stopIfOutOfTime = () => {
      if (signal.aborted) throw new LlmError('geminiDown');
    };
    for (let i = 0; i < MAX_ITERATIONS; i++) {
      stopIfOutOfTime();
      const res = await deps.llm.generate({
        system: systemPrompt(lang, next),
        contents,
        tools,
        signal,
      });
      stopIfOutOfTime();
      if (res.calls.length === 0) {
        if (!res.text) break;
        const shown = { air, forecast, plan };
        const guard = guardReply(
          res.text,
          new Set([...allowedNumbers(shown, userNumbers), ...swapNumbers]),
          readings(shown),
        );
        if (!guard.guarded) return turn({ reply: res.text });
        // A number no tool produced: ask Gemini once to say it in words, then fall back to the template.
        if (retried) return handOff(true);
        retried = true;
        contents.push(
          { role: 'model', parts: [{ text: res.text }] },
          {
            role: 'user',
            parts: [
              {
                text: 'System check: that reply stated a number that did not come from a tool result in this conversation, or put a reading on the wrong pollutant. Rewrite the same answer without that number (describe it in words, or call a tool first). Do not mention this check.',
              },
            ],
          },
        );
        continue;
      }
      contents.push(
        res.modelContent ?? {
          role: 'model',
          parts: res.calls.map((c) => ({
            functionCall: { name: c.name, ...(c.args && { args: c.args }) },
          })),
        },
      );
      const parts: Part[] = [];
      for (const call of res.calls) {
        let response: Record<string, unknown>;
        try {
          response = await run(call.name, call.args);
        } catch {
          response = { error: 'Air data is unavailable right now.' };
        }
        if (candidates.length > 0) {
          return turn({ reply: say('reply.pickCity'), chips: candidates.map(label) });
        }
        // Plain JSON sent over the wire; the SDK's FunctionResponse class adds nothing here.
        // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
        parts.push({ functionResponse: { name: call.name, response } });
      }
      contents.push({ role: 'user', parts });
    }

    return handOff(false);
  };

  return (input) => runTurn(input, AbortSignal.timeout(budgetMs));
}
