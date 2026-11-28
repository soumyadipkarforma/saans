import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BAND_ORDER } from '../engine/aqi';
import { Hero } from '../Hero';
import { Logo } from '../Logo';
import type { AirReading } from '../types';
import { CITY_LOOK } from './cityLook';
import { CityBackdrop, OrbStage, useBackdrop, useMotion } from './Stage';
import { canRender3d } from './support';

const reduced = (on: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: on && q.includes('reduce') }));

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.aqi;
});

const air = (band: AirReading['band'], aqi: number): AirReading => ({
  aqi,
  band,
  pm25: 200,
  pm10: 300,
  dominantPollutant: 'pm25',
  source: 'CAMS via Open-Meteo',
  stationOrGrid: 'x',
  observedAt: '2026-11-22T02:00:00.000Z',
  fetchedAt: '2026-11-22T02:00:00.000Z',
  isModelled: true,
  isStale: false,
});

describe('motion and background preferences', () => {
  it('starts paused under reduced motion, and a choice is remembered', () => {
    reduced(true);
    const { result } = renderHook(() => useMotion());
    expect(result.current.paused).toBe(true);
    act(() => result.current.toggle());
    expect(result.current.paused).toBe(false);
    expect(localStorage.getItem('saans.motion')).toBe('playing');
  });

  it('plays by default, and the background defaults to the city until plain is chosen', () => {
    reduced(false);
    expect(renderHook(() => useMotion()).result.current.paused).toBe(false);
    const { result } = renderHook(() => useBackdrop());
    expect(result.current.kind).toBe('city');
    act(() => result.current.setKind('plain'));
    expect(localStorage.getItem('saans.backdrop')).toBe('plain');
    expect(renderHook(() => useBackdrop()).result.current.kind).toBe('plain');
  });

  it('without WebGL the orb is a still ball and no city is drawn', () => {
    expect(canRender3d()).toBe(false);
    const { container } = render(
      <>
        <OrbStage mode="speaking" paused={false} />
        <CityBackdrop band="poor" paused={false} kind="city" />
      </>,
    );
    expect(container.querySelector('.orb-still')).not.toBeNull();
    expect(container.querySelector('[data-mode="speaking"]')).not.toBeNull();
    expect(container.querySelector('canvas')).toBeNull();
  });
});

describe('hero and logo', () => {
  it('explains Saans before a reading, then states the band and AQI and tints the page', () => {
    const { rerender } = render(<Hero air={null} place={undefined} />);
    expect(screen.getByRole('heading', { name: 'Breathe easier today' })).toBeTruthy();
    rerender(<Hero air={air('veryPoor', 349)} place="Rohini, Delhi" />);
    expect(screen.getByRole('heading', { name: 'Very poor air today' })).toBeTruthy();
    expect(screen.getByText(/AQI 349/)).toBeTruthy();
    expect(screen.getByText('Rohini, Delhi')).toBeTruthy();
    expect(document.documentElement.dataset.aqi).toBe('veryPoor');
  });

  it('the logo is announced by name and its artwork is hidden', () => {
    const { container } = render(<Logo name="Saans" />);
    expect(screen.getByText('Saans')).toBeTruthy();
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('city look', () => {
  it('gets hazier, dimmer and more indoors as the air worsens, band by band', () => {
    const looks = BAND_ORDER.map((b) => CITY_LOOK[b]);
    for (let i = 1; i < looks.length; i++) {
      const [prev, next] = [looks[i - 1], looks[i]];
      if (!prev || !next) throw new Error('missing band');
      expect(next.fog).toBeGreaterThan(prev.fog);
      expect(next.sunPower).toBeLessThan(prev.sunPower);
      expect(next.windows).toBeGreaterThan(prev.windows);
      expect(next.birds).toBeLessThanOrEqual(prev.birds);
    }
  });
});
