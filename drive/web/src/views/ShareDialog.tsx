import { bekreft } from '../components/bekreft';
import { useEffect, useState } from 'preact/hooks';
import { api, ApiError, type Entry, type Share, type User } from '../api';
import { Icon } from '../components/icons';
import { Avatar, Modal, toast } from '../components/ui';
import { useKontor } from '../kontor';

type Rolle = 'viewer' | 'commenter' | 'editor';
const ROLLE: Record<Rolle, string> = { viewer: 'Kan se', commenter: 'Kan kommentere', editor: 'Kan redigere' };

/** En gjest invitert på e-post (GET /api/invitasjoner). */
export interface Invitasjon {
  id: string;
  email: string;
  navn: string | null;
  rolle: Rolle;
  status: 'invitert' | 'apnet' | 'utlopt';
  melding: string | null;
  sendt_at: number | null;
  apnet_at: number | null;
  sist_sett: number | null;
  utloper: number;
}
type EpostSvar = { sent: true; via: string } | { sent: false; reason: string };
const STATUS: Record<Invitasjon['status'], string> = { invitert: 'Invitert', apnet: 'Åpnet', utlopt: 'Utløpt' };
const sidenTekst = (ms: number) => {
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 2) return 'nå nettopp';
  if (min < 60) return `for ${min} min siden`;
  if (min < 48 * 60) return `for ${Math.round(min / 60)} t siden`;
  return new Date(ms).toLocaleDateString('nb-NO');
};

/** Del-dialogen: med andre brukere på serveren, og med lenke (passord, utløp, opplasting). */
export function ShareDialog({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const [shares, setShares] = useState<Share[]>([]);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<User[]>([]);
  const [role, setRole] = useState<Rolle>('viewer');
  const [linkRole, setLinkRole] = useState<Rolle>('viewer');
  // «Kan kommentere» gjelder bare i Skjold Kontor (i Drive er det det samme som «Kan se»).
  const kontor = useKontor();
  const roller: Rolle[] = kontor.aktiv ? ['viewer', 'commenter', 'editor'] : ['viewer', 'editor'];
  const [pw, setPw] = useState('');
  const [days, setDays] = useState('');
  const [upload, setUpload] = useState(false);
  // Invitasjon på e-post (gjester uten konto).
  const [invitasjoner, setInvitasjoner] = useState<Invitasjon[]>([]);
  const [melding, setMelding] = useState('');
  const [dager, setDager] = useState('30');
  const [epostOppsett, setEpostOppsett] = useState<string | null | undefined>(undefined);
  const [sendt, setSendt] = useState<{ url: string; email: EpostSvar } | null>(null);

  const load = () => Promise.all([
    api.get<{ shares: Share[] }>(`/api/shares?id=${encodeURIComponent(entry.id)}`).then((r) => setShares(r.shares)),
    api.get<{ invitasjoner: Invitasjon[] }>(`/api/invitasjoner?id=${encodeURIComponent(entry.id)}`).then((r) => setInvitasjoner(r.invitasjoner)).catch(() => undefined),
  ]);
  useEffect(() => void load(), [entry.id]);
  useEffect(() => void api.get<{ oppsett: string | null }>('/api/epost').then((r) => setEpostOppsett(r.oppsett)).catch(() => setEpostOppsett(null)), []);
  useEffect(() => {
    if (!q.trim()) return setHits([]);
    const t = setTimeout(() => void api.get<{ users: User[] }>(`/api/users/search?q=${encodeURIComponent(q.trim())}`).then((r) => setHits(r.users)), 200);
    return () => clearTimeout(t);
  }, [q]);

  const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Noe gikk galt', { error: true });
  // Del med en e-postadresse (Skjold Post): POST /api/shares/email. For Dokument, Regneark og Presentasjon går lenken i
  // e-posten rett til Skjold Kontor (serveren velger lenken).
  const epost = q.trim();
  const erEpost = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(epost);
  const sendEpost = async () => {
    try {
      const r = await api.post<{ url: string; email: EpostSvar }>('/api/shares/email', { id: entry.id, email: epost, role, message: melding.trim() || undefined, dager: Number(dager) });
      setQ('');
      setMelding('');
      if (r.email.sent) toast(`Invitasjonen er sendt til ${epost}`);
      else {
        await navigator.clipboard?.writeText(r.url).catch(() => undefined);
        setSendt(r);
      }
      void load();
    } catch (e) {
      fail(e);
    }
  };
  const sendIgjen = async (i: Invitasjon) => {
    try {
      const r = await api.post<{ url: string; email: EpostSvar }>(`/api/invitasjoner/${i.id}/send`, {});
      if (r.email.sent) toast(`Sendt på nytt til ${i.email}`);
      else {
        await navigator.clipboard?.writeText(r.url).catch(() => undefined);
        setSendt(r);
      }
      void load();
    } catch (e) {
      fail(e);
    }
  };
  const fjernGjest = async (i: Invitasjon) => {
    if (!await bekreft(`Fjerne tilgangen for ${i.navn ?? i.email}? Lenken slutter å virke med en gang.`, 'Fjern tilgang')) return;
    try {
      await api.del(`/api/invitasjoner/${i.id}`);
      toast('Tilgangen er fjernet');
    } catch (e) { fail(e); }
    void load();
  };
  const addUser = async (u: User) => {
    try {
      await api.post('/api/shares', { id: entry.id, kind: 'user', user_id: u.id, role });
      setQ('');
      toast(`Delt med ${u.name}`);
      void load();
    } catch (e) {
      fail(e);
    }
  };
  const addLink = async () => {
    try {
      const s = await api.post<Share>('/api/shares', {
        id: entry.id, kind: 'link', role: linkRole, password: pw || undefined, allow_upload: upload,
        expires_at: days ? Date.now() + Number(days) * 86400_000 : undefined,
      });
      // Utklippstavlen finnes bare på https og kan være sperret. Lenken er laget uansett.
      const kopiert = navigator.clipboard ? await navigator.clipboard.writeText(s.url!).then(() => true, () => false) : false;
      toast(kopiert ? 'Lenken er laget og kopiert' : 'Lenken er laget. Kopier den fra listen.');
      setPw('');
      void load();
    } catch (e) {
      fail(e);
    }
  };
  const remove = async (s: Share) => {
    await api.del(`/api/shares/${s.id}`).catch(fail);
    void load();
  };
  const setShareRole = async (s: Share, r: string) => {
    await api.patchUrl(`/api/shares/${s.id}`, { role: r }).catch(fail);
    void load();
  };

  const users = shares.filter((s) => s.kind === 'user');
  // Lenkene til invitasjonene vises under «Gjester», ikke som vanlige lenker.
  const links = shares.filter((s) => s.kind === 'link' && !s.invitasjon);
  return (
    <Modal title={`Del «${entry.name}»`} onClose={onClose} wide>
      <section class="del-seksjon">
        <h3>Personer</h3>
        <div class="sok-bruker">
          <input placeholder="Navn, brukernavn eller e-post" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
          <select value={role} onChange={(e) => setRole((e.target as HTMLSelectElement).value as Rolle)}>
            {roller.map((r) => <option key={r} value={r}>{ROLLE[r]}</option>)}
          </select>
        </div>
        {erEpost && !hits.some((u) => u.email?.toLowerCase() === epost.toLowerCase()) && (
          <div class="invitasjon-skjema">
            <div class="invitasjon-til">
              <span class="lenke-ikon"><Icon name="share" size={18} /></span>
              <span><b>Inviter {epost}</b><small class="dempet">Trenger ingen konto. Hen skriver bare inn navnet sitt.</small></span>
            </div>
            <textarea rows={2} maxLength={500} placeholder="Melding (valgfritt)" value={melding} onInput={(e) => setMelding((e.target as HTMLTextAreaElement).value)} />
            <div class="invitasjon-valg">
              <select value={dager} onChange={(e) => setDager((e.target as HTMLSelectElement).value)} aria-label="Hvor lenge lenken virker">
                <option value="1">Virker i 1 dag</option>
                <option value="7">Virker i 7 dager</option>
                <option value="30">Virker i 30 dager</option>
                <option value="90">Virker i 90 dager</option>
                <option value="365">Virker i 1 år</option>
              </select>
              <span class="flex" />
              <button class="knapp hoved" onClick={() => void sendEpost()}><Icon name="share" size={18} /> {epostOppsett === null ? 'Lag invitasjon' : 'Send invitasjon'}</button>
            </div>
            {epostOppsett === null && <small class="dempet">E-post er ikke satt opp på serveren. Du får lenken og kan sende den selv.</small>}
          </div>
        )}
        {sendt && (
          <div class="invitasjon-kopi">
            <span><b>E-posten ble ikke sendt.</b> Lenken er kopiert, så du kan sende den selv.</span>
            <code class="mono">{sendt.url}</code>
            <div class="invitasjon-valg">
              <button class="knapp" onClick={() => void navigator.clipboard.writeText(sendt.url).then(() => toast('Kopiert'))}><Icon name="copy" size={18} /> Kopier lenken</button>
              <button class="lenkeknapp" onClick={() => setSendt(null)}>Lukk</button>
            </div>
          </div>
        )}
        {hits.length > 0 && (
          <ul class="treff">
            {hits.map((u) => (
              <li key={u.id}>
                <button onClick={() => void addUser(u)}>
                  <Avatar name={u.name} url={u.avatar_url} ring={u.ring} px={30} />
                  <span><b>{u.name}</b><small class="dempet">{u.email ?? u.username}</small></span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <ul class="delinger">
          {users.length === 0 && <li class="dempet">Ikke delt med noen ennå.</li>}
          {users.map((s) => (
            <li key={s.id}>
              <Avatar name={s.user!.name} url={s.user!.avatar_url} ring={s.user!.ring} px={32} />
              <span class="hvem"><b>{s.user!.name}</b><small class="dempet">{s.user!.email ?? s.user!.username}</small></span>
              <select value={s.role} onChange={(e) => void setShareRole(s, (e.target as HTMLSelectElement).value)}>
                {[...new Set([...roller, s.role as Rolle])].map((r) => <option key={r} value={r}>{ROLLE[r]}</option>)}
              </select>
              <button class="ikonknapp" onClick={() => void remove(s)} aria-label="Fjern"><Icon name="close" size={18} /></button>
            </li>
          ))}
        </ul>
      </section>

      {invitasjoner.length > 0 && (
        <section class="del-seksjon">
          <h3>Gjester</h3>
          <ul class="delinger">
            {invitasjoner.map((i) => (
              <li key={i.id}>
                <Avatar name={i.navn ?? i.email} px={32} />
                <span class="hvem">
                  <b>{i.navn ?? i.email}</b>
                  <small class="dempet">
                    {[i.navn && i.email, ROLLE[i.rolle], i.sist_sett ? `sist sett ${sidenTekst(i.sist_sett)}` : null].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <span class={`status-brikke ${i.status}`}>{STATUS[i.status]}</span>
                {i.status !== 'utlopt' && <button class="ikonknapp" title="Send på nytt" onClick={() => void sendIgjen(i)}><Icon name="refresh" size={18} /></button>}
                <button class="ikonknapp" title="Fjern tilgang" onClick={() => void fjernGjest(i)}><Icon name="close" size={18} /></button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section class="del-seksjon">
        <h3>Lenker</h3>
        <ul class="delinger">
          {links.map((s) => (
            <li key={s.id}>
              <span class="lenke-ikon"><Icon name="link" size={18} /></span>
              <span class="hvem">
                <code class="mono">{s.url}</code>
                <small class="dempet">
                  {[s.role !== 'viewer' && ROLLE[s.role as Rolle], s.has_password && 'passord', s.allow_upload && 'opplasting', s.expires_at && `utløper ${new Date(s.expires_at).toLocaleDateString('nb-NO')}`].filter(Boolean).join(' · ') || 'alle med lenken kan se'}
                </small>
              </span>
              <button class="ikonknapp" title="Kopier" onClick={() => void navigator.clipboard.writeText(s.url!).then(() => toast('Kopiert'))}><Icon name="copy" size={18} /></button>
              <button class="ikonknapp" title="Stopp deling" onClick={() => void remove(s)}><Icon name="trash" size={18} /></button>
            </li>
          ))}
        </ul>
        <div class="ny-lenke">
          <input type="password" placeholder="Passord (valgfritt)" value={pw} onInput={(e) => setPw((e.target as HTMLInputElement).value)} autoComplete="new-password" />
          <select value={linkRole} onChange={(e) => setLinkRole((e.target as HTMLSelectElement).value as Rolle)} aria-label="Hva kan de med lenken gjøre?">
            {roller.map((r) => <option key={r} value={r}>{ROLLE[r]}</option>)}
          </select>
          <select value={days} onChange={(e) => setDays((e.target as HTMLSelectElement).value)}>
            <option value="">Utløper aldri</option>
            <option value="1">1 dag</option>
            <option value="7">7 dager</option>
            <option value="30">30 dager</option>
          </select>
          {entry.type === 'folder' && (
            <label class="avkryss"><input type="checkbox" checked={upload} onChange={(e) => setUpload((e.target as HTMLInputElement).checked)} /> La andre laste opp</label>
          )}
          <button class="knapp hoved" onClick={() => void addLink()}><Icon name="link" size={18} /> Lag lenke</button>
        </div>
      </section>
    </Modal>
  );
}
