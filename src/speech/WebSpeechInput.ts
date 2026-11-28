import type { Lang } from '../types';
import { SPEECH_LOCALE, type SpeechErrorCode, type SpeechInput } from './types';

// The Web Speech types are not in lib.dom for every browser, so only what is used is declared.
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: ResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
interface ResultEvent {
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}
type Ctor = new () => Recognition;
// What each event hands its listeners.
interface Events {
  partial: string;
  final: string;
  error: SpeechErrorCode;
  end: undefined;
}
type Listeners = { [K in keyof Events]: Set<(arg: Events[K]) => void> };

// Chrome and Edge expose the recogniser under a prefix; lib.dom does not declare either name.
declare global {
  interface Window {
    SpeechRecognition?: Ctor;
    webkitSpeechRecognition?: Ctor;
  }
}

function findCtor(): Ctor | undefined {
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

function mapError(error: string): SpeechErrorCode {
  if (error === 'not-allowed' || error === 'service-not-allowed') return 'not-allowed';
  if (error === 'no-speech' || error === 'network') return error;
  return 'other';
}

export class WebSpeechInput implements SpeechInput {
  private readonly listeners: Listeners = {
    partial: new Set(),
    final: new Set(),
    error: new Set(),
    end: new Set(),
  };
  private recognition: Recognition | null = null;

  isSupported(): boolean {
    return findCtor() !== undefined;
  }

  private emit<K extends keyof Events>(event: K, arg: Events[K]): void {
    const set: Set<(arg: Events[K]) => void> = this.listeners[event];
    set.forEach((cb) => {
      cb(arg);
    });
  }

  start(lang: Lang): void {
    const Ctor = findCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = SPEECH_LOCALE[lang];
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => {
      const text = Array.from(e.results)
        .map((x) => x[0].transcript)
        .join(' ')
        .trim();
      const last = e.results[e.results.length - 1];
      if (text) this.emit(last?.isFinal ? 'final' : 'partial', text);
    };
    r.onerror = (e) => this.emit('error', mapError(e.error));
    r.onend = () => this.emit('end', undefined);
    this.recognition = r;
    try {
      r.start();
    } catch {
      this.emit('error', 'other');
    }
  }

  stop(): void {
    this.recognition?.stop();
  }

  on<K extends keyof Events>(event: K, cb: (arg: Events[K]) => void): () => void {
    const set: Set<(arg: Events[K]) => void> = this.listeners[event];
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  }
}
