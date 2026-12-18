import React from 'react';
import { Avatar } from './Avatar.jsx';
import { SetIcon } from './settingsIcons.jsx';
import { shortServer } from './server.js';
import './mobilmeny.css';

const tema = { light: 'Lys', dark: 'Mørk', system: 'System' };
const status = { synket: 'Synkronisert', lagrer: 'Lagrer …', frakoblet: 'Frakoblet', 'kobler til': 'Kobler til …', lokal: 'På enheten' };

export default function Mobilmeny({ grupper, me, sync, server, prefs, søk, endreSøk, velg, aktiv }) {
  const epost = sync.auth.email;
  const søker = !!søk.trim();
  return <nav className="notat-valg" aria-label="Innstillinger">
    {!søker && <button className="nv-profil" onClick={() => velg('konto')} aria-current={aktiv === 'konto' ? 'page' : undefined}>
      <Avatar src={me.picture} name={me.name} email={epost} size={54} bg="var(--s1)" ring={!!me.ring} />
      <span className="nv-person">
        <strong>{me.name || epost || 'Min konto'}</strong>
        <span>{me.name && epost ? epost : shortServer(server)}</span>
        <small><i data-status={sync.status} />{status[sync.status] || sync.status}</small>
      </span>
      <SetIcon name="pil" size={17} />
    </button>}
    <div className="nv-søk">
      <SetIcon name="søk" size={19} />
      <input type="search" autoComplete="off" aria-label="Søk i innstillinger" placeholder="Søk i innstillinger"
        value={søk} onChange={e => endreSøk(e.target.value)} />
    </div>
    {grupper.map(([navn, valg]) => {
      const rader = valg.filter(x => søker || x.id !== 'konto');
      if (!rader.length) return null;
      return <section key={navn}>
        <h2>{navn === 'Meg' ? 'Personlig' : navn}</h2>
        <div className="nv-gruppe">
          {rader.map(x => <button key={x.id} className="nv-rad" onClick={() => velg(x.id)}
            aria-current={aktiv === x.id ? 'page' : undefined}>
            <span className="nv-ikon"><SetIcon name={x.icon} size={19} /></span>
            <span className="nv-navn">{x.label}</span>
            {x.id === 'utseende' && <span className="nv-tema">{tema[prefs.theme]}</span>}
            <SetIcon name="pil" size={16} />
          </button>)}
        </div>
      </section>;
    })}
    {!grupper.length && <div role="status" className="nv-tom">Ingen innstillinger funnet.
      <button onClick={() => endreSøk('')}>Vis alle</button>
    </div>}
  </nav>;
}
