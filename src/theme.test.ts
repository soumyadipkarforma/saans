import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialTheme, useTheme } from './theme';

const prefersLight = (light: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: light && q.includes('light') }));

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.theme;
});

describe('theme', () => {
  it('follows the device until the user picks one', () => {
    prefersLight(true);
    expect(initialTheme()).toBe('light');
    prefersLight(false);
    expect(initialTheme()).toBe('dark');
  });

  it('a saved choice wins over the device and is applied to <html>', () => {
    prefersLight(true);
    const { result } = renderHook(() => useTheme());
    act(() => result.current.setTheme('dark'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('saans.theme')).toBe('dark');
    expect(initialTheme()).toBe('dark');
  });
});
