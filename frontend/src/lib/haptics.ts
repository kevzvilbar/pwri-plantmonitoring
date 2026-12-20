/**
 * Subtle tactile feedback helper for mobile field entry (Android Chrome;
 * no-op on iOS Safari, desktop, or when `prefers-reduced-motion: reduce`).
 */
export function canVibrate(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return false;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return false;
      }
    } catch {
      /* ignore matchMedia failures */
    }
  }
  return true;
}

/** Short crisp confirmation tick on a successful save. */
export function hapticTick(): void {
  if (!canVibrate()) return;
  try {
    navigator.vibrate(10);
  } catch {
    /* ignore blocked vibrate calls */
  }
}

/** Distinct triple pulse on validation or save failure. */
export function hapticError(): void {
  if (!canVibrate()) return;
  try {
    navigator.vibrate([20, 40, 20, 40, 20]);
  } catch {
    /* ignore blocked vibrate calls */
  }
}
