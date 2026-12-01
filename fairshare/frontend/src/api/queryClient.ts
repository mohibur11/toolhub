// The app's data cache. It is also kept on the device (IndexedDB), so groups open instantly, and with no
// connection, after the app restarts.
import { QueryClient } from '@tanstack/react-query';
import type { PersistedClient, Persister } from '@tanstack/react-query-persist-client';
import { deviceKV } from '../offline/kv';

const WEEK = 7 * 24 * 60 * 60_000;

export const queryClient = new QueryClient({
  defaultOptions: {
    // gcTime must outlive the saved copy, or unused groups would drop out of it.
    queries: { staleTime: 30_000, gcTime: WEEK, retry: 1, refetchOnWindowFocus: true },
  },
});

const CACHE_KEY = 'fairshare.queryCache';
const kv = deviceKV();

export const persister: Persister = {
  persistClient: (client: PersistedClient) => kv.set(CACHE_KEY, client),
  restoreClient: () => kv.get<PersistedClient>(CACHE_KEY),
  removeClient: () => kv.del(CACHE_KEY),
};

export const persistOptions = {
  persister,
  maxAge: WEEK,
  // Bump when the cached data's shape changes, so an old copy is dropped instead of misread.
  buster: 'v1',
  dehydrateOptions: {
    // Only finished, successful reads are worth keeping.
    shouldDehydrateQuery: (q: { state: { status: string } }) => q.state.status === 'success',
  },
};
