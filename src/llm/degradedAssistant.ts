import type { AirService } from '../data/airService';
import type { searchIndia } from '../data/geocode';
import { buildDayPlan } from '../engine/planner';
import { t } from '../i18n/i18n';
import { istNow } from '../time';
import type {
  AirReading,
  AssistantTurn,
  ChatMessage,
  DayPlan,
  Forecast,
  Lang,
  Location,
  Profile,
} from '../types';
import type { Assistant } from '../chat/useConversation';
import { answerArea, isGreeting, placeName } from './area';
import { acknowledge, airLine, isChip, nextStep } from './dialogue';
import { answerFollowUp, followUpKind, type FollowUpKind } from './followUps';
import { label, resolvePlace, type PlaceOutcome } from './placeLookup';
import { answerPlanIntent, planIntent, type PlanIntent } from './planAnswers';
import { answerQuestion, questionKind, type QuestionKind } from './questions';
import { chipsFor, FOLLOW_UP_CHIPS, parseQuick } from './templates';

type Step = ReturnType<typeof nextStep>;

const ADULT = { group: 'adult', respiratory: false, pregnant: false } as const;

// What the latest user message says, before any lookup.
interface Heard {
  text: string;
  turns: number;
  kind: FollowUpKind | null;
  intent: PlanIntent | null;
  question: QuestionKind | null;
  quick: Partial<Profile>;
  hasQuick: boolean;
  greeting: boolean;
}

// Where the turn ended up after the area and place lookups.
interface Located {
  next: Profile;
  areaAck: string;
  hint: boolean;
  sameCity: boolean;
  stop?: Partial<AssistantTurn>;
}

// Everything a reply can be built from once the air is known.
interface Scene {
  h: Heard;
  loc: Located;
  before: Profile;
  location: Location;
  lang: Lang;
  now: Date;
  prev: AssistantTurn | null;
  air: AirReading;
  forecast: Forecast | null;
  plan: DayPlan;
  planProfile: Profile;
}

function hear(messages: ChatMessage[], profile: Profile): Heard {
  const users = messages.filter((m) => m.role === 'user');
  const text = users.at(-1)?.text.trim() ?? '';
  const kind = followUpKind(text);
  const intent = planIntent(text);
  const question = kind || intent ? null : questionKind(text);
  // A question can still name a person ("is it safe for my dad?") but never adds an activity.
  const parsed = kind || intent ? {} : parseQuick(text, profile);
  let quick = parsed;
  if (question) quick = parsed.household ? { household: parsed.household } : {};
  return {
    text,
    turns: users.length,
    kind,
    intent,
    question,
    quick,
    hasQuick: Object.keys(quick).length > 0,
    greeting: isGreeting(text),
  };
}

// What locate() needs from the turn.
interface LocateInput {
  geocode: typeof searchIndia;
  h: Heard;
  profile: Profile;
  prev: AssistantTurn | null;
  lang: Lang;
}

// The answer to "which part of the city?", when the previous turn asked it.
async function areaStep(
  x: LocateInput,
): Promise<{ asked: boolean; location?: Location; ack: string; tried: boolean }> {
  const city = x.profile.location;
  const asked =
    city !== undefined &&
    city.area === undefined &&
    (x.prev?.chips.some((c) => isChip('chip.skipArea', c)) ?? false);
  if (!asked) return { asked, ack: '', tried: false };
  const area = await answerArea(x.geocode, x.h.text, city, {
    skip: isChip('chip.skipArea', x.h.text),
    search: !x.h.kind && !x.h.intent,
    hasQuick: x.h.hasQuick,
  });
  if (!area.location || !area.key) return { asked, ack: '', tried: area.tried };
  const ack = t(area.key, { city: city.city, area: area.location.area ?? '' }, x.lang);
  return { asked, location: area.location, ack, tried: area.tried };
}

// A lookup that ends the turn here: a choice between places, nothing found, or a failed lookup.
function placeStop(place: PlaceOutcome, lang: Lang): Partial<AssistantTurn> | null {
  const say = (key: string) => t(key, {}, lang);
  if (place.kind === 'choose') {
    return {
      reply: say('reply.pickCity'),
      chips: place.candidates.map(label),
      candidates: place.candidates,
    };
  }
  if (place.kind === 'failed')
    return { reply: say('reply.airUnavailable'), notice: 'airUnavailable' };
  return place.kind === 'notFound' ? { reply: say('reply.notFound') } : null;
}

// Right after the city, Saans asks which part of it; the answer moves the reading to that area.
// A city can also sit inside a sentence, so named places are looked up next.
async function locate(x: LocateInput): Promise<Located> {
  const { h, profile } = x;
  const city = profile.location;
  const area = await areaStep(x);
  let next: Profile = { ...profile, ...h.quick, ...(area.location && { location: area.location }) };
  let areaAck = area.ack;

  const followUp = h.kind !== null || isChip('chip.noOutdoors', h.text);
  const mayBePlace = h.text !== '' && !followUp && h.intent === null && !h.greeting && !areaAck;
  const place: PlaceOutcome = mayBePlace
    ? await resolvePlace(x.geocode, h.text, city, {
        question: h.question !== null,
        hasQuick: h.hasQuick,
      })
    : { kind: 'none' };
  const stop = placeStop(place, x.lang);
  if (stop) return { next, areaAck, hint: false, sameCity: false, stop };
  if (place.kind === 'switch') next = { ...next, location: place.location };

  // An unanswered area question is asked once: whatever came back, the whole city is used from here on.
  let hint = place.kind === 'missing';
  if (area.asked && city && next.location === city) {
    next = { ...next, location: { ...city, area: '' } };
    if (area.tried) {
      areaAck = t('ack.areaMissing', { city: city.city }, x.lang);
      hint = false;
    }
  }
  return { next, areaAck, hint, sameCity: place.kind === 'same' };
}

const followUpChips = (lang: Lang) => FOLLOW_UP_CHIPS.map((k) => t(k, {}, lang));
const hintText = (s: Scene) => (s.loc.hint ? ` ${t('reply.changeCity', {}, s.lang)}` : '');

function followUpReply(s: Scene, kind: FollowUpKind): Partial<AssistantTurn> {
  const r = answerFollowUp(kind, {
    lang: s.lang,
    city: placeName(s.location),
    air: s.air,
    forecast: s.forecast,
    profile: s.loc.next,
    now: istNow(s.now),
  });
  return {
    reply: `${r.reply}${hintText(s)}`,
    chips: followUpChips(s.lang),
    plan: r.plan ?? s.plan,
  };
}

// Answer first, then keep the conversation going with whatever is still missing.
function questionReply(
  s: Scene,
  question: QuestionKind,
  step: Step,
  ready: boolean,
): Partial<AssistantTurn> {
  const answer = answerQuestion(question, {
    lang: s.lang,
    city: placeName(s.location),
    air: s.air,
    forecast: s.forecast,
    plan: s.plan,
    text: s.h.text,
    now: istNow(s.now),
  });
  const cityNew = s.loc.next.location !== s.before.location;
  const lead = cityNew ? `${airLine(s.lang, s.air, s.now, null, s.location)} ` : '';
  return {
    reply: `${lead}${answer}${ready ? '' : ` ${step.text}`}`,
    chips: ready ? followUpChips(s.lang) : step.chips,
  };
}

// "I am assuming a 10 km trip" when a travel mode arrived before any commute was described.
function assumedText(s: Scene): string {
  const added = s.h.quick.activities?.some((a) => a.kind === 'commute' && a.mode) ?? false;
  const had = s.before.activities.some((a) => a.kind === 'commute');
  return added && !had ? ` ${t('reply.assumedCommute', {}, s.lang)}` : '';
}

// No details, no new city, no greeting, and not the "nothing outdoors" chip.
function changedNothing(s: Scene): boolean {
  const { h } = s;
  const cityNew = s.loc.next.location !== s.before.location;
  return !h.hasQuick && !cityNew && !h.greeting && !isChip('chip.noOutdoors', h.text);
}

// A sentence can give a city and more; after the city clause, what else it said.
function alsoUnderstood(s: Scene): string {
  return acknowledge({
    lang: s.lang,
    turns: s.h.turns,
    text: s.h.text,
    before: { ...s.before, location: s.loc.next.location },
    after: s.loc.next,
  });
}

// The conversational turn: acknowledge, state the air when it is new, ask the next missing thing.
function chatReply(s: Scene, step: Step, ready: boolean): Partial<AssistantTurn> {
  const { h, loc, lang } = s;
  const say = (key: string) => t(key, {}, lang);
  const cityNew = loc.next.location !== s.before.location;
  const plain = changedNothing(s);
  // Nothing understood after the plan is ready: say so and show what can be asked.
  if (ready && plain && !loc.areaAck && s.prev?.plan) {
    return { reply: `${say('q.didntCatch')}${hintText(s)}`, chips: followUpChips(lang) };
  }
  const ack =
    loc.areaAck ||
    acknowledge({ lang, turns: h.turns, text: h.text, before: s.before, after: loc.next });
  // Free text that changed nothing: say so plainly rather than hint at a city change.
  const lost = h.text !== '' && !ack && plain && !loc.sameCity;
  const parts = [
    h.greeting ? say('reply.greetBack') : '',
    lost ? say('q.notUnderstood') : ack,
    cityNew && h.hasQuick ? alsoUnderstood(s) : '',
    airLine(lang, s.air, s.now, s.prev, s.location),
    step.text,
  ];
  const tail = `${assumedText(s)}${lost ? '' : hintText(s)}`;
  return { reply: `${parts.filter(Boolean).join(' ')}${tail}`, chips: step.chips };
}

function respond(s: Scene): Partial<AssistantTurn> {
  const { h, lang } = s;
  if (h.kind) return followUpReply(s, h.kind);
  if (h.intent) {
    const reply = answerPlanIntent(h.intent, {
      lang,
      plan: s.plan,
      profile: s.planProfile,
      text: h.text,
    });
    return { reply, chips: followUpChips(lang) };
  }
  const askArea = s.loc.next.location !== s.before.location;
  const step = nextStep({ lang, turns: h.turns, profile: s.loc.next, prev: s.prev, askArea });
  const ready = step.text === t('dialogue.ready', {}, lang);
  return h.question ? questionReply(s, h.question, step, ready) : chatReply(s, step, ready);
}

// The no-key assistant: every word from i18n templates, every number from Open-Meteo or the engine.
export function createDegradedAssistant(deps: {
  geocode: typeof searchIndia;
  air: AirService;
}): Assistant {
  return async ({ messages, profile, lang, now, prev = null }) => {
    const h = hear(messages, profile);
    const turn = (next: Profile, over: Partial<AssistantTurn>): AssistantTurn => ({
      reply: '',
      chips: chipsFor(next, null, lang),
      profile: next,
      air: null,
      forecast: null,
      plan: null,
      candidates: [],
      degraded: true,
      guarded: false,
      ...over,
    });
    if (h.greeting && !profile.location) {
      return turn({ ...profile, ...h.quick }, { reply: t('reply.greet', {}, lang) });
    }
    const loc = await locate({ geocode: deps.geocode, h, profile, prev, lang });
    if (loc.stop) return turn(loc.next, loc.stop);
    const location = loc.next.location;
    if (!location) return turn(loc.next, { reply: t('reply.askLocation', {}, lang) });

    try {
      const { air, forecast } = await deps.air.getAir(location, now);
      // With no household yet the plan assumes one adult, so at-home tips and the AQI still show.
      const planProfile =
        loc.next.household.length > 0 ? loc.next : { ...loc.next, household: [ADULT] };
      const plan = buildDayPlan({ profile: planProfile, air, forecast, now: istNow(now) });
      const scene: Scene = {
        h,
        loc,
        before: profile,
        location,
        lang,
        now,
        prev,
        air,
        forecast,
        plan,
        planProfile,
      };
      return turn(loc.next, { air, forecast, plan, ...respond(scene) });
    } catch {
      return turn(loc.next, {
        reply: t('reply.airUnavailable', {}, lang),
        notice: 'airUnavailable',
      });
    }
  };
}
