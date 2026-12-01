// The back gesture closing dialogs on the website: each open dialog is one browser-history step.
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

/** Just enough of a browser's history: pushState is instant, back() fires popstate a moment later. */
class FakeHistory {
  entries: unknown[] = [{ idx: 0 }];
  index = 0;
  constructor(private readonly win: EventTarget) {}
  get state() {
    return this.entries[this.index];
  }
  pushState(state: unknown) {
    this.entries.splice(this.index + 1);
    this.entries.push(state);
    this.index++;
  }
  replaceState(state: unknown) {
    this.entries[this.index] = state;
  }
  back() {
    setTimeout(() => {
      if (this.index === 0) return;
      this.index--;
      this.win.dispatchEvent(new Event('popstate'));
    }, 0);
  }
}

const tick = () => new Promise((r) => setTimeout(r, 5));
let history: FakeHistory;
let back: typeof import('./back');

beforeAll(async () => {
  const win = new EventTarget() as EventTarget & { history?: FakeHistory };
  history = new FakeHistory(win);
  win.history = history;
  (globalThis as { window?: unknown }).window = win;
  back = await import('./back');
});

beforeEach(() => {
  history.entries = [{ idx: 0 }];
  history.index = 0;
});

/** A dialog as the Modal component uses it: register on open, unregister when it closes. */
function openDialog() {
  const d = { open: true, unregister: () => {} };
  d.unregister = back.onBack(() => {
    d.open = false;
    d.unregister(); // React runs the effect cleanup after the dialog closes
  });
  return d;
}

describe('back closes dialogs on the website', () => {
  it('back gesture closes the open dialog and stays on the page', async () => {
    const d = openDialog();
    expect(history.entries).toHaveLength(2);
    history.back();
    await tick();
    expect(d.open).toBe(false);
    expect(history.index).toBe(0);
    expect(back.dialogOpen()).toBe(false);
  });

  it('closing in the app removes its history step, and the next back still works', async () => {
    const d = openDialog();
    d.open = false;
    d.unregister();
    await tick();
    expect(history.index).toBe(0);
    const e = openDialog();
    history.back();
    await tick();
    expect(e.open).toBe(false); // not swallowed as the app's own step
  });

  it("doesn't undo a page change made while the dialog was open", async () => {
    const d = openDialog();
    history.replaceState({ idx: 0, page: 'group' }); // e.g. "create group" opens the new group
    d.open = false;
    d.unregister();
    await tick();
    expect(history.state).toEqual({ idx: 0, page: 'group' });
  });

  it('nested dialogs close one per back', async () => {
    const a = openDialog();
    const b = openDialog();
    history.back();
    await tick();
    expect([a.open, b.open]).toEqual([true, false]);
    history.back();
    await tick();
    expect(a.open).toBe(false);
    expect(history.index).toBe(0);
  });
});
