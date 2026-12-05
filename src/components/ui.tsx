import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { href, type Route } from '../lib/route';
import { IconBook, IconClose, IconPlan, IconProgress, IconToday } from './icons';

// Toast: one short message at a time.
let pushToast: (msg: string) => void = () => {};

export function toast(msg: string) {
  pushToast(msg);
}

export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    pushToast = (m) => {
      setMsg(m);
      clearTimeout(timer);
      timer = setTimeout(() => setMsg(null), 3200);
    };
    return () => clearTimeout(timer);
  }, []);
  if (!msg) return null;
  return (
    <div class="toast" role="status" aria-live="polite">
      {msg}
    </div>
  );
}

const TABS: { route: Route; label: string; Icon: typeof IconToday }[] = [
  { route: 'today', label: 'Today', Icon: IconToday },
  { route: 'plan', label: 'Plan', Icon: IconPlan },
  { route: 'progress', label: 'Progress', Icon: IconProgress },
  { route: 'exercises', label: 'Exercises', Icon: IconBook },
];

export function TabBar({ route }: { route: Route }) {
  return (
    <nav class="tabbar" aria-label="Main">
      <div class="tabbar-inner">
        {TABS.map(({ route: r, label, Icon }) => (
          <a href={href(r)} class={`tab${route === r ? ' active' : ''}`} aria-current={route === r ? 'page' : undefined}>
            <Icon />
            {label}
          </a>
        ))}
      </div>
    </nav>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div class="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div class="sheet-top">
          <span class="dateline">{title}</span>
          <button type="button" class="icon-btn" aria-label="Close" onClick={onClose}>
            <IconClose />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
