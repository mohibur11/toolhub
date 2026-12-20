import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Archive, ArchiveRestore, List, Trash2 } from 'lucide-react';
import { Button, Field, Input, Segmented, Sheet, IconBadge, cx } from './ui';
import { useToast } from './toast';
import { CATEGORY_ICONS, COLORS } from './icons';
import { categoryUses, saveCategory, setCategoryArchived } from '@/lib/categories';
import { restore, softDelete } from '@/lib/repo';
import type { Category } from '@/lib/schema';

type Kind = 'expense' | 'income';

export function CategoryForm({ open, onClose, editing, kind: presetKind = 'expense', onSaved }: {
  open: boolean; onClose(): void; editing?: Category | null; kind?: Kind; onSaved?(c: Category): void;
}) {
  const toast = useToast();
  const navigate = useNavigate();
  const [kind, setKind] = useState<Kind>(presetKind);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('Tag');
  const [color, setColor] = useState(COLORS[3]);
  const [uses, setUses] = useState<number | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!open) return;
    setErr(''); setUses(null);
    if (editing) {
      setKind(editing.kind); setName(editing.name); setIcon(editing.icon || 'Tag'); setColor(editing.color || COLORS[3]);
      void categoryUses(editing.id).then(setUses);
    } else {
      setKind(presetKind); setName(''); setIcon('Tag'); setColor(COLORS[(Math.random() * COLORS.length) | 0]);
    }
  }, [open, editing, presetKind]);

  async function save() {
    const r = await saveCategory({ id: editing?.id, name, kind, icon, color });
    if (typeof r === 'string') return setErr(r);
    toast({ message: editing ? 'Category updated' : `Category ${r.name} added` });
    onSaved?.(r);
    onClose();
  }
  async function toggleHidden() {
    if (!editing) return;
    await setCategoryArchived(editing.id, !editing.archived);
    toast({ message: editing.archived ? `${editing.name} is back in the lists` : `${editing.name} hidden from the lists (past entries keep it)` });
    onClose();
  }
  async function remove() {
    if (!editing) return;
    await softDelete('categories', editing.id);
    toast({ message: 'Category deleted', action: { label: 'Undo', run: () => void restore('categories', editing.id) } });
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit category' : 'New category'}
      footer={
        <div className="flex gap-2">
          {editing && <Button variant="secondary" onClick={toggleHidden} title={editing.archived ? 'Show in lists again' : 'Hide from lists'} aria-label={editing.archived ? 'Show in lists again' : 'Hide from lists'}>{editing.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}</Button>}
          {editing && uses === 0 && <Button variant="danger" onClick={remove} aria-label="Delete category"><Trash2 size={16} /></Button>}
          <Button className="flex-1" size="lg" onClick={save}>{editing ? 'Save changes' : 'Add category'}</Button>
        </div>
      }>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-5">
        <div className="flex items-center gap-3">
          <IconBadge icon={icon} color={color} size={48} />
          <div className="flex-1"><Field label="Name"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'expense' ? 'e.g. Pet care' : 'e.g. Tuition'} /></Field></div>
        </div>
        {editing
          ? <p className="text-sm text-slate-500">{kind === 'expense' ? 'Expense' : 'Income'} category{uses !== null && ` · used by ${uses} ${uses === 1 ? 'entry' : 'entries'}`}{uses ? ' (hide it instead of deleting)' : ''}</p>
          : <Segmented<Kind> value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]} />}
        <div>
          <span className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Icon</span>
          <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-10">
            {CATEGORY_ICONS.map((i) => (
              <button type="button" key={i} aria-label={i} onClick={() => setIcon(i)}
                className={cx('flex items-center justify-center rounded-xl p-1 transition', icon === i ? 'ring-2 ring-brand-500' : 'hover:bg-slate-50 dark:hover:bg-slate-800')}>
                <IconBadge icon={i} color={icon === i ? color : '#94a3b8'} size={32} />
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Color</span>
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button type="button" key={c} onClick={() => setColor(c)} aria-label={c}
                className={cx('h-8 w-8 rounded-full transition', color === c ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900' : 'hover:scale-110')}
                style={{ background: c }} />
            ))}
          </div>
        </div>
        {editing && (
          <Button type="button" variant="ghost" size="sm" onClick={() => { onClose(); navigate(`/transactions?cat=${editing.id}`); }}><List size={14} /> See its entries</Button>
        )}
        {err && <p className="text-sm font-medium text-rose-600">{err}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Sheet>
  );
}
