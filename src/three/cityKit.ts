import { CanvasTexture, Color, type Object3D } from 'three';
import type { CityLook } from './cityLook';

// One piece of the town: what to add to the scene, how it follows the air, how to free it.
export interface Part {
  object: Object3D;
  update: (look: CityLook, t: number) => void;
  dispose: () => void;
}

// Every change eases in, so a new reading rolls in like weather rather than a cut.
export const EASE = 0.035;
export const tint = new Color();

// Deterministic "random" in [0, 1): the town is the same on every visit.
export const rand = (i: number, salt: number): number =>
  (((Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453) % 1) + 1) % 1;

export const freeAll =
  (...items: { dispose: () => void }[]): (() => void) =>
  () => {
    items.forEach((x) => {
      x.dispose();
    });
  };

// A soft round dot for haze particles and the sun's glow.
export function dotTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(c);
}
