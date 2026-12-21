/**
 * useDraft — auto-saves form state to localStorage and restores it on mount.
 *
 * Scoped by `activeOperatorId` by default so shared-phone operators never see
 * or overwrite each other's unfinished drafts. Pass `{ scopeByOperator: false }`
 * for rare non-operator forms that should ignore active operator switches.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { usePlantStore } from '@/store/plantStore';

const STORAGE_PREFIX = 'pwri-draft:';

function readStoredDraft<T extends Record<string, unknown>>(storageKey: string, initial: T): T {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) return { ...initial, ...JSON.parse(raw) } as T;
  } catch {
    /* corrupt JSON or storage blocked — fall through */
  }
  return initial;
}

function hasStoredDraft(storageKey: string): boolean {
  try {
    return !!localStorage.getItem(storageKey);
  } catch {
    return false;
  }
}

export function useDraft<T extends Record<string, unknown>>(
  key: string,
  initial: T,
  options?: { debounceMs?: number; scopeByOperator?: boolean },
) {
  const activeOperatorId = usePlantStore((s) => s.activeOperatorId);
  const scopeByOperator = options?.scopeByOperator ?? true;
  const storageKey = scopeByOperator
    ? `${STORAGE_PREFIX}${activeOperatorId ?? 'self'}:${key}`
    : `${STORAGE_PREFIX}${key}`;
  const debounceMs = options?.debounceMs ?? 400;

  // Capture initial once — avoids stale-closure issues when caller
  // passes an inline object literal that changes reference each render.
  const initialRef = useRef<T>(initial);
  const loadedKeyRef = useRef<string>(storageKey);
  const skipWriteRef = useRef<boolean>(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [draft, _setDraft] = useState<T>(() => readStoredDraft(storageKey, initialRef.current));
  const [hasDraft, setHasDraft] = useState<boolean>(() => hasStoredDraft(storageKey));

  // Re-hydrate cleanly whenever the active operator or draft key changes.
  useEffect(() => {
    if (loadedKeyRef.current === storageKey) return;
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    loadedKeyRef.current = storageKey;
    skipWriteRef.current = true;
    _setDraft(readStoredDraft(storageKey, initialRef.current));
    setHasDraft(hasStoredDraft(storageKey));
  }, [storageKey]);

  // Persist user edits to the currently active storageKey (never on initial load/switch).
  useEffect(() => {
    if (skipWriteRef.current) {
      skipWriteRef.current = false;
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    const keyToWrite = storageKey;
    const persist = () => {
      try {
        localStorage.setItem(keyToWrite, JSON.stringify(draft));
        setHasDraft(true);
      } catch {
        // Quota exceeded or private-browsing restriction — fail silently.
      }
    };
    if (debounceMs === 0) {
      persist();
      return;
    }
    timer.current = setTimeout(persist, debounceMs);

    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [draft, storageKey, debounceMs]);

  /** Drop-in replacement for a regular useState setter. */
  const setDraft = useCallback(
    (updater: T | ((prev: T) => T)) =>
      _setDraft((prev) =>
        typeof updater === 'function' ? (updater as (p: T) => T)(prev) : updater,
      ),
    [],
  );

  /**
   * Call after a successful save.
   * Removes the active operator's stored draft and resets the form.
   */
  const clearDraft = useCallback(
    (resetTo?: Partial<T>) => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      skipWriteRef.current = true;
      try {
        localStorage.removeItem(storageKey);
      } catch {
        /* ignore */
      }
      setHasDraft(false);
      _setDraft({ ...initialRef.current, ...resetTo });
    },
    [storageKey],
  );

  /**
   * "Discard draft" action — removes active operator's storage and resets form.
   */
  const discardDraft = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    skipWriteRef.current = true;
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
    setHasDraft(false);
    _setDraft(initialRef.current);
  }, [storageKey]);

  return { draft, setDraft, hasDraft, clearDraft, discardDraft };
}
