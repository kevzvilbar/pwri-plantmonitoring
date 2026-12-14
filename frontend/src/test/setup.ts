import "@testing-library/jest-dom";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

for (const storageName of ["localStorage", "sessionStorage"] as const) {
  const globalRecord = globalThis as Record<string, unknown>;
  const existing = globalRecord[storageName] as Partial<Storage> | undefined;
  if (!existing || typeof existing.setItem !== "function") {
    const memoryStorage = createMemoryStorage();
    Object.defineProperty(globalThis, storageName, {
      configurable: true,
      writable: true,
      value: memoryStorage,
    });
    if (typeof window !== "undefined") {
      Object.defineProperty(window, storageName, {
        configurable: true,
        writable: true,
        value: memoryStorage,
      });
    }
  }
}

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
