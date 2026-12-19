import React, { useEffect, useRef, useState } from 'react';
import { Icon, GlimtLogo, SkrivIkon } from './icons.jsx';
import { MyAvatar } from './Avatar.jsx';
import { kommentarerPa, erKommentar } from './kommentarer.mjs';
import { coverCss } from './PageExtras.jsx';
import { Brettstatus } from '@skjold/notat-brett';
import { haptikk } from './haptikk.js';
import { deling, draSkille, STANDARD_ANDEL, androidOppsett, sidetre } from './brett.mjs';
import './brett.css';

export function useBrett(android, valg) {
  const [signal, settSignal] = useState(null);
  const mål = () => ({ bredde: window.screen.width, høyde: window.screen.height, vindu: window.innerWidth });
  const [skjerm, settSkjerm] = useState(mål);
  useEffect(() => {
    if (!android) return;
    let avsluttet = false, lytter;
    const oppdater = () => {
      // Les av pågående tekst før Android flytter visningen mellom skjermene.
      document.activeElement?.dispatchEvent(new Event('notat-lagre'));
      settSkjerm(mål());
    };
    const motta = data => {
      if (avsluttet) return;
      settSignal(data);
      oppdater();
    };
    window.addEventListener('resize', oppdater);
    window.screen.orientation?.addEventListener('change', oppdater);
    Brettstatus.addListener('endret', motta).then(h => {
      if (avsluttet) return h.remove();
      lytter = h;
      return Brettstatus.les().then(motta);
    }).catch(() => { /* Eldre Android-bygg har bare skjermmål. */ });
    return () => {
      avsluttet = true;
      lytter?.remove();
      window.removeEventListener('resize', oppdater);
      window.screen.orientation?.removeEventListener('change', oppdater);
    };
  }, [android]);
  return android ? androidOppsett({ ...skjerm, signal, valg }) : null;
}

function Skille({ andel, lagre }) {
  const ref = useRef(null), drag = useRef(null), sist = useRef(0);
  const [bredde, sett] = useState(0);
  useEffect(() => {
    const rot = ref.current.parentElement;
    const mål = () => {
      const stil = getComputedStyle(rot);
      sett(rot.clientWidth - parseFloat(stil.paddingLeft) - parseFloat(stil.paddingRight) - 64 - 16);
    };
    const obs = new ResizeObserver(mål);
    obs.observe(rot); mål();
    return () => obs.disconnect();
  }, []);
  const { min, maks, px } = deling(bredde, andel);
  const vis = verdi => ref.current.parentElement.style.setProperty('--liste', verdi + 'px');
  React.useLayoutEffect(() => { if (!drag.current) vis(px); }, [px, bredde]);
  const flytt = x => deling(bredde, x / bredde).px;
  const dra = (s, x) => {
    const neste = draSkille(bredde, px + (x - s.start) / s.skala, s.hakk);
    if (neste.hakk && !s.hakk) haptikk.valg();
    s.hakk = neste.hakk;
    ref.current.toggleAttribute('data-hakk', neste.hakk);
    vis(neste.px);
    return neste.andel;
  };
  return <button ref={ref} data-ingen-trykk="" className="br-skille" role="separator" aria-label="Bredde på notatlisten" aria-orientation="vertical"
    aria-valuemin={min} aria-valuemax={maks} aria-valuenow={px}
    onPointerDown={e => {
      if (!bredde || drag.current || !e.isPrimary || e.button !== 0) return;
      e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { id: e.pointerId, start: e.clientX, hakk: px === deling(bredde).px, skala: e.currentTarget.getBoundingClientRect().width / e.currentTarget.offsetWidth };
    }}
    onPointerMove={e => {
      const s = drag.current;
      if (s?.id !== e.pointerId) return;
      if (!s.flyttet && Math.abs(e.clientX - s.start) <= 4) return;
      s.flyttet = true;
      dra(s, e.clientX);
    }}
    onPointerUp={e => {
      const s = drag.current;
      if (s?.id !== e.pointerId) return;
      drag.current = null;
      if (s.flyttet || Math.abs(e.clientX - s.start) > 4) {
        sist.current = 0;
        lagre(dra(s, e.clientX));
        e.currentTarget.removeAttribute('data-hakk');
      }
      else {
        const nå = Date.now(), dobbel = nå - sist.current < 350;
        sist.current = dobbel ? 0 : nå;
        vis(dobbel ? deling(bredde).px : px);
        if (dobbel) lagre(STANDARD_ANDEL);
      }
    }}
    onLostPointerCapture={e => { if (drag.current?.id === e.pointerId) { drag.current = null; e.currentTarget.removeAttribute('data-hakk'); vis(px); } }}
    onKeyDown={e => {
      const x = { ArrowLeft: px - 16, ArrowRight: px + 16, Home: min, End: maks, Enter: bredde * STANDARD_ANDEL }[e.key];
      if (x != null) { e.preventDefault(); lagre(e.key === 'Enter' ? STANDARD_ANDEL : flytt(x) / bredde); }
    }} />;
}

export function ArkivIkon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M3 4h18v5H3zM5 9l1 11h12l1-11M9 13h6"/></svg>;
}
const Mappe = () => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="M3 6q0-2 2-2h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2zM3 10h18"/></svg>;
const valg = { sider: ['Notater', Icon.book], fav: ['Favoritter', Icon.star], mapper: ['Mapper', Mappe], arkiv: ['Arkiv', ArkivIkon], kommentarer: ['Kommentarer', Icon.chat], chat: ['Glimt', Icon.sparkle], kal: ['Kalender', Icon.cal], innboks: ['Innboks', Icon.inbox] };

export function NyligeKort({ siste, pages, aktiv, åpne, PageIcon, visNylige, veksle, mobil }) {
  if (!siste.length) return null;
  return <section className={mobil ? 'br-nylige mobil' : 'br-nylige'}>
    <button className="br-overskrift" aria-expanded={visNylige} onClick={veksle}>
      Nylige <Icon.chevronDown size={15}/>
    </button>
    {visNylige && <div className="br-kortrekke">
      {siste.map(id => {
        const p = pages[id];
        return <button key={id} className="br-kort" aria-current={aktiv === id ? 'page' : undefined}
          onClick={() => åpne(id)} title={p.title || 'Uten tittel'}>
          <span className="br-omslag" style={p.cover ? { background: coverCss(p.cover), backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}/>
          <span className="br-ikon"><PageIcon icon={p.icon} size={20}/></span>
          <span className="br-tittel">{p.title || 'Uten tittel'}</span>
        </button>;
      })}
    </div>}
  </section>;
}

export function BrettPanel({ tilSkole, nylige, fane, velg, skjult, skjul, pages, aktiv, åpne, ny, profil, epost, inbox, kommentar, PageIcon, meny, eksp, settEksp, prefs, lagre, ekstra }) {
  const [visNylige, settVisNylige] = useState(true);
  const [søk, settSøk] = useState('');
  const [navn] = valg[fane];
  const velgFane = id => { settSøk(''); velg(id); };
  const varsler = inbox.filter(n => !n.read);
  const viserSkole = !!pages[aktiv]?.skole && fane === 'sider';
  const navigasjon = <nav className="br-nav" aria-label="Notatmeny">
    <button className="br-ny" aria-label="Ny side" onClick={ny}><Icon.plus size={24}/></button>
    {Object.entries(valg).map(([id,[label,I]]) => <React.Fragment key={id}><button aria-label={label} title={label} aria-pressed={!skjult && !viserSkole && fane === id} onClick={() => velgFane(id)}>
      <I size={22}/>{(id === 'kommentarer' ? varsler.some(erKommentar) : id === 'innboks' && varsler.length > 0) && <i/>}
    </button>
    {id === 'sider' && <button aria-label="Skole" title="Skole" aria-pressed={viserSkole}
      onClick={() => { velgFane('sider'); tilSkole(); }}>
      <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
        <path d="M2 9l10-5 10 5-10 5zM6 11v5q6 5 12 0v-5M22 9v7"/>
      </svg>
    </button>}
    </React.Fragment>)}
    <button className="br-meg" aria-label="Profil og konto" onClick={profil}><MyAvatar email={epost} size={44} bg="var(--bg)"/></button>
  </nav>;
  if (skjult) return navigasjon;
  const visListe = () => {
    if (ekstra) return ekstra;
    const { barn, arkiv, aktive } = sidetre(pages, prefs.sort);
    const q = søk.toLowerCase().trim();
    const tittel = id => pages[id].title || 'Uten tittel';
    const treff = id => !q || tittel(id).toLowerCase().includes(q) || pages[id].blocks?.some(b => b.text?.toLowerCase().includes(q));
    const tom = <p className="br-tom">{q ? 'Ingen treff' : fane === 'arkiv' ? 'Ingen arkiverte sider' : 'Ingen ' + navn.toLowerCase() + ' ennå'}</p>;
    if (fane === 'kommentarer') {
      const liste = [...aktive].flatMap(id => kommentarerPa(pages[id]).filter(c => !c.resolved &&
        (!q || treff(id) || (c.author + ' ' + c.text).toLowerCase().includes(q))).map(c => ({ id, c }))).sort((a,b) => b.c.at - a.c.at);
      return liste.length ? liste.map(({id,c},i) => <button className="br-kom" key={id + ':' + (c.id || i)} onClick={() => kommentar(id,c.id)}>
        <b>{tittel(id)}</b><span>{String(c.author || 'Kommentar')} · {String(c.text || '')}</span></button>) : tom;
    }
    const gren = (id, nivå = 0) => {
      const p = pages[id], under = barn.get(id), ut = !!eksp[id];
      return <React.Fragment key={id}>
        <div className={'br-rad' + (aktiv === id ? ' valgt' : '')} style={{ paddingLeft: Math.min(nivå, 4) * 11 }}>
          {under?.length ? <button className="br-pil" aria-label={'Undersider for ' + tittel(id)} aria-expanded={ut} onClick={() => settEksp(x => ({ ...x, [id]: !x[id] }))}><Icon.chevronDown size={16}/></button> : <span className="br-blad"/>}
          <button className="br-side" onClick={() => åpne(id)} onContextMenu={e => { e.preventDefault(); meny({ id, x:e.clientX, y:e.clientY }); }}>
            <PageIcon icon={p.icon} size={18}/><span className="br-navn">{tittel(id)}</span>{p.db && <Icon.db size={15}/>}</button>
        </div>
        {ut && !q && under?.map(k => gren(k,nivå+1))}
      </React.Fragment>;
    };
    const vis = ids => ids.length ? ids.map(id => gren(id)) : tom;
    const røtter = barn.get(null) || [];
    if (fane === 'arkiv') return vis(arkiv.filter(treff));
    if (fane === 'fav') return vis([...aktive].filter(id => pages[id].fav && treff(id)));
    if (fane === 'mapper') return vis((q ? [...aktive] : røtter).filter(id => (pages[id].db || barn.has(id)) && treff(id)));
    if (q) return vis([...aktive].filter(treff));
    const delte = røtter.filter(id => pages[id].shared);
    const egne = røtter.filter(id => !pages[id].shared);
    const favoritter = [...aktive].filter(id => pages[id].fav);
    const siste = prefs.sbRecent ? nylige.filter(id => aktive.has(id)) : [];
    return <>
      <NyligeKort siste={siste} pages={pages} aktiv={aktiv} åpne={åpne} PageIcon={PageIcon}
        visNylige={visNylige} veksle={() => settVisNylige(v => !v)}/>
      {egne.length > 0 && <h3>Privat</h3>}
      {egne.length || !delte.length ? vis(egne) : null}
      {favoritter.length > 0 && <div><h3>Favoritter</h3>{vis(favoritter)}</div>}
      {delte.length > 0 && <><h3>Delt med meg</h3>{vis(delte)}</>}</>;
  };
  return <>{navigasjon}<aside className="br-panel" aria-label={navn}>
    <div className="br-topp">{ekstra ? <b>{navn}</b> : <label><Icon.search size={18}/><input aria-label="Søk i panelet" placeholder="Søk" type="search" value={søk} onChange={e => settSøk(e.target.value)}/></label>}
      {skjul && <button onClick={skjul} aria-label="Skjul notatlisten"><Icon.panel size={22}/></button>}</div>
    <div key={fane} className="br-liste">{!ekstra && (fane !== 'sider' || søk.trim()) && <h2>{navn}</h2>}{visListe()}</div>
  </aside><Skille andel={prefs.brettAndel} lagre={lagre}/></>;
}

export function BrettTopp({ skjult, vis, tilbake, frem, sti, glimt, favoritt, stjerne, handlinger }) {
  return <div className="br-topp">
    {skjult && <button aria-label="Vis notatlisten" onClick={vis}><Icon.panel size={22}/></button>}
    {tilbake && <button aria-label="Tilbake" onClick={tilbake}><Icon.arrowLeft size={21}/></button>}
    {frem && <button className="br-frem" aria-label="Frem" onClick={frem}><Icon.arrowRight size={21}/></button>}
    <div className="br-sti">{sti}</div>
    <button className="br-glimt" onClick={glimt} aria-label="Spør Glimt"><GlimtLogo size={30} round lys/><span>Spør Glimt</span></button>
    {handlinger && <><button onClick={stjerne} aria-label={favoritt ? 'Fjern fra favoritter' : 'Legg til i favoritter'}><Icon.star on={favoritt} size={21}/></button>
      <button onClick={handlinger} aria-label="Handlinger">•••</button></>}
  </div>;
}

export function BrettVerktøy({ leggTil, type, oppgave, angre, ferdig }) {
  return <div className="br-verktøy edit-bar" onPointerDown={e => e.preventDefault()} onMouseDown={e => e.preventDefault()}>
    <button aria-label="Legg til blokk" onClick={leggTil}><Icon.plus size={21}/></button>
    <button aria-label="Blokktype" onClick={type}>Aa</button>
    <button aria-label="Gjøremål" onClick={oppgave}><SkrivIkon.liste size={22}/></button>
    <button aria-label="Angre" disabled={!angre} onClick={angre}><SkrivIkon.angre size={21}/></button>
    <button className="br-ferdig" aria-label="Ferdig" onClick={ferdig}><SkrivIkon.hake/></button>
  </div>;
}
