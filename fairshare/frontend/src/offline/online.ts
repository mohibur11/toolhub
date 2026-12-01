// Whether the device has a connection. The browser's online/offline events cover the web; the Android app also
// reports changes from the system (platform/native.ts calls setOnline).
import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

let online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
const listeners = new Set<() => void>();

export function setOnline(value: boolean): void {
  if (online === value) return;
  online = value;
  onlineManager.setOnline(value);
  listeners.forEach((fn) => fn());
}

export const isOnline = (): boolean => online;

export function onOnlineChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => setOnline(true));
  window.addEventListener('offline', () => setOnline(false));
}

export function useOnline(): boolean {
  return useSyncExternalStore(onOnlineChange, isOnline, () => true);
}
