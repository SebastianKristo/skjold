import React, { useEffect, useState } from 'react';
import { GlimtLogo } from './icons.jsx';
import { openExternal } from './api.js';
import { geminiNavn, claudeNavn } from './kiModeller.mjs';

// «Sett opp KI»: to kort for skytjenestene som bare trenger en API-nøkkel.
// Gemini Flash har et gratisnivå; Claude betales per bruk med eget budsjett.
// Vises øverst i KI-innstillingene og i KI-arket når ingen modeller er satt opp.
// Nøkkelen sendes til serveren og lagres kryptert der; appen får bare vite om den er satt (*_key_set).
// api(sti, valg) er et kall mot Notat-serveren som gir JSON og kaster ved feil.
const LENKE = { gemini: 'https://aistudio.google.com/apikey', claude: 'https://platform.claude.com/settings/keys' };
const NAVN = { gemini: 'Gemini Flash', claude: 'Claude' };
const BUDSJETT = [['50', '50 kr'], ['200', '200 kr'], ['500', '500 kr'], ['0', 'Ingen grense']];

const felt = { width: '100%', boxSizing: 'border-box', height: 38, borderRadius: 9, border: 0, background: 'var(--s4)', color: 'var(--text)', padding: '0 11px', font: 'inherit', fontSize: 14, outline: 'none' };
const knapp = (bg, fg) => ({ height: 36, padding: '0 16px', borderRadius: 18, border: 0, background: bg, color: fg, font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' });
const pille = (bg, fg) => ({ fontSize: 11.5, fontWeight: 600, padding: '2px 8px', borderRadius: 10, background: bg, color: fg, whiteSpace: 'nowrap' });

// Små egne merker for kortene (ingen logoer fra Google eller Anthropic)
const Merke = ({ p }) => <span aria-hidden="true" style={{ width: 34, height: 34, flex: 'none', borderRadius: 10, background: p === 'gemini' ? 'var(--blue-bg)' : 'var(--yellow-bg)', display: 'grid', placeItems: 'center' }}>
  {p === 'gemini'
    ? <svg width="18" height="18" viewBox="0 0 24 24"><path d="M12 2c.7 5.3 4.7 9.3 10 10-5.3.7-9.3 4.7-10 10-.7-5.3-4.7-9.3-10-10 5.3-.7 9.3-4.7 10-10z" fill="var(--blue-fg)" /></svg>
    : <svg width="18" height="18" viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" stroke="var(--yellow-fg)" strokeWidth="2.4" strokeLinecap="round" /></svg>}
</span>;

export default function KiOppsett({ api, toast, onBrukt, kompakt, tittel = true }) {
  const [s, setS] = useState(null);           // serverinnstillingene (uten nøkler)
  const [feil, setFeil] = useState('');
  const [nokkel, setNokkel] = useState({ gemini: '', claude: '' });
  const [budsjett, setBudsjett] = useState(null);
  const [status, setStatus] = useState({});   // per leverandør: { ok, tekst, suggested }
  const [opptatt, setOpptatt] = useState('');

  const last = () => api('/api/settings').then(x => { setS(x); setFeil(''); }).catch(e => setFeil(e.message || 'Fikk ikke kontakt med serveren'));
  useEffect(() => { last(); }, []);

  if (feil) return <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{feil}</div>;
  if (!s) return <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>Henter …</div>;

  if (!s.admin) return <div style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '14px 16px', borderRadius: 14, background: 'var(--s3)' }}>
    <GlimtLogo size={34} />
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 15, fontWeight: 600 }}>KI er ikke satt opp</div>
      <div style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 2, lineHeight: 1.4 }}>Be administratoren sette opp KI. Gemini Flash er gratis, og Claude betales per bruk.</div>
    </div>
  </div>;

  const iBruk = p => s[p + '_enabled'] === 'true' && !!s[p + '_key_set'];
  const settStatus = (p, x) => setStatus(st => ({ ...st, [p]: x }));

  const test = async p => {
    setOpptatt(p + ':test'); settStatus(p, { tekst: 'Tester …' });
    const r = await api('/api/ai/test', { method: 'POST', body: JSON.stringify({ provider: p, key: nokkel[p] }) }).catch(e => ({ error: e.message }));
    setOpptatt('');
    if (!r.ok) return settStatus(p, { ok: false, tekst: r.error || 'Testen feilet' });
    const forslag = r.suggested ? ` · foreslår ${p === 'gemini' ? geminiNavn(r.suggested) : claudeNavn(r.suggested)}` : '';
    settStatus(p, { ok: true, tekst: `Nøkkelen virker · ${r.models} modeller${forslag}`, suggested: r.suggested });
  };

  const bruk = async p => {
    const ny = nokkel[p].trim();
    if (!ny && !s[p + '_key_set']) return settStatus(p, { ok: false, tekst: 'Lim inn nøkkelen først' });
    const body = { [p + '_enabled']: 'true' };
    if (ny) body[p + '_key'] = ny;
    if (p === 'claude') body.claude_budget = budsjett ?? s.claude_budget ?? '200';
    const standard = !s.default_model;
    if (standard) body.default_model = p === 'gemini' ? 'gemini:' : 'claude:' + (status.claude?.suggested || s.claude_model || 'claude-opus-5-5');
    setOpptatt(p + ':bruk');
    try {
      await api('/api/settings', { method: 'PUT', body: JSON.stringify(body) });
      setNokkel(n => ({ ...n, [p]: '' }));    // nøkkelen vises aldri igjen etter lagring
      await last();
      const m = await api('/api/models').catch(() => null);
      onBrukt?.(m);
      if (m?.errors?.[p]) { settStatus(p, { ok: false, tekst: m.errors[p] }); toast?.(m.errors[p]); }
      else { settStatus(p, { ok: true, tekst: 'Lagret og slått på' }); toast?.(`${NAVN[p]} er klar${standard ? ' · satt som standardmodell' : ''}`); }
    } catch (e) { settStatus(p, { ok: false, tekst: e.message }); toast?.(e.message); }
    setOpptatt('');
  };

  const kort = (p, overskrift, merkelapp, tekst) => {
    const st = status[p];
    return <div key={p} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 16, borderRadius: 16, background: 'var(--s2)', boxShadow: 'inset 0 0 0 1px var(--line2)', minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <Merke p={p} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 15.5, fontWeight: 650, lineHeight: 1.25 }}>{overskrift}</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
            <span style={p === 'gemini' ? pille('var(--green-bg)', 'var(--green-fg)') : pille('var(--s5)', 'var(--text3)')}>{merkelapp}</span>
            {iBruk(p) && <span style={pille('var(--accent-bg)', 'var(--accent-fg)')}>I bruk</span>}
          </div>
        </div>
      </div>
      <div style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.45 }}>{tekst}</div>
      <a href={LENKE[p]} onClick={e => { e.preventDefault(); openExternal(LENKE[p]); }} style={{ alignSelf: 'flex-start', fontSize: 13.5, fontWeight: 600, color: 'var(--accent-fg)', textDecoration: 'none' }}>
        {p === 'gemini' ? 'Få gratis nøkkel' : 'Lag nøkkel'} ↗</a>
      <input type="password" autoComplete="off" spellCheck={false} aria-label={`API-nøkkel for ${NAVN[p]}`} value={nokkel[p]} onChange={e => setNokkel(n => ({ ...n, [p]: e.target.value }))}
        placeholder={s[p + '_key_set'] ? '••••••••  (lagret)' : p === 'gemini' ? 'Lim inn nøkkelen (AIza…)' : 'Lim inn nøkkelen (sk-ant-…)'} style={felt} />
      {p === 'claude' && <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, color: 'var(--text3)' }}>
        <span style={{ flex: 1 }}>Månedsbudsjett{s.claude_used ? ` · brukt ca. ${s.claude_used} kr` : ''}</span>
        <select value={budsjett ?? s.claude_budget ?? '200'} onChange={e => setBudsjett(e.target.value)} style={{ ...felt, width: 'auto' }}>
          {BUDSJETT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" disabled={!!opptatt} onClick={() => test(p)} style={{ ...knapp('var(--s4)', 'var(--text)'), opacity: opptatt && opptatt !== p + ':test' ? .5 : 1 }}>{opptatt === p + ':test' ? 'Tester …' : 'Test'}</button>
        <button type="button" disabled={!!opptatt} onClick={() => bruk(p)} style={{ ...knapp('var(--text)', 'var(--bg)'), opacity: opptatt && opptatt !== p + ':bruk' ? .5 : 1 }}>{opptatt === p + ':bruk' ? 'Lagrer …' : 'Bruk'}</button>
      </div>
      {st?.tekst && <div role="status" style={{ fontSize: 12.5, lineHeight: 1.4, color: st.ok === false ? 'var(--red-fg)' : st.ok ? 'var(--green-fg)' : 'var(--muted)' }}>{st.tekst}</div>}
    </div>;
  };

  const privat = s.private_local === 'true'
    ? 'Sider merket privat sendes ikke: «Hold private sider lokalt» er på.'
    : 'Slå på «Hold private sider lokalt» hvis private sider ikke skal sendes.';
  return <div style={{ marginBottom: kompakt ? 0 : 30 }}>
    {tittel && <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
      {!kompakt && <GlimtLogo size={36} />}
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 17, fontWeight: 700 }}>Sett opp KI</div>
        <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2, lineHeight: 1.4 }}>Lim inn en nøkkel og trykk «Bruk». Nøkkelen lagres kryptert på serveren og vises ikke igjen.</div>
      </div>
    </div>}
    <div style={{ display: 'grid', gridTemplateColumns: kompakt ? '1fr' : 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
      {kort('gemini', 'Google Gemini Flash', 'Gratis',
        <>Rask modell med gratisnivå. Gratisnivået har grenser per minutt og per døgn. Google kan bruke data fra gratisnivået til å forbedre tjenestene sine. {privat}</>)}
      {kort('claude', 'Claude (Anthropic)', 'Betales per bruk',
        <>Sterk modell for lengre tekster og vanskelige spørsmål. Du betaler Anthropic for det du bruker. Notat stopper kallene når månedsbudsjettet er brukt opp.</>)}
    </div>
  </div>;
}
