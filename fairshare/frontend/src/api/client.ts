// The UI calls `api(action, payload)` for reads and for actions that need a connection; changes that can wait
// go through the outbox (offline/save.ts) and are sent by the sync engine with `syncDataApi`. Both run in the
// app against Google directly (src/data/actions.ts); there is no server.
import type { ApiAction, ApiActions, ApiErrorCode } from '@shared/types';
import { APP_URL } from '../config';
import { createDataApi, type DataApi } from '../data/actions';
import { ApiError } from '../data/errors';
import { googleApi, resetGoogleCaches } from '../google/api';
import { fetchAccount } from '../google/auth';
import { newId } from '../lib/id';

export class ApiCallError extends Error {
  constructor(
    public code: ApiErrorCode,
    message: string,
    /** The request never reached Google (no connection). */
    public network = false,
  ) {
    super(message);
  }
}

let data: DataApi | null = null;
const dataApi = () => (data ??= createDataApi({ google: googleApi, account: fetchAccount, appUrl: APP_URL }));

/** While the sync engine sends a change, "now" is the moment the change was made. */
export const syncClock: { ts: string | null } = { ts: null };
let syncData: DataApi | null = null;
export const syncDataApi = (): DataApi =>
  (syncData ??= createDataApi({
    google: googleApi,
    account: fetchAccount,
    appUrl: APP_URL,
    now: () => syncClock.ts ?? new Date().toISOString(),
    newId,
  }));

/** Forget everything cached for the current Google account (sign-out, switching accounts, a name change). */
export function resetApi() {
  data = null;
  syncData = null;
  resetGoogleCaches();
}

/** Your name changed (through the sync engine): read it again, or opening a group would write the old one back. */
export function forgetProfile() {
  data = null;
}

let needsSignInHandler: (() => void) | null = null;
export function onNeedsSignIn(fn: () => void) {
  needsSignInHandler = fn;
}
export const reportNeedsSignIn = () => needsSignInHandler?.();

export async function api<A extends ApiAction>(action: A, payload: ApiActions[A]['req']): Promise<ApiActions[A]['res']> {
  const run = dataApi()[action] as (req: ApiActions[A]['req']) => Promise<ApiActions[A]['res']>;
  try {
    return await run(payload);
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.code === 'NEEDS_SIGNIN') needsSignInHandler?.();
      throw new ApiCallError(e.code, e.message, e.network);
    }
    throw new ApiCallError('INTERNAL', e instanceof Error ? e.message : String(e));
  }
}
