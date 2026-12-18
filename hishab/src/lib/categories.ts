import { table } from './db';
import { upsert } from './repo';
import type { Category } from './schema';

/** Find a category by name, creating it the first time (seeded users already have most). */
export async function categoryId(name: string, kind: 'expense' | 'income', icon = 'Tag', color = '#64748b') {
  const all = await table<Category>('categories').toArray();
  const found = all.find((c) => !c.deleted && c.kind === kind && c.name === name);
  if (found) return found.id;
  const c = await upsert<Category>('categories', { name, kind, icon, color, parentId: '', archived: false, sort: 99 });
  return c.id;
}
