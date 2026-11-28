import { lazy, Suspense, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import pkg from '../package.json';
import styles from './App.module.css';
import { ChatInput } from './chat/ChatInput';
import { Chips } from './chat/Chips';
import { MessageList } from './chat/MessageList';
import { useConversation, type Assistant } from './chat/useConversation';
import { createAirService } from './data/airService';
import { Header } from './Header';
import { DemoPicker } from './demo/DemoPicker';
import type { DemoFamily } from './demo/families';
import { TrySaying } from './demo/TrySaying';
import { useScript } from './demo/useScript';
import { searchIndia } from './data/geocode';
import { t, useT } from './i18n/i18n';
import { KeyDialog } from './key/KeyDialog';
import { keyStore } from './key/keyStore';
import { placeName } from './llm/area';
import { createAssistant } from './llm/assistant';
import { AqiCard, type AirStatus } from './plan/AqiCard';
import { MicButton } from './speech/MicButton';
import { useSpeech, type Speech } from './speech/useSpeech';
import { Hero } from './Hero';
import { CityBackdrop, OrbStage, useBackdrop, useMotion, useTilt } from './three/Stage';
import type { OrbMode } from './three/VoiceOrb';
import { LocationSchema, type AirReading, type AssistantTurn, type ChatMessage } from './types';

// The plan screen is only needed once the plan column is shown, so it loads on demand.
const PlanView = lazy(() => import('./plan/PlanView'));

const REPO_URL = 'https://github.com/soumyadipkarforma/saans';
const airService = createAirService();

// The orb shows whose turn it is.
function orbMode(speech: Speech, thinking: boolean): OrbMode {
  if (speech.listening) return 'listening';
  if (thinking) return 'thinking';
  return speech.speaking ? 'speaking' : 'idle';
}

// Which turn the air card and plan show, and the card's state.
// A turn with no air and no failure (picking a place, not found) keeps showing the last good reading.
function airView(
  turn: AssistantTurn | null,
  lastGood: AssistantTurn | null,
  thinking: boolean,
): {
  shown: AssistantTurn | null;
  airStatus: AirStatus;
  place: string | undefined;
  air: AirReading | null;
} {
  const shown = turn && !turn.air && turn.notice !== 'airUnavailable' ? lastGood : turn;
  let airStatus: AirStatus = 'idle';
  if (thinking) airStatus = 'loading';
  else if (shown?.air) airStatus = 'ready';
  else if (shown?.notice === 'airUnavailable') airStatus = 'unavailable';
  const at = shown?.profile.location;
  return { shown, airStatus, place: at && placeName(at), air: shown?.air ?? null };
}

export function App({ assistant: injected }: { assistant?: Assistant }): JSX.Element {
  const tr = useT();
  const [keyOpen, setKeyOpen] = useState(false);
  const [hasKey, setHasKey] = useState(() => keyStore.get() !== null);
  const aiButton = useRef<HTMLButtonElement>(null);
  // The one place the assistant is chosen: Gemini when a key is set, the template one otherwise.
  const assistant = useMemo(
    () =>
      injected ??
      createAssistant({
        geocode: searchIndia,
        air: airService,
        keys: keyStore,
        onKeyInvalid: () => {
          setHasKey(false);
          setKeyOpen(true);
        },
      }),
    [injected],
  );
  const { messages, profile, turn, lastGood, turnAt, status, send, setProfile, reset, greet } =
    useConversation(assistant);
  const thinking = status === 'thinking';
  const speech = useSpeech((text) => void send(text));
  const { speak, cancel: stopSpeaking, error: micError } = speech;

  // Speak each new assistant reply once; chip labels and user text are never spoken.
  const spoken = useRef<ChatMessage | null>(null);
  useEffect(() => {
    const last = messages.at(-1);
    if (last?.role !== 'model' || last === spoken.current) return;
    spoken.current = last;
    speak(last.text);
  }, [messages, speak]);

  useEffect(() => {
    if (micError === 'not-allowed') document.getElementById('chat-input')?.focus();
  }, [micError]);

  // Every typed or tapped message silences the voice first.
  function say(text: string) {
    stopSpeaking();
    void send(text);
  }

  const { shown, airStatus, place, air } = airView(turn, lastGood, thinking);
  const motion = useMotion();
  const backdrop = useBackdrop();
  useTilt(motion.paused);
  const notice = turn?.notice === 'airUnavailable' ? undefined : turn?.notice;

  const [fill, setFill] = useState<{ text: string } | null>(null);
  const [locMsg, setLocMsg] = useState<string | null>(null);
  const { run, running } = useScript({ profile, setProfile, say, idle: !thinking });

  // Resolve the family's city through the same assistant path as typing, then set the profile
  // and play the script, so the demo shows live data with or without an AI key.
  function startDemo(f: DemoFamily) {
    reset();
    run([
      { kind: 'say', text: f.placeLabel },
      { kind: 'say', text: f.area, wait: true },
      { kind: 'profile', apply: (p) => ({ ...p, ...f.profile }) },
      ...f.script.map((text) => ({ kind: 'say' as const, text, wait: true })),
    ]);
  }

  function locate() {
    // Typed as always present, but missing in some embedded browsers.
    if (!('geolocation' in navigator)) {
      setLocMsg('loc.unsupported');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        // The schema's India bounding box is the single place that decides "in India".
        const location = LocationSchema.safeParse({
          city: t('loc.yours'),
          // GPS is already precise, so Saans does not ask which part of the city.
          area: '',
          lat: coords.latitude,
          lon: coords.longitude,
        });
        if (!location.success) {
          setLocMsg('loc.outside');
          return;
        }
        setLocMsg(null);
        run([
          { kind: 'profile', apply: (p) => ({ ...p, location: location.data }) },
          { kind: 'say', text: t('loc.ask') },
        ]);
      },
      () => setLocMsg('loc.denied'),
      { timeout: 10_000 },
    );
  }

  function pick(label: string) {
    say(label);
    // The chip that was clicked is replaced by the next set, so hand focus back to the input.
    document.getElementById('chat-input')?.focus();
  }

  return (
    <>
      <a className="skip-link" href="#main">
        {tr('skip.toMain')}
      </a>
      <CityBackdrop band={air?.band ?? null} paused={motion.paused} kind={backdrop.kind} />
      <Header
        hasKey={hasKey}
        onOpenKey={() => setKeyOpen(true)}
        aiButton={aiButton}
        motionPaused={motion.paused}
        onToggleMotion={motion.toggle}
        backdrop={backdrop.kind}
        onBackdrop={backdrop.setKind}
      />
      <KeyDialog
        open={keyOpen}
        onChange={setHasKey}
        onClose={() => {
          setKeyOpen(false);
          aiButton.current?.focus();
        }}
      />
      <Hero air={air} place={place} />
      <main id="main" tabIndex={-1} className={styles.layout}>
        <section aria-labelledby="chat-heading" className={styles.card}>
          <h2 id="chat-heading">{tr('chat.title')}</h2>
          <OrbStage mode={orbMode(speech, thinking)} paused={motion.paused} />
          <MessageList messages={messages} thinking={thinking} />
          {notice && (
            <p role="status" className={styles.muted}>
              {tr(`notice.${notice}`)}
            </p>
          )}
          <Chips items={turn?.chips ?? []} onPick={pick} />

          <ChatInput onSend={say} busy={thinking} fill={fill} />
          <MicButton
            speech={speech}
            thinking={thinking}
            onStart={() =>
              speech.startLive(messages.length === 0 ? () => greet(t('reply.greet')) : undefined)
            }
          />
          <DemoPicker onPick={startDemo} disabled={running || thinking} />
          {running && <p role="status">{tr('demo.playing')}</p>}
          <TrySaying onPick={(text) => setFill({ text })} />
          <button type="button" className={styles.aiButton} onClick={locate}>
            {tr('loc.button')}
          </button>
          {locMsg && <p role="status">{tr(locMsg)}</p>}
        </section>
        <div className={styles.plan}>
          <AqiCard air={air} status={airStatus} now={turnAt} city={place} />
          {shown?.plan && (
            <Suspense fallback={<p>{tr('plan.loading')}</p>}>
              <PlanView plan={shown.plan} activities={shown.profile.activities} />
            </Suspense>
          )}
        </div>
      </main>
      <footer className={styles.footer}>
        <p>{tr('footer.airData')}</p>
        <p>{tr('footer.version', { version: pkg.version })}</p>
        <p>{tr('footer.notMedical')}</p>
        <p>
          <a href={REPO_URL}>{tr('footer.github')}</a>
        </p>
      </footer>
    </>
  );
}
