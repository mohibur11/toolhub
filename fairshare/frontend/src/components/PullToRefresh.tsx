import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { isOnline } from '../offline/online';
import { sync } from '../offline/runtime';
import { dialogOpen } from '../platform/back';
import { useToast } from './Toast';
import { Icon, Spinner } from './ui';

/** How far (after the drag resistance) the page must be pulled before letting go refreshes it. */
const TRIGGER = 64;
const MAX = 96;

const typing = () => {
  const el = document.activeElement;
  return !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
};

/**
 * Swipe down at the top of the page to send waiting changes and fetch the latest from Google: groups other people
 * changed, or a group you opened on another device. Touch screens only. The browser's own pull-to-refresh (a full
 * reload) is turned off in index.css, so the two don't both run.
 */
export function PullToRefresh() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    const refresh = async () => {
      if (!isOnline()) return toast.info('You’re offline. This is what’s saved on this device.');
      busy.current = true;
      setRefreshing(true);
      const started = Date.now();
      try {
        // Send first, so the fresh copy already has this device's changes in it.
        await sync.kick();
        await queryClient.refetchQueries({ type: 'active' });
        const failed = queryClient
          .getQueryCache()
          .findAll({ type: 'active' })
          .some((q) => q.state.status === 'error' && q.state.errorUpdatedAt >= started);
        if (failed) toast.error('Couldn’t refresh. Check your connection and try again.');
      } finally {
        // Keep the spinner up briefly, so a fast refresh doesn't look like nothing happened.
        await new Promise((r) => setTimeout(r, Math.max(0, 400 - (Date.now() - started))));
        busy.current = false;
        setRefreshing(false);
      }
    };

    let tracking = false;
    let startX = 0;
    let startY = 0;
    let dist = 0;
    const stop = () => {
      tracking = false;
      dist = 0;
      setPull(0);
    };
    const onStart = (e: TouchEvent) => {
      tracking = !busy.current && e.touches.length === 1 && window.scrollY <= 0 && !dialogOpen() && !typing();
      if (!tracking) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dist = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      // Scrolling the page, or a sideways swipe (the tabs): not a pull.
      if (window.scrollY > 0 || (dist === 0 && Math.abs(dx) > Math.abs(dy))) return stop();
      dist = Math.min(MAX, Math.max(0, dy * 0.5));
      setPull(dist);
    };
    const onEnd = () => {
      if (!tracking) return;
      const go = dist >= TRIGGER;
      stop();
      if (go) void refresh();
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', stop);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', stop);
    };
  }, [queryClient, toast]);

  const shown = refreshing ? TRIGGER : pull;
  if (!shown) return null;
  const ready = refreshing || pull >= TRIGGER;
  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-20 flex justify-center"
      style={{
        top: 'calc(env(safe-area-inset-top) + 3.5rem)',
        transform: `translateY(${shown - 44}px)`,
        opacity: Math.min(1, shown / TRIGGER),
        transition: pull ? 'none' : 'transform 200ms, opacity 200ms',
      }}
      role={refreshing ? 'status' : undefined}
      aria-label={refreshing ? 'Refreshing' : undefined}
    >
      <div
        className={`flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-md ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700 ${
          ready ? 'text-brand-600 dark:text-brand-400' : 'text-slate-400'
        }`}
      >
        {refreshing ? (
          <Spinner className="h-5 w-5" />
        ) : (
          <div style={{ transform: `rotate(${pull * 4}deg)` }}>
            <Icon name="refresh" className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}
