import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDraft } from './useDraft';
import { usePlantStore } from '@/store/plantStore';

describe('useDraft (per-operator isolation)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    usePlantStore.setState({ activeOperatorId: 'op-a' });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps a meter edit when moving to another asset immediately and removes it after save', () => {
    const open = () => renderHook(() => useDraft('well:u1:p1:w1:today', { value: '' }, { debounceMs: 0 }));
    const first = open();
    act(() => first.result.current.setDraft({ value: '102.4' }));
    first.unmount();
    const second = open();
    expect(second.result.current.draft.value).toBe('102.4');
    act(() => second.result.current.clearDraft());
    second.unmount();
    expect(open().result.current.draft.value).toBe('');
  });

  it('isolates drafts per activeOperatorId so another operator never sees stale values', () => {
    const { result, rerender } = renderHook(() =>
      useDraft('well-reading-w1', { value: '' }, { debounceMs: 50 }),
    );

    // Operator A types a value and debounce saves under op-a's key
    act(() => {
      result.current.setDraft({ value: '1234.5' });
    });
    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(result.current.draft.value).toBe('1234.5');
    expect(localStorage.getItem('pwri-draft:op-a:well-reading-w1')).toBe('{"value":"1234.5"}');

    // Operator B switches in on the same shared phone
    act(() => {
      usePlantStore.getState().setActiveOperatorId('op-b');
    });
    rerender();
    expect(result.current.draft.value).toBe('');
    expect(result.current.hasDraft).toBe(false);

    // Operator B enters their own value
    act(() => {
      result.current.setDraft({ value: '9999.0' });
    });
    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(localStorage.getItem('pwri-draft:op-b:well-reading-w1')).toBe('{"value":"9999.0"}');
    expect(localStorage.getItem('pwri-draft:op-a:well-reading-w1')).toBe('{"value":"1234.5"}');

    // Operator B clears their own draft — Operator A's draft stays untouched
    act(() => {
      result.current.clearDraft();
    });
    expect(localStorage.getItem('pwri-draft:op-b:well-reading-w1')).toBeNull();
    expect(localStorage.getItem('pwri-draft:op-a:well-reading-w1')).toBe('{"value":"1234.5"}');

    // Switching back to Operator A restores Operator A's draft
    act(() => {
      usePlantStore.getState().setActiveOperatorId('op-a');
    });
    rerender();
    expect(result.current.draft.value).toBe('1234.5');
    expect(result.current.hasDraft).toBe(true);
  });

  it('supports scopeByOperator: false when explicitly opted out', () => {
    const { result } = renderHook(() =>
      useDraft('shared-key', { value: '' }, { debounceMs: 50, scopeByOperator: false }),
    );
    act(() => {
      result.current.setDraft({ value: '42' });
    });
    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(localStorage.getItem('pwri-draft:shared-key')).toBe('{"value":"42"}');
  });
});
