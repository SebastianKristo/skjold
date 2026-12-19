import React, { useState, useEffect, useRef } from 'react';
import { fileUrl, uploadFile, openExternal } from './api.js';
import { typer, semester, oversikt, velgSemester } from './skole.mjs';
import './skole.css';

const farger = ['#e5af69','#68b9ac','#a899ed','#e88b79','#76afe1'];
const dato = d => new Date(d + 'T12:00:00').toLocaleDateString('nb-NO',{day:'numeric',month:'short',year:'numeric'});
const navn = p => p.title || 'Uten tittel';

function Vedlegg({ id, page, oppdater, varsel }) {
  const [laster, sett] = useState(false);
  const last = async (e, gruppe) => {
    const fil = e.target.files[0];
    e.target.value = '';
    if (!fil) return;
    sett(true);
    try {
      const vedlegg = await uploadFile(fil);
      oppdater(id, p => ({ ...p, skole: { ...p.skole, filer: [...(p.skole.filer || []), { ...vedlegg, gruppe }] } }));
    } catch (err) { varsel(err.message || 'Opplastingen mislyktes'); }
    finally { sett(false); }
  };
  return <div className="sk-filer">{(page.skole.type === 'øving' ? ['Oppgave fra lærer','Løsning'] : ['Vedlegg']).map(g =>
    <div key={g}><strong>{g}</strong>
      {(page.skole.filer || []).map((f,i) => {
        if (f.gruppe !== g) return null;
        const url = /^(?:\/api\/files\/[\w-]+$|data:[^,]+;base64,)/.test(f.url) ? fileUrl(f.url) : '';
        if (!url) return <small key={i}>{f.name} · Ikke tilgjengelig</small>;
        return <a key={i} href={url} download={f.name} onClick={e => {
          if (/^https?:/.test(url)) { e.preventDefault(); openExternal(url).catch(() => varsel('Kunne ikke åpne filen')); }
        }}>{f.name}</a>;
      })}
      {!page.locked && <label className="sk-last">{laster ? 'Laster opp …' : '+ Last opp'}<input type="file" aria-label={'Last opp · ' + g} disabled={laster} onChange={e => last(e,g)}/></label>}
    </div>)}</div>;
}

function Skjema({ children, lukk, lagre }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    d.querySelector('input[name=tittel]')?.focus();
    return () => d.close();
  }, []);
  return <dialog ref={ref} aria-label="Sideinformasjon" onCancel={lukk}>
    <form onSubmit={lagre}>{children}</form>
  </dialog>;
}

export function Skole({ id, pages, åpne, ny, oppdater, varsel }) {
  const page = pages[id], s = page.skole, hjem = s.type === 'skole', fag = s.type === 'fag';
  const [skjema, settSkjema] = useState('');
  const [valgt, velg] = useState(() => sessionStorage.getItem('sk-sem-' + id) || '');
  const [filter, filtrer] = useState('');
  const [arkiv, visArkiv] = useState(false);
  const [tabell, visTabell] = useState(false);
  const [søk, settSøk] = useState('');
  const endre = patch => oppdater(id,p => ({...p, skole:{...p.skole,...patch}}));
  const { fag: alle, iFag, frister } = oversikt(pages,id);
  const arkiverte = s.arkiv || [];
  const medFag = new Set(alle.map(k => pages[k].skole.semester));
  const perioder = [...new Set([...medFag, semester()])].filter(t => arkiverte.includes(t) === arkiv);
  const periode = velgSemester(perioder, valgt, medFag);
  const emner = alle.filter(k => pages[k].skole.semester === periode);
  const valgfritt = k => /^Valgfritt · /.test(pages[k].title);
  const antallValg = emner.filter(valgfritt).length;
  const poster = hjem ? emner.flatMap(iFag) : iFag(id);
  const tidsplan = frister(hjem ? emner : [id]);
  const treff = k => [pages[k].title,pages[k].skole.kode,pages[k].skole.lærer].join(' ').toLowerCase().includes(søk.trim().toLowerCase());
  const lagre = e => {
    e.preventDefault();
    const { tittel, ...felt } = Object.fromEntries([...new FormData(e.currentTarget)].map(([k,v]) => [k,v.trim()]));
    if (!tittel || felt.semester === '' || felt.kode === '') return varsel('Fyll ut de obligatoriske feltene.');
    if (skjema === 'endre') oppdater(id,p => ({...p,title:tittel,skole:{...p.skole,...felt}}));
    else {
      if (fagfelt) sessionStorage.setItem('sk-sem-' + id, felt.semester);
      ny(id,tittel,{type:felt.type || skjema,...felt});
    }
    settSkjema('');
  };
  const rediger = skjema === 'endre', fagfelt = skjema === 'fag' || (rediger && fag);
  const rad = k => {
    const p = pages[k], info = p.skole;
    return <button key={k} className="sk-rad" onClick={() => åpne(k)}>
      <span>{info.ferdig ? '✓' : p.icon}</span><span>{navn(p)}<small>{[hjem && pages[p.parent]?.skole.kode,typer[info.type]].filter(Boolean).join(' · ')}</small></span>
      <small>{info.ferdig ? 'Ferdig' : info.frist ? dato(info.frist) : '›'}</small></button>;
  };
  const over = pages[page.parent];
  return <section className="sk" lang="nb" spellCheck autoCorrect="on">
    <div className="sk-linje sk-handlinger">
      {hjem ? <div className="sk-valg">{['Semester','Arkiv'].map((l,i) => <button key={l} aria-pressed={arkiv === !!i} onClick={() => {visArkiv(!!i); velg(''); settSøk('');}}>{l}</button>)}</div>
        : over && !over.trashed && <button onClick={() => åpne(page.parent)}>‹ {navn(over)}</button>}
      {!hjem && !fag && <button disabled={page.locked} aria-pressed={!!s.ferdig} onClick={() => endre({ferdig:!s.ferdig})}>{s.ferdig ? '✓ Ferdig' : 'Merk ferdig'}</button>}
      {!page.locked && !skjema && <>{!hjem && <button onClick={() => settSkjema('endre')}>Rediger</button>}
        {(fag || (hjem && !arkiv)) && <button className="sk-ny" onClick={() => settSkjema(hjem ? 'fag' : 'forelesning')}>{hjem ? '+ Nytt fag' : '+ Ny side'}</button>}</>}
    </div>
    {skjema && !page.locked && <Skjema lagre={lagre} lukk={() => settSkjema('')}>
      <strong>{rediger ? 'Rediger' : fagfelt ? 'Nytt fag' : 'Ny side i ' + navn(page)}</strong>
      {!fagfelt && !rediger && <select aria-label="Sidetype" name="type" value={skjema} onChange={e => settSkjema(e.target.value)}>{Object.entries(typer).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select>}
      <label>{fagfelt ? 'Fagnavn' : 'Tittel'}<input name="tittel" required defaultValue={rediger ? page.title : ''}/></label>
      {fagfelt ? <>
        <div className="sk-par"><label>Fagkode<input name="kode" required spellCheck={false} autoCorrect="off" placeholder="DATA1200" defaultValue={s.kode}/></label>
        <label>Semester<input required name="semester" list="sk-perioder" defaultValue={s.semester || periode || semester()}/></label></div>
        <datalist id="sk-perioder">{perioder.map(t => <option key={t}>{t}</option>)}</datalist>
        <label>Foreleser<input name="lærer" defaultValue={s.lærer}/></label>
        <label>E-post<input type="email" name="epost" defaultValue={s.epost}/></label>
        <label>Studiepoeng<input name="poeng" type="number" step="0.5" min="0" defaultValue={s.poeng}/></label>
      </> : <label>{skjema === 'forelesning' || (rediger && s.type === 'forelesning') ? 'Forelesningsdato' : 'Dato eller frist'}<input type="date" name="frist" defaultValue={rediger ? s.frist : ''}/></label>}
      <div className="sk-linje"><button type="button" onClick={() => settSkjema('')}>Avbryt</button><button className="sk-ny">{rediger ? 'Lagre' : 'Opprett'}</button></div>
    </Skjema>}
    {hjem && <>
      <div className="sk-linje sk-periode">{perioder.length > 0 && <select aria-label="Semester" value={periode} onChange={e => { velg(e.target.value); sessionStorage.setItem('sk-sem-' + id,e.target.value); }}>{perioder.map(t => <option key={t}>{t}</option>)}</select>}
        {emner.length > 0 && !page.locked && <button onClick={() => {
          endre({arkiv:arkiv ? arkiverte.filter(t => t !== periode) : [...arkiverte,periode]}); velg('');
        }}>{arkiv ? 'Gjenopprett semester' : 'Arkiver semester'}</button>}</div>
      {!emner.length ? <p>{arkiv ? 'Ingen arkiverte semestre.' : 'Legg til det første faget ditt. Skriv inn et nytt semester når du oppretter et fag.'}</p> : <>
        <div className="sk-linje"><h3>Fag · {emner.length}{antallValg > 0 && <small>{antallValg} valgfrie</small>}</h3><button onClick={() => visTabell(!tabell)}>{tabell ? 'Kort' : 'Tabell'}</button></div>
        <input type="search" aria-label="Søk i semesteret" placeholder="Søk i fag, forelesere og sider" value={søk} onChange={e => settSøk(e.target.value)}/>
        <div className={tabell ? 'sk-tabell' : 'sk-kort'}>{emner.filter(treff).map(k => {
          const p = pages[k], info = p.skole, n = iFag(k), neste = frister([k])[0];
          return <button key={k} style={{'--fag':farger[emner.indexOf(k)%farger.length]}} onClick={() => åpne(k)}>
            <b>{info.kode}{valgfritt(k) && <em>Valgfritt</em>}</b><strong>{navn(p).replace(/^Valgfritt · /,'')}</strong><small>{[info.lærer, info.poeng && info.poeng + ' stp.'].filter(Boolean).join(' · ')}</small>
            <small>{n.length} {n.length === 1 ? 'side' : 'sider'}{neste && ' · Neste frist ' + dato(pages[neste].skole.frist)}</small>
          </button>;
        })}</div>
        {søk.trim() ? <><h3>Sidetreff</h3>{poster.filter(treff).map(rad)}</> : <><h3>Frister og eksamener</h3>{tidsplan.length ? tidsplan.map(rad) : <p>Ingen åpne frister.</p>}</>}
      </>}
    </>}
    {fag && <>
      <div className="sk-info"><b>{s.kode} · {s.semester}</b>{s.poeng && <span>{s.poeng} studiepoeng</span>}
        {s.lærer && <span>{s.lærer}</span>}{s.epost && <a href={'mailto:'+s.epost}>{s.epost}</a>}</div>
      {!page.locked && !skjema && <div className="sk-snarvei">
        <button onClick={() => settSkjema('forelesning')}>+ Forelesningsnotat</button>
        <button onClick={() => settSkjema('øving')}>+ Øving</button>
      </div>}
      <div className="sk-filter">{Object.entries({'':'Alle',...typer}).map(([k,v]) => <button key={k} aria-pressed={filter===k} onClick={() => filtrer(k)}>{v}</button>)}</div>
      {poster.filter(k => !filter || pages[k].skole.type === filter).map(rad)}
      {!poster.length && <p>Velg «Ny side» for å legge til forelesninger, notater, øvinger og eksamener.</p>}
    </>}
    {!hjem && !fag && <>
      <dl className="sk-meta">
        {over?.skole?.kode && <><dt>Fag</dt><dd><b>{over.skole.kode}</b> {over.skole.semester}</dd></>}
        {page.created && <><dt>Opprettet</dt><dd>{new Date(page.created).toLocaleString('nb-NO',{ dateStyle:'medium',timeStyle:'short' })}</dd></>}
        <dt>Type</dt><dd>{typer[s.type]}</dd>
        {s.frist && <><dt>{s.type === 'forelesning' ? 'Dato' : 'Frist'}</dt><dd>{dato(s.frist)}</dd></>}
      </dl>
      <details open={s.type === 'øving' || !!s.filer?.length}>
        <summary>{s.type === 'øving' ? 'Oppgave og løsning' : 'Vedlegg'}{s.filer?.length ? ' · ' + s.filer.length : ''}</summary>
        <Vedlegg id={id} page={page} oppdater={oppdater} varsel={varsel}/>
      </details>
    </>}
    {s.type !== 'forelesning' && <h3>{s.type === 'øving' ? 'Løsning og notater' : 'Notater'}</h3>}
  </section>;
}
