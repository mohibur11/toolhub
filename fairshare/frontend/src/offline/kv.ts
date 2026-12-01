// A small key-value store for data kept on this device. In the app it is IndexedDB (kept across restarts, and on
// Android inside the app's private storage); tests use the in-memory version.
import { createStore, del, get, set } from 'idb-keyval';

export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
}

export function memoryKV(): KV & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async get<T>(key: string) {
      const v = data.get(key);
      return v === undefined ? undefined : (structuredClone(v) as T);
    },
    async set(key, value) {
      data.set(key, structuredClone(value));
    },
    async del(key) {
      data.delete(key);
    },
  };
}

let store: ReturnType<typeof createStore> | null = null;

/** IndexedDB, or memory if this browser has none (private mode in some browsers): then nothing outlives the tab. */
export function deviceKV(): KV {
  if (typeof indexedDB === 'undefined') return memoryKV();
  store ??= createStore('fairshare', 'kv');
  const s = store;
  const fallback = memoryKV();
  return {
    get: <T>(key: string) => get<T>(key, s).catch(() => fallback.get<T>(key)),
    set: (key, value) => set(key, value, s).catch(() => fallback.set(key, value)),
    del: (key) => del(key, s).catch(() => fallback.del(key)),
  };
}
