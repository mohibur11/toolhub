import { useMemo } from 'react';
import { table } from './db';
import { upsert, useRows } from './repo';
import type { Setting, Transaction } from './schema';

/* Tags: any number per entry, stored by name in the transaction's `tags` column ("Family, Trip"),
 * so the sheet stays readable. Matching ignores case. Tags you create before using them are kept
 * in the settings row "tags", so they show up as suggestions. */

const TAGS_ROW = 'tags';

/** A tag as typed: no commas (the separator) or leading #, single spaces, at most 40 characters. */
export const cleanTag = (t: string) => String(t ?? '').replace(/,/g, ' ').replace(/^#+/, '').replace(/\s+/g, ' ').trim().slice(0, 40);
export const tagKey = (t: string) => cleanTag(t).toLowerCase();

/** "Family, trip, family" → ["Family", "trip"] */
export function parseTags(s: string | undefined | null): string[] {
  const seen = new Set<string>(), out: string[] = [];
  for (const raw of String(s ?? '').split(',')) {
    const t = cleanTag(raw), k = t.toLowerCase();
    if (t && !seen.has(k)) { seen.add(k); out.push(t); }
  }
  return out;
}
export const joinTags = (tags: string[]) => parseTags(tags.join(',')).join(', ');
export const hasTag = (t: Pick<Transaction, 'tags'>, tag: string) => parseTags(t.tags).some((x) => x.toLowerCase() === tagKey(tag));

export interface TagInfo { name: string; key: string; count: number; spent: number; received: number }

/** Every tag: created ones and ones used on entries, most used first. */
export function tagList(txs: Transaction[], created: string[]): TagInfo[] {
  const m = new Map<string, TagInfo>();
  const add = (name: string) => { const k = name.toLowerCase(); if (!m.has(k)) m.set(k, { name, key: k, count: 0, spent: 0, received: 0 }); return m.get(k)!; };
  for (const name of created) if (cleanTag(name)) add(cleanTag(name));
  for (const t of txs) {
    if (t.deleted) continue;
    for (const name of parseTags(t.tags)) {
      const i = add(name); i.count++;
      if (t.type === 'expense') i.spent += Number(t.amount) || 0;
      else if (t.type === 'income') i.received += Number(t.amount) || 0;
    }
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Tags you created (may be unused yet). */
export function useCreatedTags(): string[] {
  const rows = useRows<Setting>('settings');
  return useMemo(() => {
    const v = rows?.find((r) => r.id === TAGS_ROW)?.value;
    return Array.isArray(v) ? v.map(String) : [];
  }, [rows]);
}
async function createdTags(): Promise<string[]> {
  const r = await table<Setting>('settings').get(TAGS_ROW);
  return r && !r.deleted && Array.isArray(r.value) ? (r.value as unknown[]).map(String) : [];
}
async function setCreatedTags(list: string[]) {
  await upsert<Setting>('settings', { id: TAGS_ROW, value: parseTags(list.join(',')), deleted: false });
}

/** Create a tag ahead of using it. False when empty or it exists already. */
export async function createTag(name: string) {
  const t = cleanTag(name);
  if (!t) return false;
  const list = await createdTags();
  const used = (await table<Transaction>('transactions').toArray()).some((x) => !x.deleted && hasTag(x, t));
  if (used || list.some((x) => x.toLowerCase() === t.toLowerCase())) return false;
  await setCreatedTags([...list, t]);
  return true;
}

async function rewrite(match: string, replace: (tags: string[]) => string[]) {
  const k = tagKey(match);
  const txs = (await table<Transaction>('transactions').toArray()).filter((t) => !t.deleted && parseTags(t.tags).some((x) => x.toLowerCase() === k));
  const before = txs.map((t) => ({ id: t.id, tags: t.tags }));
  for (const t of txs) await upsert<Transaction>('transactions', { id: t.id, tags: joinTags(replace(parseTags(t.tags))) });
  return before;
}

/** Rename everywhere (or merge into an existing tag of that name). */
export async function renameTag(from: string, to: string) {
  const t = cleanTag(to), fk = tagKey(from);
  if (!t) return;
  await rewrite(from, (tags) => tags.map((x) => (x.toLowerCase() === fk ? t : x)));
  const list = await createdTags();
  if (list.some((x) => x.toLowerCase() === fk)) await setCreatedTags(list.map((x) => (x.toLowerCase() === fk ? t : x)));
}

/** Remove a tag from every entry. Returns an undo. */
export async function deleteTag(name: string) {
  const k = tagKey(name);
  const before = await rewrite(name, (tags) => tags.filter((x) => x.toLowerCase() !== k));
  const list = await createdTags();
  await setCreatedTags(list.filter((x) => x.toLowerCase() !== k));
  return async () => {
    for (const b of before) await upsert<Transaction>('transactions', { id: b.id, tags: b.tags });
    if (list.some((x) => x.toLowerCase() === k)) await setCreatedTags(list);
  };
}
