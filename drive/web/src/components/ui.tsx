import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ringGradient, ringMaal } from '../ring';
import { Icon } from './icons';

/** Profilbilde, med Skjold-ringen når `ring` er sann (ring-regelen bestemmes av serveren). */
export function Avatar({ name, url, ring, px = 32 }: { name: string; url?: string | null; ring?: boolean; px?: number }) {
  const [bad, setBad] = useState(false);
  const initial = (name || '?').trim().charAt(0).toUpperCase();
  const inner = url && !bad ? (
    <img src={url} alt="" onError={() => setBad(true)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
  ) : (
    <span style={{ fontSize: Math.max(10, px * 0.42), fontWeight: 700 }}>{initial}</span>
  );
  if (!ring) {
    return <span class="avatar" style={{ width: px, height: px }}>{inner}</span>;
  }
  const m = ringMaal(px);
  return (
    <span class="avatar-ring" style={{ width: px, height: px, padding: m.padding, background: ringGradient() }} title="Skjold-konto">
      <span class="avatar" style={{ width: '100%', height: '100%', boxShadow: `0 0 0 ${m.luft}px var(--bg)` }}>{inner}</span>
    </span>
  );
}

export function Modal({ title, onClose, children, wide, actions }: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean; actions?: ComponentChildren }) {
  const panel = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onClose);
  dismiss.current = onClose;
  useEffect(() => {
    const el = panel.current!;
    const old = document.activeElement as HTMLElement | null;
    if (!el.contains(old)) (el.querySelector<HTMLElement>('input:not(:disabled)') ?? el).focus({ preventScroll: true });
    const k = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open], .meny') || Array.from(document.querySelectorAll('.slor')).pop() !== el.parentElement) return;
      if (e.key === 'Escape' && !e.isComposing) {
        e.stopImmediatePropagation();
        dismiss.current();
      }
      if (e.key !== 'Tab') return;
      const items = Array.from(el.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],[tabindex="0"]'))
        .filter(node => !node.matches(':disabled') && node.getClientRects().length);
      const i = items.indexOf(document.activeElement as HTMLElement);
      if (i < 0 || (e.shiftKey ? i === 0 : i === items.length - 1)) {
        e.preventDefault();
        (items[e.shiftKey ? items.length - 1 : 0] ?? el).focus();
      }
    };
    window.addEventListener('keydown', k, true);
    return () => {
      window.removeEventListener('keydown', k, true);
      if (old?.isConnected && document.activeElement === document.body) old.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div class="slor" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div class={`modal${wide ? ' bred' : ''}`} ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button class="ikonknapp" onClick={onClose} aria-label="Lukk"><Icon name="close" /></button>
        </header>
        <div class="modal-innhold">{children}</div>
        {actions && <footer>{actions}</footer>}
      </div>
    </div>
  );
}

export interface MenuItem {
  label: string;
  icon?: string;
  onClick: () => void;
  danger?: boolean;
  hidden?: boolean;
}

/** Høyreklikkmeny (og «…»-meny). Plasseres ved musepekeren, innenfor vinduet. */
export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: (MenuItem | 'skille')[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  useEffect(() => {
    const el = ref.current!;
    const old = document.activeElement as HTMLElement | null;
    const place = () => setPos({
      x: Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - el.offsetHeight - 8)),
    });
    place();
    const buttons = Array.from(el.querySelectorAll('button'));
    buttons[0]?.focus({ preventScroll: true });
    const close = () => onClose();
    const k = (e: KeyboardEvent) => {
      const i = buttons.findIndex(b => b === document.activeElement);
      if (e.key === 'Tab') { close(); return; }
      if (!['ArrowDown','ArrowUp','Home','End','Escape'].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') { close(); old?.focus({ preventScroll: true }); return; }
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : i + (e.key === 'ArrowUp' ? -1 : 1);
      buttons[(n + buttons.length) % buttons.length]?.focus();
    };
    const resize = new ResizeObserver(place);
    resize.observe(el);
    window.addEventListener('resize', place);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', k, true);
    window.addEventListener('blur', close);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', k, true);
      window.removeEventListener('blur', close);
    };
  }, [x, y]);
  const shown = items.filter((i) => i === 'skille' || !i.hidden);
  return (
    <div class="meny" ref={ref} style={{ left: pos.x, top: pos.y }} onMouseDown={(e) => e.stopPropagation()} role="menu">
      {shown.map((i, n) =>
        i === 'skille' ? (
          <hr key={n} />
        ) : (
          <button key={n} role="menuitem" class={i.danger ? 'fare' : ''} onClick={() => { onClose(); i.onClick(); }}>
            {i.icon && <Icon name={i.icon} size={18} />}
            <span>{i.label}</span>
          </button>
        ),
      )}
    </div>
  );
}

export interface Toast {
  id: number;
  text: string;
  error?: boolean;
  action?: { label: string; run: () => void };
}

let toastId = 0;
const listeners = new Set<(t: Toast[]) => void>();
let toasts: Toast[] = [];
export function toast(text: string, opts: { error?: boolean; action?: Toast['action'] } = {}) {
  const t = { id: ++toastId, text, ...opts };
  toasts = [...toasts, t];
  listeners.forEach((l) => l(toasts));
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    listeners.forEach((l) => l(toasts));
  }, opts.error ? 7000 : 4500);
}

export function Toasts() {
  const [list, setList] = useState<Toast[]>(toasts);
  useEffect(() => {
    listeners.add(setList);
    return () => void listeners.delete(setList);
  }, []);
  return (
    <div class="toaster" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} class={`toast${t.error ? ' feil' : ''}`}>
          <span>{t.text}</span>
          {t.action && <button class="lenkeknapp" onClick={t.action.run}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

/** Enkel spørsmålsboks (navn på ny mappe, nytt navn). */
export function Prompt({ title, label, initial, okLabel, onOk, onClose, select }: { title: string; label: string; initial?: string; okLabel: string; onOk: (v: string) => void; onClose: () => void; select?: [number, number] }) {
  const [v, setV] = useState(initial ?? '');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    if (select) el.setSelectionRange(select[0], select[1]);
    else el.select();
  }, []);
  const ok = () => v.trim() && onOk(v.trim());
  return (
    <Modal title={title} onClose={onClose} actions={<><button class="knapp" onClick={onClose}>Avbryt</button><button class="knapp hoved" onClick={ok} disabled={!v.trim()}>{okLabel}</button></>}>
      <label class="felt">
        <span>{label}</span>
        <input ref={ref} value={v} onInput={(e) => setV((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key === 'Enter' && ok()} />
      </label>
    </Modal>
  );
}

export function Wordmark() {
  return (
    <span class="ordmerke">
      <img src="/favicon.svg" width={30} height={30} alt="" />
      <span>
        <small>SKJOLD</small>
        <b>Drive</b>
      </span>
    </span>
  );
}
