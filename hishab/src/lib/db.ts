import Dexie, { type Table } from 'dexie';
import { TABLES, TABLE_NAMES, type TableName, type BaseRow } from './schema';

let current: Dexie | null = null;
const DB_VERSION = 2;

export function dbName(userId: string) {
  return `hishab_${userId}`;
}

export function openDb(userId: string): Dexie {
  if (current && current.name === dbName(userId)) return current;
  current?.close();
  const db = new Dexie(dbName(userId));
  const stores: Record<string, string> = {};
  for (const t of TABLE_NAMES) {
    const extra = (TABLES[t] as { indexes?: string[] }).indexes ?? [];
    stores[t] = ['id', '_dirty', 'updatedAt', ...extra].join(', ');
  }
  // bump when a table is added (v2: emis)
  db.version(DB_VERSION).stores(stores);
  current = db;
  return db;
}

export function db(): Dexie {
  if (!current) throw new Error('Database not open');
  return current;
}

export function table<T extends BaseRow = BaseRow>(t: TableName): Table<T, string> {
  return db().table(t);
}

export async function deleteLocalDb(userId: string) {
  if (current?.name === dbName(userId)) { current.close(); current = null; }
  await Dexie.delete(dbName(userId));
}
