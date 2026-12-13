import { Children, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';

interface Props {
  title: string;
  /** Makes the title a link («Nylig lagt til i Filmer ›»), like Plex hubs. */
  seeAll?: string;
  children: ReactNode;
  variant?: 'poster' | 'thumb' | 'person';
  /** Optional element placed after the title (e.g. a count). */
  extra?: ReactNode;
  /** Wrap into a grid instead of a horizontal row. */
  wrap?: boolean;
  /**
   * Liten linje over tittelen i IBM Plex Mono («— 06 · FORTSETT»): antall kort med to sifre og dette ordet. Bare på Hjem
   * (eierens valg 13.12.2026).
   */
  kicker?: string;
}

/**
 * Plex-rad: fet tittel til venstre, ‹ › til høyre, én side per klikk. Pilene står i én kapsel med «1 / 3» mellom, så du
 * ser hvor langt du har kommet i raden (eierens valg 13.12.2026).
 */
export function Shelf({ title, seeAll, children, variant = 'poster', extra, wrap, kicker }: Props) {
  const row = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [pageNo, setPageNo] = useState(1);
  const [pages, setPages] = useState(1);
  const count = Children.toArray(children).length;
  const enter = useEnterOnce<HTMLElement>();
  useSoftEntry(row, enter.state === 'done');

  const update = useCallback(() => {
    const el = row.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setCanNext(!atEnd);
    // Én side = synlig bredde minus mellomrommet mellom kortene (som page() under)
    const step = Math.max(1, el.clientWidth - 16);
    const total = Math.max(1, Math.ceil((el.scrollWidth - 16) / step));
    setPages(total);
    setPageNo(atEnd ? total : Math.min(total, Math.round(el.scrollLeft / step) + 1));
  }, []);

  useEffect(() => {
    update();
    const el = row.current;
    if (!el) return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [update, children, wrap]);

  const page = (dir: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // One full page: the visible width minus a card's gap so the next card starts at the left edge.
    el.scrollBy({ left: dir * (el.clientWidth - 16), behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <section ref={enter.ref} data-enter={enter.state} className={`shelf shelf--${variant} ${wrap ? 'shelf--wrap' : ''}`} aria-label={title}>
      <header className={`shelf__header ${kicker ? 'shelf__header--kicker' : ''}`}>
        {kicker && (
          <div className="shelf__kicker" aria-hidden>
            <i />
            {String(count).padStart(2, '0')} · {kicker}
          </div>
        )}
        <h2 className="shelf__title">
          {seeAll ? (
            <Link to={seeAll} className="shelf__title-link" data-nav>
              {title}
              <Icon name="chevronRight" size={20} strokeWidth={2.4} className="shelf__title-chev" />
            </Link>
          ) : (
            title
          )}
        </h2>
        {extra}
        {!wrap && (canPrev || canNext) && (
          <div className="shelf__arrows">
            <button className="shelf__arrow" onClick={() => page(-1)} disabled={!canPrev} aria-label={`Bla tilbake i ${title}`} title="Forrige">
              <Icon name="chevronLeft" size={22} strokeWidth={2.2} />
            </button>
            <span className="shelf__pages" aria-label={`Side ${pageNo} av ${pages}`}>
              <b>{pageNo}</b> / {pages}
            </span>
            <button className="shelf__arrow" onClick={() => page(1)} disabled={!canNext} aria-label={`Bla videre i ${title}`} title="Neste">
              <Icon name="chevronRight" size={22} strokeWidth={2.2} />
            </button>
          </div>
        )}
      </header>
      <div className="shelf__row" ref={row} onScroll={update}>
        {children}
      </div>
    </section>
  );
}

/**
 * First-appearance entrance for a row: «wait» (cards hidden) until the row scrolls into view, then «run» (cards rise in,
 * staggered – see motion.css), then «done» so re-renders, new cards and polling never animate again.
 * Skipped entirely with «Reduser bevegelse» or without IntersectionObserver.
 */
function useEnterOnce<T extends Element>() {
  const ref = useRef<T>(null);
  const [state, setState] = useState<'wait' | 'run' | 'done'>(() =>
    typeof IntersectionObserver === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'done' : 'wait',
  );
  useEffect(() => {
    const el = ref.current;
    if (state !== 'wait' || !el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          setState('run');
        }
      },
      { rootMargin: '0px 0px -40px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [state]);
  useEffect(() => {
    if (state !== 'run') return;
    // 8 staggered cards × 35 ms + 320 ms, with margin
    const t = setTimeout(() => setState('done'), 750);
    return () => clearTimeout(t);
  }, [state]);
  return { ref, state };
}

/**
 * Kort som kommer til i en rad som allerede vises (biblioteket fikk noe nytt og siden ble lastet på nytt i stillhet):
 * bare de nye kortene toner inn og reiser seg én gang (`.is-new` i motion.css). React gjenbruker DOM-nodene til kort
 * som fantes fra før, så en node vi ikke har sett før er et nytt kort. Ikke ved første visning og ikke med «Reduser
 * bevegelse».
 */
function useSoftEntry(row: RefObject<HTMLDivElement>, active: boolean) {
  const known = useRef<WeakSet<Element> | null>(null);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const kids = Array.from(el.children);
    const prev = known.current;
    known.current = new WeakSet(kids);
    if (!prev || !active || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const k of kids) {
      if (prev.has(k)) continue;
      k.classList.add('is-new');
      k.addEventListener('animationend', () => k.classList.remove('is-new'), { once: true });
    }
  });
}
