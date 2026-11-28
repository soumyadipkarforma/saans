import { WebGLRenderer } from 'three';

interface Loop {
  renderer: WebGLRenderer;
  /** Pauses or resumes drawing; a paused loop still draws one still frame. */
  setPaused: (paused: boolean) => void;
  stop: () => void;
}

// Shared by the orb and the background: a transparent renderer sized to its canvas that only draws
// while the canvas is on screen, the tab is visible and motion is allowed. `frame` gets seconds.
// Null when the browser has the WebGL API but cannot create a context (blocked GPU, lost driver).
export function startLoop(
  canvas: HTMLCanvasElement,
  frame: (seconds: number, width: number, height: number, renderer: WebGLRenderer) => void,
): Loop | null {
  let renderer: WebGLRenderer;
  try {
    renderer = makeRenderer(canvas);
  } catch {
    return null;
  }
  return run(renderer, canvas, frame);
}

function makeRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  return renderer;
}

function run(
  renderer: WebGLRenderer,
  canvas: HTMLCanvasElement,
  frame: (seconds: number, width: number, height: number, renderer: WebGLRenderer) => void,
): Loop {
  let width = 1;
  let height = 1;
  let onScreen = true;
  let paused = false;
  let raf = 0;
  const start = performance.now();

  const draw = () => frame((performance.now() - start) / 1000, width, height, renderer);
  const tick = () => {
    draw();
    raf = requestAnimationFrame(tick);
  };
  const update = () => {
    cancelAnimationFrame(raf);
    if (onScreen && !paused && document.visibilityState === 'visible')
      raf = requestAnimationFrame(tick);
    else draw();
  };

  const resize = new ResizeObserver(([entry]) => {
    if (!entry) return;
    width = Math.max(1, entry.contentRect.width);
    height = Math.max(1, entry.contentRect.height);
    renderer.setSize(width, height, false);
    draw();
  });
  resize.observe(canvas);
  const seen = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? true;
    update();
  });
  seen.observe(canvas);
  document.addEventListener('visibilitychange', update);
  update();

  return {
    renderer,
    setPaused: (next) => {
      paused = next;
      update();
    },
    stop: () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', update);
      renderer.dispose();
    },
  };
}
