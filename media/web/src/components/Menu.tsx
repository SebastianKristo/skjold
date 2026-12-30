import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './Icon';

export interface MenuItem {
  label: string;
  icon?: IconName;
  onSelect: () => void;
  danger?: boolean;
  checked?: boolean;
  hidden?: boolean;
  /** Liten andre linje under teksten (f.eks. «1080p · HDR · 12,4 GB» for en utgave). */
  hint?: string;
  /** Undermeny («Administrer bibliotek ▸»): åpnes med klikk, pekeren eller pil høyre; pil venstre lukker den. */
  submenu?: MenuEntry[];
}

/** Overskrift for en gruppe i menyen (med skillelinje over når den ikke står først), f.eks. «Administrer». */
export interface MenuSection {
  section: string;
  hidden?: boolean;
}

export type MenuEntry = MenuItem | MenuSection | 'separator';

const isSection = (e: MenuEntry): e is MenuSection => typeof e === 'object' && 'section' in e;

/** Skjuler skjulte valg, overskrifter uten valg under seg og doble eller hengende skillelinjer. */
function visibleEntries(items: MenuEntry[]): MenuEntry[] {
  const raw = items.filter((i) => i === 'separator' || !i.hidden);
  const out: MenuEntry[] = [];
  raw.forEach((e, i) => {
    if (e === 'separator' || isSection(e)) {
      const next = raw.slice(i + 1).find((x) => x !== 'separator' && !isSection(x));
      const nextBreak = raw.slice(i + 1).findIndex((x) => x === 'separator' || isSection(x));
      const nextItem = raw.slice(i + 1).findIndex((x) => x !== 'separator' && !isSection(x));
      if (!next || (nextBreak !== -1 && nextBreak < nextItem)) return; // ingenting under denne
      if (e === 'separator' && (out.length === 0 || out[out.length - 1] === 'separator')) return;
    }
    out.push(e);
  });
  return out;
}

interface Props {
  label: string;
  /** Button content; defaults to "…" icon. */
  trigger?: ReactNode;
  items: MenuEntry[];
  align?: 'left' | 'right';
  buttonClassName?: string;
  /**
   * Render the popover in a fixed-position portal (for triggers inside scrolling / clipped containers
   * such as shelves and cards). Closes on scroll and resize. Standard på (1.12.2026): sidene har inngangsanimasjoner
   * med transform, som lager egne lag – en meny inni en seksjon havnet da bak teksten i seksjonene under.
   * `portal={false}` for en meny som skal følge med når siden rulles.
   */
  portal?: boolean;
  cardRef?: RefObject<HTMLDivElement>;
  /** Optional heading shown at the top of the popover. */
  heading?: string;
  /** Show the label as a native tooltip on the trigger (default true). */
  tooltip?: boolean;
  dataNav?: boolean;
  tabIndex?: number;
}

/** Popover menu button. Arrow keys move between items (spatial nav scope), Escape closes. */
export function Menu({
  label,
  trigger,
  items,
  align = 'right',
  buttonClassName = 'icon-btn icon-btn--glass',
  cardRef,
  portal = !cardRef,
  heading,
  tooltip = true,
  dataNav = true,
  tabIndex,
}: Props) {
  const [open, setOpenRaw] = useState(false);
  // Menyen går ut med en kort toning (m-pop-out) når den lukkes med et valg, klikk utenfor eller Esc.
  // Rulling og ny størrelse lukker med en gang (menyen står fast og ville ellers hengt igjen).
  const [leaving, setLeaving] = useState(false);
  const leaveTimer = useRef<number>();
  const openRef = useRef(false);
  openRef.current = open;
  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);
  const setOpen = (next: boolean, instant = false) => {
    window.clearTimeout(leaveTimer.current);
    if (openRef.current && !next && !instant && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setLeaving(true);
      leaveTimer.current = window.setTimeout(() => {
        setLeaving(false);
        setOpenRaw(false);
      }, 150);
      return;
    }
    setLeaving(false);
    setOpenRaw(next);
  };
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const subPop = useRef<HTMLDivElement>(null);
  const [sub, setSub] = useState<{ label: string; style: CSSProperties; focus: boolean } | null>(null);

  useLayoutEffect(() => {
    if (!open || !portal || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const vh = window.innerHeight;
    const style: CSSProperties = { position: 'fixed', top: 'auto', bottom: 'auto', left: 'auto', right: 'auto' };
    if (align === 'right') style.right = Math.max(8, window.innerWidth - r.right);
    else style.left = Math.max(8, r.left);
    // Open upwards when there's not enough space below.
    const up = vh - r.bottom < 260 && r.top > vh - r.bottom;
    if (up) style.bottom = vh - r.top + 6;
    else style.top = r.bottom + 6;
    // Grow out of the button (motion.css: m-pop-in).
    style.transformOrigin = `${up ? 'bottom' : 'top'} ${align === 'right' ? 'right' : 'left'}`;
    setPos(style);
  }, [open, portal, align]);

  useEffect(() => {
    if (!open) return;
    const inside = (n: Node) => !!(wrap.current?.contains(n) || pop.current?.contains(n) || subPop.current?.contains(n));
    const onDown = (e: MouseEvent) => {
      if (!inside(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        btn.current?.focus();
      }
    };
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && (pop.current?.contains(e.target) || subPop.current?.contains(e.target))) return;
      setOpen(false, true);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    if (portal) {
      window.addEventListener('scroll', onScroll, true);
      window.addEventListener('resize', onScroll);
    }
    requestAnimationFrame(() => pop.current?.querySelector<HTMLElement>('.menu__item')?.focus());
    setSub(null);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open, portal]);

  const visible = visibleEntries(items);

  const openSub = (label: string, el: HTMLElement, focus: boolean) => {
    const r = el.getBoundingClientRect();
    const style: CSSProperties = { position: 'fixed', top: Math.max(8, Math.min(r.top - 7, window.innerHeight - 280)) };
    // til høyre for menyen, eller til venstre når det ikke er plass
    if (window.innerWidth - r.right > 250) style.left = r.right + 4;
    else style.right = Math.max(8, window.innerWidth - r.left + 4);
    setSub({ label, style, focus });
  };
  useEffect(() => {
    if (sub?.focus) requestAnimationFrame(() => subPop.current?.querySelector<HTMLElement>('.menu__item')?.focus());
  }, [sub]);

  const renderItems = (list: MenuEntry[], nested: boolean) =>
    list.map((item, i) => {
      if (item === 'separator') return <div key={`sep-${i}`} className="menu__sep" role="separator" />;
      if (isSection(item))
        return (
          <div key={`sec-${item.section}`} className={`menu__section ${i === 0 ? 'is-first' : ''}`} role="presentation">
            {item.section}
          </div>
        );
      const hasSub = !!item.submenu?.length;
      return (
        <button
          key={item.label}
          role="menuitem"
          aria-haspopup={hasSub ? 'menu' : undefined}
          aria-expanded={hasSub ? sub?.label === item.label : undefined}
          className={`menu__item ${item.danger ? 'menu__item--danger' : ''} ${item.checked ? 'is-checked' : ''} ${hasSub && sub?.label === item.label ? 'is-open' : ''}`}
          onMouseEnter={(e) => {
            if (nested) return;
            if (hasSub) openSub(item.label, e.currentTarget, false);
            else if (sub) setSub(null);
          }}
          onKeyDown={(e) => {
            if (hasSub && (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              e.stopPropagation();
              openSub(item.label, e.currentTarget, true);
            } else if (nested && e.key === 'ArrowLeft') {
              e.preventDefault();
              e.stopPropagation();
              const label = sub?.label;
              setSub(null);
              pop.current?.querySelector<HTMLElement>(`[aria-haspopup="menu"][data-label="${CSS.escape(label ?? '')}"]`)?.focus();
            }
          }}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (hasSub) {
              if (sub?.label === item.label) setSub(null);
              else openSub(item.label, e.currentTarget, true);
              return;
            }
            setOpen(false);
            item.onSelect();
          }}
          data-label={item.label}
          data-nav
        >
          {item.icon && <Icon name={item.icon} size={18} />}
          {item.hint ? (
            <span className="menu__text">
              <span>{item.label}</span>
              <span className="menu__hint">{item.hint}</span>
            </span>
          ) : (
            <span>{item.label}</span>
          )}
          {item.checked && <Icon name="check" size={16} className="menu__check" />}
          {hasSub && <Icon name="chevronRight" size={16} className="menu__chev" />}
        </button>
      );
    });

  const subItem = sub ? visible.find((x): x is MenuItem => x !== 'separator' && !isSection(x) && x.label === sub.label) : undefined;
  const subPopover = open && sub && subItem?.submenu && (
    <div ref={subPop} className={`menu__popover glass menu__popover--portal menu__popover--sub ${leaving ? 'is-leaving' : ''}`} style={sub.style} role="menu" aria-label={sub.label} data-nav-scope>
      {renderItems(visibleEntries(subItem.submenu), true)}
    </div>
  );

  const popover = open && (!portal || pos) && (
    <div
      ref={pop}
      className={`menu__popover glass ${cardRef ? 'menu__popover--card' : ''} menu__popover--${align} ${portal ? 'menu__popover--portal' : ''} ${leaving ? 'is-leaving' : ''}`}
      style={portal ? pos ?? undefined : undefined}
      role="menu"
      aria-label={label}
      data-nav-scope
    >
      {cardRef && (
        <div className="menu__card-head">
          Valg
          <button type="button" aria-label="Lukk meny" onClick={() => { setOpen(false); btn.current?.focus({ preventScroll: true }); }}>
            <Icon name="close" size={18} />
          </button>
        </div>
      )}
      {heading && <div className="menu__heading">{heading}</div>}
      {renderItems(visible, false)}
    </div>
  );

  return (
    <div className="menu" ref={wrap}
      onBlur={cardRef ? (e) => {
        if (open && e.relatedTarget && !cardRef.current?.contains(e.relatedTarget)) setOpen(false);
      } : undefined}
    >
      <button
        ref={btn}
        type="button"
        className={buttonClassName}
        aria-haspopup="menu"
        aria-expanded={open && !leaving}
        aria-label={label}
        title={tooltip ? label : undefined}
        tabIndex={tabIndex}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(!open || leaving);
        }}
        data-nav={dataNav ? '' : undefined}
      >
        {trigger ?? <Icon name="more" size={22} strokeWidth={3} />}
      </button>
      {popover && (portal || cardRef?.current ? createPortal(popover, cardRef?.current ?? document.body) : popover)}
      {subPopover && createPortal(subPopover, document.body)}
    </div>
  );
}
