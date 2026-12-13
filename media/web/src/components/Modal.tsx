import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Ikon foran tittelen. */
  icon?: IconName;
  /** Ekstra klasse på arket (egne oppsett, f.eks. redigering med sidemeny). */
  className?: string;
  /** Portal target (e.g. the fullscreen player element). Defaults to document.body. */
  container?: Element | null;
}

const stack: number[] = [];

/** Tiden arket bruker på å gå ut (--dur-3-out i tokens.css). */
const EXIT_MS = 240;
/** Dra ned på mobil: så langt (px) eller så fort (px/ms) før arket lukkes. Ellers fjærer det tilbake. */
const DRAG_CLOSE_PX = 120;
const DRAG_CLOSE_SPEED = 0.6;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let nextId = 1;

/**
 * Glass sheet dialog. Escape / backdrop closes; focus is moved in and restored on close.
 * Lukker brukeren selv (Esc, bakgrunnen, krysset eller dra ned på mobil), går arket ut med en kort animasjon før
 * onClose kalles. Lukker foreldren arket (tilstand), forsvinner det med en gang som før.
 */
export function Modal({ title, onClose, children, footer, size = 'md', container, icon, className = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    if (reducedMotion()) {
      onCloseRef.current();
      return;
    }
    closingRef.current = true;
    setClosing(true);
    timer.current = window.setTimeout(() => onCloseRef.current(), EXIT_MS);
  }, []);
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;

  // Dra arket ned etter toppen (bare berøring på smal skjerm, der arket kommer nedenfra).
  const drag = useRef<{ id: number; y0: number; t: number; y: number; v: number } | null>(null);
  const onDragStart = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'touch' || !matchMedia('(max-width: 640px)').matches || closingRef.current) return;
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
    drag.current = { id: e.pointerId, y0: e.clientY, t: e.timeStamp, y: 0, v: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    ref.current?.classList.add('is-dragging');
  };
  const onDragMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const raw = e.clientY - d.y0;
    // følger fingeren 1:1 nedover, med motstand oppover
    const y = raw >= 0 ? raw : -Math.sqrt(-raw) * 2;
    const dt = Math.max(1, e.timeStamp - d.t);
    d.v = 0.8 * ((y - d.y) / dt) + 0.2 * d.v;
    d.y = y;
    d.t = e.timeStamp;
    if (ref.current) ref.current.style.transform = `translateY(${y}px)`;
  };
  const onDragEnd = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const el = ref.current;
    if (!el) return;
    el.classList.remove('is-dragging');
    if (d.y > DRAG_CLOSE_PX || d.v > DRAG_CLOSE_SPEED) {
      // ut videre fra der fingeren slapp
      el.style.setProperty('--drag-y', `${Math.max(0, d.y)}px`);
      el.style.transform = '';
      requestClose();
    } else {
      el.style.transform = '';
    }
  };

  useEffect(() => {
    const myId = nextId++;
    stack.push(myId);
    const isTop = () => stack[stack.length - 1] === myId;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>('input, select, textarea, button:not(.modal__close), [href], [tabindex]:not([tabindex="-1"])');
    (first ?? el)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (!isTop()) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        closeRef.current();
      } else if (e.key === 'Tab' && el) {
        const f = Array.from(
          el.querySelectorAll<HTMLElement>('input, select, textarea, button, [href], [tabindex]:not([tabindex="-1"])'),
        ).filter((x) => !x.hasAttribute('disabled'));
        if (!f.length) return;
        const idx = f.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey && idx <= 0) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && idx === f.length - 1) {
          e.preventDefault();
          f[0].focus();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    document.body.classList.add('has-modal');
    return () => {
      window.removeEventListener('keydown', onKey, true);
      stack.splice(stack.indexOf(myId), 1);
      if (!stack.length) document.body.classList.remove('has-modal');
      prev?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className={`modal-backdrop ${closing ? 'is-closing' : ''}`}
      onMouseDown={(e) => e.target === e.currentTarget && requestClose()}
    >
      <div
        className={`modal glass modal--${size} ${className} ${closing ? 'is-closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
        tabIndex={-1}
        data-nav-scope
      >
        <header
          className="modal__header"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
        >
          <h2 className="modal__title">
            {icon && <Icon name={icon} size={20} className="modal__title-icon" />}
            {title}
          </h2>
          <button className="icon-btn modal__close" onClick={requestClose} aria-label="Lukk" data-nav>
            <Icon name="close" />
          </button>
        </header>
        <div className="modal__body">{children}</div>
        {footer && <footer className="modal__footer">{footer}</footer>}
      </div>
    </div>,
    container ?? document.body,
  );
}
