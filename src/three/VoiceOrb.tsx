import { useEffect, useRef, type JSX } from 'react';
import {
  AdditiveBlending,
  Color,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
} from 'three';
import { startLoop } from './loop';
import { ORB_FRAGMENT, ORB_VERTEX } from './orbShaders';

export type OrbMode = 'idle' | 'listening' | 'thinking' | 'speaking';

// How hard the shell wobbles and how fast the inner balls swirl, per mode.
const FEEL: Record<OrbMode, { amp: number; swirl: number }> = {
  idle: { amp: 0.06, swirl: 0.35 },
  listening: { amp: 0.2, swirl: 0.9 },
  thinking: { amp: 0.12, swirl: 2.4 },
  speaking: { amp: 0.32, swirl: 1.3 },
};
const BALLS = 42;

interface Ball {
  radius: number;
  speed: number;
  tilt: number;
  phase: number;
  size: number;
}

const balls: Ball[] = Array.from({ length: BALLS }, (_, i) => ({
  radius: 0.15 + ((i * 37) % 100) / 220,
  speed: 0.4 + ((i * 53) % 100) / 120,
  tilt: ((i * 71) % 360) * (Math.PI / 180),
  phase: ((i * 29) % 100) / 16,
  size: 0.025 + ((i * 17) % 10) / 300,
}));

// Speech has no audio level to read, so talking is drawn as a syllable-like pulse.
const talk = (t: number) => 0.6 + 0.4 * Math.abs(Math.sin(t * 9) * Math.sin(t * 3.7));

// Decorative: the state is always also shown as text next to it.
export default function VoiceOrb({
  mode,
  paused,
}: {
  mode: OrbMode;
  paused: boolean;
}): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef(mode);
  const loopRef = useRef<ReturnType<typeof startLoop> | null>(null);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return undefined;
    const scene = new Scene();
    const camera = new PerspectiveCamera(35, 1, 0.1, 20);
    camera.position.z = 4.2;
    const uTime = { value: 0 };
    const uAmp = { value: FEEL.idle.amp };
    const shellMaterial = new ShaderMaterial({
      vertexShader: ORB_VERTEX,
      fragmentShader: ORB_FRAGMENT,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime,
        uAmp,
        uColor: { value: new Color('#0f5323') },
        uGlow: { value: new Color('#7ee787') },
      },
    });
    const shell = new Mesh(new IcosahedronGeometry(1, 48), shellMaterial);
    const ballMaterial = new MeshBasicMaterial({
      color: '#b5f5c0',
      blending: AdditiveBlending,
      transparent: true,
    });
    const inner = new InstancedMesh(new SphereGeometry(1, 12, 12), ballMaterial, BALLS);
    scene.add(shell, inner);
    const dummy = new Object3D();
    let amp = FEEL.idle.amp;
    let swirl = FEEL.idle.swirl;
    let spin = 0;
    let last = 0;

    const loop = startLoop(el, (t, w, h, renderer) => {
      const dt = Math.min(t - last, 0.05);
      last = t;
      const feel = FEEL[modeRef.current];
      amp += (feel.amp * (modeRef.current === 'speaking' ? talk(t) : 1) - amp) * 0.12;
      swirl += (feel.swirl - swirl) * 0.05;
      spin += dt * swirl;
      uTime.value = t;
      uAmp.value = amp;
      shell.rotation.y = t * 0.15;
      balls.forEach((b, i) => {
        const a = spin * b.speed + b.phase;
        const r = b.radius * (1 + amp * 0.8);
        dummy.position.set(
          Math.cos(a) * r,
          Math.sin(a) * r * Math.cos(b.tilt),
          Math.sin(a) * r * Math.sin(b.tilt),
        );
        dummy.scale.setScalar(b.size * (1 + amp));
        dummy.updateMatrix();
        inner.setMatrixAt(i, dummy.matrix);
      });
      inner.instanceMatrix.needsUpdate = true;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    });
    if (!loop) return undefined; // no WebGL context: the still fallback stays
    loopRef.current = loop;
    return () => {
      loop.stop();
      shell.geometry.dispose();
      shellMaterial.dispose();
      inner.geometry.dispose();
      ballMaterial.dispose();
      loopRef.current = null;
    };
  }, []);

  useEffect(() => {
    loopRef.current?.setPaused(paused);
  }, [paused]);

  return <canvas ref={canvas} aria-hidden="true" className="voice-orb" />;
}
