import { lazy, Suspense, useEffect, useState, type JSX } from 'react';
import type { AqiBand } from '../types';
import { canRender3d } from './support';
import type { OrbMode } from './VoiceOrb';

// three.js is a separate chunk, fetched only once the page is idle and only where WebGL works.
const VoiceOrb = lazy(() => import('./VoiceOrb'));
const CityScene = lazy(() => import('./CityScene'));

const MOTION_KEY = 'saans.motion';

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function readPaused(): boolean {
  try {
    const saved = localStorage.getItem(MOTION_KEY);
    if (saved === 'paused' || saved === 'playing') return saved === 'paused';
  } catch {
    // Storage blocked: fall back to the device setting.
  }
  return prefersReducedMotion();
}

// WCAG 2.2.2: moving content needs a pause control. Reduced-motion users start paused.
export function useMotion(): { paused: boolean; toggle: () => void } {
  const [paused, setPaused] = useState(readPaused);
  const toggle = () => {
    setPaused((was) => {
      try {
        localStorage.setItem(MOTION_KEY, was ? 'playing' : 'paused');
      } catch {
        // Storage blocked: the choice still holds for this page view.
      }
      return !was;
    });
  };
  return { paused, toggle };
}

// Glass panels lean towards the pointer (a few degrees), unless motion is paused or reduced.
export function useTilt(paused: boolean): void {
  useEffect(() => {
    if (paused || prefersReducedMotion()) return undefined;
    let lit: HTMLElement | null = null;
    const reset = (el: HTMLElement | null) => {
      el?.style.removeProperty('--rx');
      el?.style.removeProperty('--ry');
    };
    const onMove = (e: PointerEvent) => {
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('.glass') : null;
      if (el !== lit) reset(lit);
      lit = el;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      el.style.setProperty('--rx', `${(-y * 3).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${(x * 4).toFixed(2)}deg`);
    };
    document.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      document.removeEventListener('pointermove', onMove);
      reset(lit);
    };
  }, [paused]);
}

// The visitor's first move (pointer, scroll, touch or key), or a fallback delay if there is none.
const WAKE_EVENTS = ['pointermove', 'pointerdown', 'scroll', 'keydown', 'touchstart'] as const;
const WAKE_FALLBACK_MS = 9000;
let woken: Promise<void> | null = null;

// One shared promise, so the orb and the city start together. Waiting for a first interaction keeps
// three.js (its download, parsing and shader compiles) off the critical loading path entirely.
function firstWake(): Promise<void> {
  woken ??= new Promise((resolve) => {
    const done = () => {
      WAKE_EVENTS.forEach((e) => {
        window.removeEventListener(e, done);
      });
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, WAKE_FALLBACK_MS);
    WAKE_EVENTS.forEach((e) => {
      window.addEventListener(e, done, { once: true, passive: true });
    });
  });
  return woken;
}

// True once the visitor has engaged and WebGL works.
function useIdle3d(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!canRender3d()) return undefined;
    let live = true;
    void firstWake().then(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);
  return ready;
}

// The talking orb, with a still gradient ball until (or unless) WebGL is ready.
export function OrbStage({ mode, paused }: { mode: OrbMode; paused: boolean }): JSX.Element {
  const ready = useIdle3d();
  const still = <div className="orb-still" aria-hidden="true" />;
  return (
    <div className="orb-stage" data-mode={mode}>
      {ready ? (
        <Suspense fallback={still}>
          <VoiceOrb mode={mode} paused={paused} />
        </Suspense>
      ) : (
        still
      )}
    </div>
  );
}

export type BackdropKind = 'city' | 'plain';
const BACKDROP_KEY = 'saans.backdrop';

function readBackdrop(): BackdropKind {
  try {
    return localStorage.getItem(BACKDROP_KEY) === 'plain' ? 'plain' : 'city';
  } catch {
    return 'city';
  }
}

// The page background: the 3D city by default, or a plain gradient for anyone who prefers it.
export function useBackdrop(): { kind: BackdropKind; setKind: (k: BackdropKind) => void } {
  const [kind, setKindState] = useState<BackdropKind>(readBackdrop);
  const setKind = (k: BackdropKind) => {
    setKindState(k);
    try {
      localStorage.setItem(BACKDROP_KEY, k);
    } catch {
      // Storage blocked: the choice still holds for this page view.
    }
  };
  return { kind, setKind };
}

// The whole site sits in the 3D park and street, which wears today's air; plain is a CSS gradient.
export function CityBackdrop({
  band,
  paused,
  kind,
}: {
  band: AqiBand | null;
  paused: boolean;
  kind: BackdropKind;
}): JSX.Element | null {
  const ready = useIdle3d();
  if (kind === 'plain' || !ready) return null;
  return (
    <Suspense fallback={null}>
      <CityScene band={band} paused={paused} />
    </Suspense>
  );
}
