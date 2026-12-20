import { table } from './db';
import { upsert } from './repo';
import type { BaseRow, Category } from './schema';

/** Find a category by name, creating it the first time (seeded users already have most). */
export async function categoryId(name: string, kind: 'expense' | 'income', icon = 'Tag', color = '#64748b') {
  const all = await table<Category>('categories').toArray();
  const found = all.find((c) => !c.deleted && c.kind === kind && c.name === name);
  if (found) return found.id;
  const c = await upsert<Category>('categories', { name, kind, icon, color, parentId: '', archived: false, sort: 99 });
  return c.id;
}

/** How many entries, budgets, repeating entries and EMIs use a category (it can only be deleted at 0). */
export async function categoryUses(id: string) {
  const n = async (t: 'transactions' | 'budgets' | 'recurring' | 'emis') =>
    (await table<BaseRow & { categoryId: string }>(t).toArray()).filter((r) => !r.deleted && r.categoryId === id).length;
  return (await n('transactions')) + (await n('budgets')) + (await n('recurring')) + (await n('emis'));
}

export type CategoryInput = Pick<Category, 'name' | 'kind' | 'icon' | 'color'> & { id?: string };

/** Add or edit a category. Returns an error message instead when the name is empty or taken. */
export async function saveCategory(c: CategoryInput): Promise<Category | string> {
  const name = c.name.trim().replace(/\s+/g, ' ');
  if (!name) return 'Give the category a name';
  const all = (await table<Category>('categories').toArray()).filter((x) => !x.deleted && x.kind === c.kind && x.id !== c.id);
  if (all.some((x) => x.name.toLowerCase() === name.toLowerCase())) return `There's already a${c.kind === 'income' ? 'n income' : 'n expense'} category called ${name}`;
  return upsert<Category>('categories', {
    ...(c.id ? { id: c.id } : { parentId: '', archived: false, sort: 100 + all.length }),
    name, kind: c.kind, icon: c.icon || 'Tag', color: c.color || '#64748b',
  });
}

export const setCategoryArchived = (id: string, archived: boolean) => upsert<Category>('categories', { id, archived });
