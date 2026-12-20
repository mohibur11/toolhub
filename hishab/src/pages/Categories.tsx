import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Hash, List, Plus, Trash2 } from 'lucide-react';
import { useFinance } from '@/lib/finance';
import { money, monthKey, today } from '@/lib/format';
import { usePrefs } from '@/state/prefs';
import { createTag, deleteTag, renameTag, tagList, useCreatedTags, type TagInfo } from '@/lib/tags';
import { CategoryForm } from '@/components/CategoryForm';
import { Button, Card, EmptyState, Field, IconBadge, Input, PageHeader, Segmented, Sheet } from '@/components/ui';
import { useToast } from '@/components/toast';
import type { Category } from '@/lib/schema';

type Tab = 'expense' | 'income' | 'tags';

export default function Categories() {
  const f = useFinance();
  const { hide } = usePrefs();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('expense');
  const [form, setForm] = useState<{ open: boolean; editing: Category | null }>({ open: false, editing: null });
  const [tagSheet, setTagSheet] = useState<{ open: boolean; tag: TagInfo | null }>({ open: false, tag: null });
  const createdTags = useCreatedTags();
  const tags = useMemo(() => tagList(f.transactions, createdTags), [f.transactions, createdTags]);
  const month = monthKey(today());

  const stats = useMemo(() => {
    const m = new Map<string, { count: number; month: number }>();
    for (const t of f.transactions) {
      if (!t.categoryId) continue;
      const s = m.get(t.categoryId) ?? { count: 0, month: 0 };
      s.count++; if (t.date.startsWith(month)) s.month += t.amount;
      m.set(t.categoryId, s);
    }
    return m;
  }, [f.transactions, month]);

  const kind = tab === 'income' ? 'income' : 'expense';
  const list = f.categories.filter((c) => c.kind === kind);
  const shown = list.filter((c) => !c.archived), hidden = list.filter((c) => c.archived);

  const row = (c: Category) => {
    const s = stats.get(c.id);
    return (
      <button key={c.id} onClick={() => setForm({ open: true, editing: c })}
        className={`flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60 ${c.archived ? 'opacity-60' : ''}`}>
        <IconBadge icon={c.icon} color={c.color} size={38} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{c.name}</div>
          <div className="truncate text-xs text-slate-500">{s ? `${s.count} ${s.count === 1 ? 'entry' : 'entries'}` : 'Not used yet'}{c.archived ? ' · hidden' : ''}</div>
        </div>
        {s && s.month > 0 && <div className="tabular text-right text-sm"><div className="font-medium">{money(s.month, { hide, decimals: false })}</div><div className="text-[11px] text-slate-400">this month</div></div>}
      </button>
    );
  };

  return (
    <div>
      <PageHeader title="Categories & tags" subtitle="One category per entry, as many tags as you like"
        action={tab === 'tags'
          ? <Button onClick={() => setTagSheet({ open: true, tag: null })}><Plus size={16} /> Tag</Button>
          : <Button onClick={() => setForm({ open: true, editing: null })}><Plus size={16} /> Category</Button>} />
      <div className="mb-4 sm:w-96">
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'expense', label: 'Spending' }, { value: 'income', label: 'Income' }, { value: 'tags', label: 'Tags' }]} />
      </div>

      {tab !== 'tags' ? (
        <div className="space-y-4">
          <Card className="p-2">{shown.map(row)}</Card>
          {hidden.length > 0 && (
            <section>
              <h2 className="mb-2 px-1 text-sm font-semibold text-slate-500 dark:text-slate-400">Hidden from lists</h2>
              <Card className="p-2">{hidden.map(row)}</Card>
            </section>
          )}
        </div>
      ) : tags.length === 0 ? (
        <Card><EmptyState icon="Tag" title="No tags yet" text="Tags group entries across categories: a trip, a wedding, one person's costs. Add them on any entry, or create one here." action={<Button onClick={() => setTagSheet({ open: true, tag: null })}><Plus size={16} /> Create a tag</Button>} /></Card>
      ) : (
        <Card className="p-2">
          {tags.map((t) => (
            <button key={t.key} onClick={() => setTagSheet({ open: true, tag: t })} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60">
              <span className="flex h-[38px] w-[38px] items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"><Hash size={18} /></span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{t.name}</div>
                <div className="truncate text-xs text-slate-500">{t.count ? `${t.count} ${t.count === 1 ? 'entry' : 'entries'}` : 'Not used yet'}</div>
              </div>
              {(t.spent > 0 || t.received > 0) && (
                <div className="tabular text-right text-sm">
                  {t.spent > 0 && <div className="font-medium text-rose-600 dark:text-rose-400">{money(t.spent, { hide, decimals: false })}</div>}
                  {t.received > 0 && <div className="text-xs text-emerald-600 dark:text-emerald-400">+{money(t.received, { hide, decimals: false })}</div>}
                </div>
              )}
            </button>
          ))}
        </Card>
      )}

      <CategoryForm open={form.open} editing={form.editing} kind={kind} onClose={() => setForm((x) => ({ ...x, open: false }))} />
      <TagSheet open={tagSheet.open} tag={tagSheet.tag} onClose={() => setTagSheet((x) => ({ ...x, open: false }))}
        onSee={(name) => { setTagSheet((x) => ({ ...x, open: false })); navigate(`/transactions?tag=${encodeURIComponent(name)}&all=1`); }} />
    </div>
  );
}

/** Create a tag, or rename / delete one everywhere. */
function TagSheet({ open, tag, onClose, onSee }: { open: boolean; tag: TagInfo | null; onClose(): void; onSee(name: string): void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { if (open) { setName(tag?.name ?? ''); setErr(''); } }, [open, tag]);

  async function save() {
    if (!name.trim()) return setErr('Give the tag a name');
    if (tag) {
      if (name.trim() !== tag.name) { await renameTag(tag.name, name); toast({ message: `Renamed to #${name.trim()} on ${tag.count} ${tag.count === 1 ? 'entry' : 'entries'}` }); }
    } else {
      if (!(await createTag(name))) return setErr('That tag exists already');
      toast({ message: `Tag #${name.trim()} created` });
    }
    onClose();
  }
  async function remove() {
    if (!tag) return;
    const undo = await deleteTag(tag.name);
    toast({ message: `#${tag.name} removed${tag.count ? ` from ${tag.count} ${tag.count === 1 ? 'entry' : 'entries'}` : ''}`, action: { label: 'Undo', run: () => void undo() } });
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title={tag ? `#${tag.name}` : 'New tag'}
      footer={<div className="flex gap-2">{tag && <Button variant="danger" onClick={remove} aria-label="Delete tag"><Trash2 size={16} /></Button>}<Button className="flex-1" size="lg" onClick={save}>{tag ? 'Save' : 'Create tag'}</Button></div>}>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-4">
        <Field label={tag ? 'Name (renames it on every entry)' : 'Name'}><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Cox's Bazar trip" /></Field>
        {tag && <p className="text-sm text-slate-500">{tag.count ? `On ${tag.count} ${tag.count === 1 ? 'entry' : 'entries'}.` : 'Not used on any entry yet.'} Deleting removes the tag only; the entries stay.</p>}
        {tag && tag.count > 0 && <Button type="button" variant="ghost" size="sm" onClick={() => onSee(tag.name)}><List size={14} /> See its entries and total</Button>}
        {err && <p className="text-sm font-medium text-rose-600">{err}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
