import type { AqiBand } from '../types';

export interface CityLook {
  skyTop: string;
  horizon: string; // also the fog colour, so far houses melt into the sky
  fog: number; // FogExp2 density
  sun: string;
  sunPower: number;
  leaves: string;
  grass: string;
  haze: number; // smog particles shown, 0 to 1
  windows: number; // lit windows: worse air keeps people indoors, 0 to 1
  birds: number; // birds in the sky, 0 to 1 (they leave as the air worsens)
}

// The same park and street under each AQI band: crisp blue to a brown, sun-dimmed haze.
export const CITY_LOOK: Record<AqiBand | 'none', CityLook> = {
  none: {
    skyTop: '#4f9fe0',
    horizon: '#bfe3f7',
    fog: 0.012,
    sun: '#fff4d6',
    sunPower: 2.4,
    leaves: '#3f9d4b',
    grass: '#5d9a4a',
    haze: 0.08,
    windows: 0.15,
    birds: 1,
  },
  good: {
    skyTop: '#3d93e0',
    horizon: '#bde6fb',
    fog: 0.008,
    sun: '#fff6dc',
    sunPower: 2.6,
    leaves: '#3f9d4b',
    grass: '#5fa04b',
    haze: 0.04,
    windows: 0.1,
    birds: 1,
  },
  satisfactory: {
    skyTop: '#6aa7d6',
    horizon: '#cfe0e3',
    fog: 0.016,
    sun: '#fff0cc',
    sunPower: 2.2,
    leaves: '#4c9845',
    grass: '#649a48',
    haze: 0.2,
    windows: 0.25,
    birds: 0.7,
  },
  moderate: {
    skyTop: '#9fa98f',
    horizon: '#e0d3a8',
    fog: 0.028,
    sun: '#ffe2a8',
    sunPower: 1.7,
    leaves: '#6b9440',
    grass: '#6f9145',
    haze: 0.4,
    windows: 0.45,
    birds: 0.35,
  },
  poor: {
    skyTop: '#8d7d63',
    horizon: '#cfab7f',
    fog: 0.042,
    sun: '#ffc98a',
    sunPower: 1.3,
    leaves: '#7a8a3c',
    grass: '#6e7f40',
    haze: 0.6,
    windows: 0.65,
    birds: 0.1,
  },
  veryPoor: {
    skyTop: '#5e5248',
    horizon: '#9a8473',
    fog: 0.06,
    sun: '#f2a06b',
    sunPower: 0.9,
    leaves: '#77753f',
    grass: '#636a3f',
    haze: 0.8,
    windows: 0.85,
    birds: 0,
  },
  severe: {
    skyTop: '#3b302c',
    horizon: '#6a5650',
    fog: 0.085,
    sun: '#d9704f',
    sunPower: 0.6,
    leaves: '#5f5a38',
    grass: '#52543a',
    haze: 1,
    windows: 1,
    birds: 0,
  },
};
