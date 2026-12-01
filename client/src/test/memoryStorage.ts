// In-memory stand-in for window.localStorage, for unit tests that run without a DOM.
export function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    key(index: number) {
      return [...items.keys()][index] ?? null;
    },
    getItem(key: string) {
      return items.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      items.set(key, String(value));
    },
    removeItem(key: string) {
      items.delete(key);
    },
    clear() {
      items.clear();
    },
  };
}

// Replaces globalThis.localStorage with a fresh in-memory store. jsdom defines localStorage as a getter
// only, so a plain assignment is not allowed there.
export function installMemoryStorage(): void {
  Object.defineProperty(globalThis, "localStorage", {
    value: memoryStorage(),
    configurable: true,
    writable: true,
  });
}
