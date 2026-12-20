import { describe, it, expect, vi, afterEach } from 'vitest';
import { hapticTick, hapticError } from './haptics';

describe('haptics', () => {
  const originalVibrate = navigator.vibrate;
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    Object.defineProperty(navigator, 'vibrate', { value: originalVibrate, configurable: true });
    Object.defineProperty(window, 'matchMedia', { value: originalMatchMedia, configurable: true });
  });

  it('triggers tick and error vibration patterns when supported and motion is allowed', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    Object.defineProperty(window, 'matchMedia', {
      value: () => ({ matches: false }),
      configurable: true,
    });

    hapticTick();
    hapticError();
    expect(vibrate).toHaveBeenNthCalledWith(1, 10);
    expect(vibrate).toHaveBeenNthCalledWith(2, [20, 40, 20, 40, 20]);
  });

  it('is a no-op when prefers-reduced-motion is enabled', () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    Object.defineProperty(window, 'matchMedia', {
      value: (q: string) => ({ matches: q.includes('reduced-motion') }),
      configurable: true,
    });

    hapticTick();
    hapticError();
    expect(vibrate).not.toHaveBeenCalled();
  });
});
