import { GlimtKnapp } from './GlimtSok';
import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { api } from '../api';
import { useQuery } from '../hooks';
import { useRecentSearches } from '../recentSearches';
import { filtersFromParams, openSearch, runSearch } from '../search';
import { Icon } from './Icon';
import { FaceAvatar } from './SkjoldRing';

export function WebSearch() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const recent = useRecentSearches();
  const explore = useQuery(() => api.explore(), [], open);
  const albums = useQuery(() => api.albums(), [], open && !!text.trim());
  const q = text.trim();
  const match = (label: string) => label.toLowerCase().includes(q.toLowerCase());
  const people = explore.data?.people.filter((p) => !p.isHidden && (!q || match(p.name || ''))).slice(0, 9);
  const finish = (action: () => void) => {
    setOpen(false);
    input.current?.blur();
    setText('');
    action();
  };
  useEffect(() => {
    const outside = (e: Event) => {
      if (!host.current?.contains(e.target as Node)) setOpen(false);
    };
    const hint = (e: Event) => {
      const button = (e.target as Element).closest<HTMLElement>('[role=button][aria-label],[role=link][aria-label]');
      if (button && !button.title) button.title = button.ariaLabel || '';
    };
    const tast = (e:KeyboardEvent) => {
      if (e.target !== input.current && !host.current?.contains(e.target as Node)) return;
      const valg = Array.from(host.current?.querySelectorAll<HTMLButtonElement>('main button') ?? []);
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const i = valg.indexOf(document.activeElement as HTMLButtonElement);
      const j = e.key === 'ArrowDown' ? i+1 : i-1;
      (valg[j] ?? input.current)?.focus();
    };
    document.addEventListener('keydown', tast);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('pointerover', hint);
    return () => {
      document.removeEventListener('keydown', tast);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('pointerover', hint);
    };
  }, []);
  return (
    <div
      ref={host}
      className="webSearch"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') finish(() => {});
      }}
    >
      <style>{`
      .webSearch{flex:1;position:relative;max-width:720px;min-width:44px;height:50px;color:#eee}
      .webSearch>section{position:absolute;inset:0 0 auto;background:#292a2b;border-radius:25px;overflow:hidden;transition:background .24s}
      .webSearch>section.open{background:#373839;box-shadow:0 10px 28px #0006}
      .webSearch label,.webSearch button{display:flex;align-items:center;padding:0 18px;gap:16px;min-height:50px}
      .webSearch input,.webSearch button{background:none;border:none;font:inherit;color:inherit;width:100%;min-width:0;text-align:left}
      .webSearch input{outline:none;font-size:16px}
      .webSearch input::placeholder{color:#c7c7c7}
      .webSearch button{cursor:pointer}
      .webSearch button:hover,.webSearch button:focus-visible{background:#ffffff14}
      .webSearch label button,.webSearch footer button{width:auto;padding:0}
      .webSearch main{border-top:1px solid #ffffff14;overflow:auto;max-height:72vh}
      .webSearch footer{display:flex;gap:14px;padding:16px;overflow:auto;border-block:1px solid #ffffff14}
      @media(prefers-reduced-motion:no-preference){
        .webSearch main{animation:searchOpen .32s cubic-bezier(.2,.85,.2,1)}
        @keyframes searchOpen{from{clip-path:inset(0 0 100%);transform:translateY(-12px);opacity:0}to{clip-path:inset(0)}}
      }
      @media(max-width:550px){
        .webSearch section:not(.open) label{padding:0 10px;gap:8px;cursor:text}
        .webSearch section:not(.open) label button:last-child{display:none}
        .webSearch section:not(.open) label input{font-size:14px}
      }
      @media(max-width:720px){.uploadLabel{display:none}.webSearch>section.open{position:fixed;top:12px;left:8px;right:8px;z-index:100}}
    `}</style>
      <section className={open ? 'open' : ''}>
        <label onClick={e => { if (e.currentTarget.contains(e.target as Node)) input.current?.focus(); }}>
          <GlimtKnapp tekst={text} forbered={() => setOpen(false)} />
          <input
            ref={input} aria-expanded={open} aria-controls={open ? 'suggestions' : undefined}
            value={text}
            aria-label="Søk i bildene og albumene dine"
            placeholder="Søk i bildene og albumene dine"
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) finish(() => (q ? runSearch({ q }) : openSearch()));
            }}
          />
          <button
            title={text ? 'Tøm søket' : 'Avansert søk'}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (text) {
                setText('');
                input.current?.focus();
              } else finish(() => openSearch());
            }}
          >
            <i>{text ? 'close' : 'tune'}</i>
          </button>
        </label>
        {open && (
          <main id="suggestions">
            {q ? (
              <>
                {people?.map((p) => (
                  <button key={p.id} onClick={() => finish(() => runSearch({ person: p.id }))}>
                    <FaceAvatar personId={p.id} size={28} />
                    {p.name}
                  </button>
                ))}
                {albums.data
                  ?.filter((a) => match(a.name))
                  .slice(0, 4)
                  .map((a) => (
                    <button key={a.id} onClick={() => finish(() => router.push(('/album/' + encodeURIComponent(a.id)) as never))}>
                      <Icon name="album" />
                      {a.name}
                    </button>
                  ))}
                <button onClick={() => finish(() => runSearch({ q }))}>
                  <i>search</i>
                  Søk etter «{q}»
                </button>
              </>
            ) : (
              <>
                {recent.slice(0, 3).map((r, i) => (
                  <button key={i} onClick={() => finish(() => runSearch(filtersFromParams(r.params)))}>
                    <i>search</i>
                    {r.label}
                  </button>
                ))}
                <button onClick={() => finish(() => router.push('/favoritter' as never))}>
                  <i>star</i>
                  Favoritter
                </button>
                {!!people?.length && (
                  <footer>
                    {people.map((p) => (
                      <button key={p.id} title={p.name || 'Person'} onClick={() => finish(() => runSearch({ person: p.id }))}>
                        <FaceAvatar personId={p.id} size={58} />
                      </button>
                    ))}
                  </footer>
                )}
                <button
                  style={{ justifyContent: 'center', color: '#aecbfa' }}
                  onClick={() => finish(() => router.push('/personer' as never))}
                >
                  <i>arrow_forward</i>Se alle personer
                </button>
              </>
            )}
          </main>
        )}
      </section>
    </div>
  );
}
