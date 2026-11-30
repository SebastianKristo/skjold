import React, { useEffect, useState } from 'react';
import { Avatar } from './Avatar.jsx';

const fmt = d => d ? new Date(d).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';

// Innstillinger → Skjold Cloud (bare administrator). Nøkkelen lagres på serveren og vises aldri igjen.
export function SkjoldCloud({ ctx }) {
  const { api, Row, Group, btn, field, mono, toast } = ctx;
  const [st, setSt] = useState(null), [key, setKey] = useState(''), [busy, setBusy] = useState(false);
  const load = () => api('/api/skjold').then(setSt).catch(e => toast(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => { // følg med mens den venter på nytt forsøk
    if (!st || st.connected || !st.retry_at) return;
    const t = setInterval(load, 5000); return () => clearInterval(t);
  }, [st?.connected, st?.retry_at]);
  if (!st) return <div style={{ color: 'var(--muted)' }}>Henter …</div>;

  const connect = async () => {
    setBusy(true);
    try { const s = await api('/api/skjold/key', { method: 'POST', body: JSON.stringify({ key }) }); setSt(s); setKey(''); toast(s.connected ? 'Koblet til Skjold Cloud' : s.error?.message || 'Ikke koblet ennå'); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!confirm('Koble Notat fra Skjold Cloud? Den offentlige adressen og «Logg inn med Skjold» slutter å virke. Brukerne og sidene beholdes.')) return;
    setBusy(true);
    try { setSt(await api('/api/skjold/disconnect', { method: 'POST' })); toast('Koblet fra'); } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const sync = () => api('/api/skjold/sync', { method: 'POST' }).then(r => { setSt(r.status); toast(`Medlemmer synket · ${r.created} nye`); }).catch(e => toast(e.message));
  const how = st.source === 'miljø' ? 'automatisk med SKJOLD_CLOUD_KEY' : st.source === 'innstillinger' ? 'automatisk med nøkkel fra innstillingene' : 'automatisk';

  return <>
    <Group title="Status">
      {st.connected ? <>
        <Row label="Koblet til Skjold Cloud" badge="Koblet" desc={`Koblet ${how} · ${fmt(st.paired_at)}`}>
          <button disabled={busy} style={btn('var(--red-bg)', 'var(--red-fg)')} onClick={disconnect}>Koble fra</button></Row>
        {st.account && <Row label={<span style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Avatar src={st.account.picture} name={st.account.name} email={st.account.email} size={32} bg="var(--s1)" ring />{st.account.name || st.account.email}</span>} desc={st.account.name ? st.account.email : 'Skjold-konto'} />}
        <Row label="Adresse" desc={st.url ? 'Delte og publiserte lenker bruker denne adressen' : st.remote?.error || 'Ingen offentlig adresse fra Skjold Cloud'}>
          {st.url ? <a href={st.url} target="_blank" rel="noreferrer" style={{ ...mono, fontSize: 13, color: 'var(--text)' }}>{st.url.replace(/^https?:\/\//, '')}</a> : <span style={{ color: 'var(--muted)', fontSize: 13 }}>–</span>}</Row>
        <Row label="Tunnel" desc="cloudflared i API-containeren">{<span style={{ fontSize: 13, color: st.tunnel.running ? 'var(--green-fg)' : 'var(--muted)' }}>{st.tunnel.running ? '● Kjører' : st.url ? 'Starter …' : 'Av'}</span>}</Row>
        <Row label="Logg inn med Skjold" desc={st.oidc ? 'Medlemmer logger inn med Skjold-kontoen. Kontoer kobles på e-post.' : 'Ikke slått på i Skjold Cloud'}><span style={{ fontSize: 13, color: st.oidc ? 'var(--green-fg)' : 'var(--muted)' }}>{st.oidc ? 'På' : 'Av'}</span></Row>
        <Row label="Medlemmer" desc={st.members.error ? 'Synk feilet: ' + st.members.error : `${st.members.count} fra Skjold Cloud · sist synket ${fmt(st.members.at)}`}><button style={btn()} onClick={sync}>Synk nå</button></Row>
      </> : <Row label="Ikke koblet" desc={st.error ? st.error.message + (st.retry_at ? ` Nytt forsøk ${fmt(st.retry_at)}.` : '') : st.paused ? 'Koblet fra. Legg inn en nøkkel for å koble til igjen.' : 'Lag en koblingsnøkkel i Skjold Cloud og lim den inn under.'} />}
    </Group>
    {!st.connected && <Group title="Koblingsnøkkel">
      <Row label="Nøkkel fra Skjold Cloud" desc={st.env_key && !st.paused ? 'SKJOLD_CLOUD_KEY er satt på serveren. En nøkkel her brukes i stedet.' : 'Starter med skk_. Lagres kryptert på serveren.'}>
        <input type="password" value={key} placeholder={st.key_set ? '••••••••  (lagret)' : 'skk_…'} onChange={e => setKey(e.target.value)} onKeyDown={e => e.key === 'Enter' && key && connect()} style={{ ...field, ...mono, maxWidth: 220 }} />
        <button disabled={busy || !key.trim()} style={btn('var(--text)', 'var(--bg)')} onClick={connect}>{busy ? 'Kobler …' : 'Koble til'}</button></Row>
    </Group>}
  </>;
}
