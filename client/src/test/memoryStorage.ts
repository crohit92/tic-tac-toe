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
