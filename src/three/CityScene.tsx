import { useEffect, useRef, type JSX } from 'react';
import { Color, FogExp2, HemisphereLight, PerspectiveCamera, Scene } from 'three';
import type { AqiBand } from '../types';
import { CITY_LOOK } from './cityLook';
import { ground, skyline, sky, smog, sun } from './cityEnvironment';
import { dotTexture, type Part } from './cityKit';
import { birds, houses, trees } from './cityTown';
import { startLoop } from './loop';

const fogTint = new Color();

// Scrolling walks the camera down the street, from the park towards the far skyline.
function walk(camera: PerspectiveCamera, t: number, pointer: { x: number; y: number }) {
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const p = Math.min(1, window.scrollY / max);
  const goalZ = 24 - p * 40;
  camera.position.z += (goalZ - camera.position.z) * 0.06;
  camera.position.x += (Math.sin(t * 0.07) * 1.4 + pointer.x * 2 - camera.position.x) * 0.04;
  camera.position.y += (3.4 + p * 3 - pointer.y * 1.2 - camera.position.y) * 0.04;
  camera.lookAt(camera.position.x * 0.4, 2.6, camera.position.z - 22);
}

// The site's backdrop: a park and residential street that wears today's air. Decorative only;
// the reading is always written in the page.
export default function CityScene({
  band,
  paused,
}: {
  band: AqiBand | null;
  paused: boolean;
}): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const bandRef = useRef(band);
  const loopRef = useRef<ReturnType<typeof startLoop> | null>(null);

  useEffect(() => {
    bandRef.current = band;
  }, [band]);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return undefined;
    const scene = new Scene();
    const fog = new FogExp2(CITY_LOOK.none.horizon, CITY_LOOK.none.fog);
    scene.fog = fog;
    const camera = new PerspectiveCamera(48, 1, 0.1, 400);
    camera.position.set(0, 3.4, 24);
    const dot = dotTexture();
    const theSun = sun(dot);
    const parts: Part[] = [
      sky(),
      skyline(),
      ground(),
      houses(),
      trees(),
      birds(),
      smog(dot),
      theSun,
    ];
    const hemi = new HemisphereLight('#ffffff', '#4d6b3a', 1.05);
    scene.add(hemi, theSun.light, ...parts.map((p) => p.object));
    const pointer = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      pointer.x = e.clientX / window.innerWidth - 0.5;
      pointer.y = e.clientY / window.innerHeight - 0.5;
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    const loop = startLoop(el, (t, w, h, renderer) => {
      const look = CITY_LOOK[bandRef.current ?? 'none'];
      parts.forEach((part) => {
        part.update(look, t);
      });
      fog.color.lerp(fogTint.set(look.horizon), 0.035);
      fog.density += (look.fog - fog.density) * 0.035;
      walk(camera, t, pointer);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    });
    if (!loop) {
      // No WebGL context: the plain background stays.
      window.removeEventListener('pointermove', onMove);
      return undefined;
    }
    el.classList.add('ready');
    loopRef.current = loop;
    return () => {
      window.removeEventListener('pointermove', onMove);
      loop.stop();
      parts.forEach((part) => {
        part.dispose();
      });
      dot.dispose();
      loopRef.current = null;
    };
  }, []);

  useEffect(() => {
    loopRef.current?.setPaused(paused);
  }, [paused]);

  return <canvas ref={canvas} aria-hidden="true" className="city-scene" />;
}
