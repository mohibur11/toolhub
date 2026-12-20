import { useMemo, useRef, useState } from 'react';
import { Hash, Plus, X } from 'lucide-react';
import { cleanTag, type TagInfo } from '@/lib/tags';
import { cx } from './ui';

/** Pick any number of tags: tap a suggestion, or type a new one and press Enter (or a comma). */
export function TagInput({ value, onChange, known }: { value: string[]; onChange(v: string[]): void; known: TagInfo[] }) {
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const chosen = useMemo(() => new Set(value.map((t) => t.toLowerCase())), [value]);
  const typed = cleanTag(text);
  const suggestions = useMemo(() => {
    const q = typed.toLowerCase();
    return known.filter((t) => !chosen.has(t.key) && (!q || t.key.includes(q))).slice(0, q ? 8 : 10);
  }, [known, chosen, typed]);
  const isNew = !!typed && !chosen.has(typed.toLowerCase()) && !known.some((t) => t.key === typed.toLowerCase());

  const add = (name: string) => {
    const t = cleanTag(name);
    if (!t || chosen.has(t.toLowerCase())) { setText(''); return; }
    // reuse the existing spelling of a known tag
    onChange([...value, known.find((k) => k.key === t.toLowerCase())?.name ?? t]);
    setText('');
    inputRef.current?.focus();
  };
  const remove = (name: string) => onChange(value.filter((t) => t.toLowerCase() !== name.toLowerCase()));

  return (
    <div>
      <span className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Tags <span className="normal-case tracking-normal text-slate-400">· optional, as many as you like</span></span>
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-white p-2 ring-1 ring-slate-200 focus-within:ring-2 focus-within:ring-brand-500 dark:bg-slate-900 dark:ring-slate-700">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pl-2.5 pr-1 text-sm font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
            #{t}
            <button type="button" aria-label={`Remove tag ${t}`} onClick={() => remove(t)} className="rounded-full p-0.5 hover:bg-brand-100 dark:hover:bg-brand-500/25"><X size={13} /></button>
          </span>
        ))}
        <input
          ref={inputRef}
          value={text}
          aria-label="Add a tag"
          placeholder={value.length ? 'Add another…' : 'Add a tag, e.g. Family, Trip'}
          onChange={(e) => { const v = e.target.value; if (v.includes(',')) { v.split(',').slice(0, -1).forEach(add); setText(v.split(',').pop() ?? ''); } else setText(v); }}
          onKeyDown={(e) => {
            // Enter only ever adds a tag here: it never submits the whole form
            if (e.key === 'Enter') { e.preventDefault(); if (typed) add(typed); }
            else if (e.key === 'Backspace' && !text && value.length) remove(value[value.length - 1]);
          }}
          className="min-w-[8rem] flex-1 bg-transparent px-1 py-1 text-sm outline-none placeholder:text-slate-400"
        />
      </div>
      {(suggestions.length > 0 || isNew) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {isNew && (
            <button type="button" onClick={() => add(typed)} className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-brand-700">
              <Plus size={12} /> Create “{typed}”
            </button>
          )}
          {suggestions.map((t) => (
            <button type="button" key={t.key} onClick={() => add(t.name)}
              className={cx('inline-flex items-center gap-0.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition', 'text-slate-600 ring-slate-200 hover:bg-slate-50 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800')}>
              <Hash size={11} />{t.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
