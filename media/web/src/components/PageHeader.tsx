// Plex-style page header row under the top bar: identity on the left (title + server, ⋮), centered tabs,
// tools on the right (extras such as ‹ list ›).
import type { CSSProperties, ReactNode } from 'react';

const POSTER_DEFAULT = 182;

/** Plakatbredden i px, lik på alle sidene (glidebryteren for plakatstørrelse er fjernet, eieren 13.12.2026). */
export function usePosterSize(): [number] {
  return [POSTER_DEFAULT];
}

/** CSS variables for a page wrapper so cards scale with the slider. */
export function posterVars(size: number): CSSProperties {
  return { '--poster-w': `${size}px` } as CSSProperties;
}

export interface Tab<T extends string> {
  id: T;
  label: string;
}

interface Props<T extends string> {
  title: ReactNode;
  /** Muted second line (13 px), e.g. the server name. */
  subtitle?: ReactNode;
  /** ⋮ menu next to the title. */
  menu?: ReactNode;
  tabs?: Tab<T>[];
  tab?: T;
  onTab?: (t: T) => void;
  /** Verktøy til høyre. */
  extra?: ReactNode;
  className?: string;
}

export function PageHeader<T extends string>({ title, subtitle, menu, tabs, tab, onTab, extra, className = '' }: Props<T>) {
  return (
    <header className={`phead ${className}`}>
      <div className="phead__id">
        <div className="phead__names">
          <h1 className="phead__title">{title}</h1>
          {subtitle && <div className="phead__sub">{subtitle}</div>}
        </div>
        {menu}
      </div>
      {tabs && tabs.length > 0 ? (
        <nav className="phead__tabs" role="tablist" aria-label="Visning">
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={`phead__tab ${tab === t.id ? 'is-active' : ''}`} onClick={() => onTab?.(t.id)} data-nav>
              {t.label}
            </button>
          ))}
        </nav>
      ) : (
        <span className="phead__tabs" aria-hidden />
      )}
      <div className="phead__tools">
        {extra}
      </div>
    </header>
  );
}
