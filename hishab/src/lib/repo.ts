import { useLiveQuery } from 'dexie-react-hooks';
import { table } from './db';
import { requestSync } from './sync';
import type { BaseRow, TableName } from './schema';

export const uid = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

export async function upsert<T extends BaseRow>(t: TableName, data: Partial<T> & Record<string, unknown>): Promise<T> {
  const tbl = table<T>(t);
  const existing = data.id ? await tbl.get(data.id) : undefined;
  const now = nowIso();
  const row = {
    ...(existing ?? {}),
    ...data,
    id: data.id ?? uid(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deleted: data.deleted ?? existing?.deleted ?? false,
    _dirty: 1,
  } as T;
  await tbl.put(row);
  requestSync();
  return row;
}

export async function bulkInsert<T extends BaseRow>(t: TableName, rows: Partial<T>[]) {
  const now = nowIso();
  await table<T>(t).bulkPut(rows.map((r) => ({ ...r, id: r.id ?? uid(), createdAt: now, updatedAt: now, deleted: false, _dirty: 1 }) as T));
  requestSync();
}

export const softDelete = (t: TableName, id: string) => upsert(t, { id, deleted: true });
export const restore = (t: TableName, id: string) => upsert(t, { id, deleted: false });

/** Live list of non-deleted rows. */
export function useRows<T extends BaseRow>(t: TableName, deps: unknown[] = []): T[] | undefined {
  return useLiveQuery(async () => (await table<T>(t).toArray()).filter((r) => !r.deleted), [t, ...deps]);
}
