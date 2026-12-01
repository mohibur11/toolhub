// What the back button closes first: open dialogs register here, newest on top.
// - Android app (Capacitor): its back-button handler calls closeTopDialog().
// - Website and the app installed from Chrome: each open dialog adds a step to the browser history, so the phone's
//   back gesture (or the browser's back button) closes the dialog instead of leaving the page.
import { isNative } from './index';

const DIALOG = 'fairshareDialog';

interface Entry {
  close: () => void;
  /** How many dialogs were open with this one; matches the history step it added on the website. */
  depth: number;
}

const stack: Entry[] = [];
let ignorePops = 0;
let listening = false;

const dialogDepth = (): number => {
  const d = (window.history.state as Record<string, unknown> | null)?.[DIALOG];
  return typeof d === 'number' ? d : 0;
};

/** Back pressed on the website: close the dialogs above the history step we're on now (normally just the newest). */
function onPopState() {
  if (ignorePops > 0) {
    ignorePops--;
    return;
  }
  const depth = dialogDepth();
  while (stack.length && stack[stack.length - 1].depth > depth) stack.pop()!.close();
}

/** Register a close action while a dialog is open; returns how to unregister it (when the dialog closes). */
export function onBack(close: () => void): () => void {
  const web = !isNative();
  const entry: Entry = { close, depth: stack.length + 1 };
  stack.push(entry);
  if (web) {
    if (!listening) {
      window.addEventListener('popstate', onPopState);
      listening = true;
    }
    // Same address, so the router doesn't notice; its own state is kept.
    window.history.pushState({ ...((window.history.state as object | null) ?? {}), [DIALOG]: entry.depth }, '');
  }
  return () => {
    const i = stack.lastIndexOf(entry);
    if (i < 0) return; // closed by back: its history step is already gone
    stack.splice(i, 1);
    // Closed in the app (X, Save…): remove its history step too, unless the app went to another page meanwhile.
    if (web && dialogDepth() === entry.depth) {
      ignorePops++;
      window.history.back();
    }
  };
}

/** Whether a dialog is open (pull-to-refresh stays off then). */
export function dialogOpen(): boolean {
  return stack.length > 0;
}

/** Close the newest dialog, if any. */
export function closeTopDialog(): boolean {
  const close = stack[stack.length - 1]?.close;
  if (!close) return false;
  close();
  return true;
}
