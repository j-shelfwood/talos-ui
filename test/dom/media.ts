/** A controllable matchMedia: `flip(query, matches)` fires the change listeners. */
export function installMedia() {
  const state = new Map<string, boolean>();
  const listeners = new Map<string, Set<(e: { matches: boolean }) => void>>();
  const saved = globalThis.matchMedia;
  const mm = (q: string) => ({
    get matches() {
      return state.get(q) ?? false;
    },
    media: q,
    addEventListener: (_t: string, l: (e: { matches: boolean }) => void) => {
      if (!listeners.has(q)) listeners.set(q, new Set());
      listeners.get(q)!.add(l);
    },
    removeEventListener: (_t: string, l: (e: { matches: boolean }) => void) => listeners.get(q)?.delete(l),
  });
  Object.defineProperty(globalThis, "matchMedia", { value: mm, configurable: true, writable: true });
  return {
    flip(q: string, matches: boolean) {
      state.set(q, matches);
      for (const l of listeners.get(q) ?? []) l({ matches });
    },
    listenerCount: (q: string) => listeners.get(q)?.size ?? 0,
    restore() {
      Object.defineProperty(globalThis, "matchMedia", { value: saved, configurable: true, writable: true });
    },
  };
}
