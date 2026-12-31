import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../components/icons';
import { Avatar, toast, Wordmark } from '../components/ui';

interface GjestInfo {
  tjeneste: string;
  tittel: string;
  type: 'file' | 'folder';
  eier: { name: string; avatar_url: string | null };
  rolle: 'viewer' | 'commenter' | 'editor';
  utloper: number;
  navn: string | null;
}

const RETT: Record<GjestInfo['rolle'], string> = { viewer: 'Du kan se og laste ned.', commenter: 'Du kan se og kommentere.', editor: 'Du kan se og redigere.' };

/**
 * /g/<nøkkel>: invitasjonen fra e-posten. Gjesten skriver navnet sitt og får tilgang til det som er delt.
 * Ingen konto. Serveren bestemmer hvor gjesten går etterpå (alltid en side her).
 */
export function GjestSide({ nokkel }: { nokkel: string }) {
  const [info, setInfo] = useState<GjestInfo | null>(null);
  const [feil, setFeil] = useState('');
  const [navn, setNavn] = useState('');
  const [sender, setSender] = useState(false);

  useEffect(() => {
    void fetch('/api/gjest/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nokkel }) })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error ?? 'Lenken virker ikke lenger. Be avsenderen om en ny.');
        setInfo(j);
        if (j.navn) setNavn(j.navn);
      })
      .catch((e) => setFeil(e instanceof Error ? e.message : 'Fikk ikke kontakt med serveren'));
  }, [nokkel]);

  const apne = async (e: Event) => {
    e.preventDefault();
    if (!navn.trim()) return toast('Skriv inn navnet ditt', { error: true });
    setSender(true);
    try {
      const r = await fetch('/api/gjest/apne', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nokkel, navn: navn.trim() }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? 'Noe gikk galt');
      // Bare stier på denne serveren (serveren lager dem; vi sjekker likevel).
      if (typeof j.til === 'string' && j.til.startsWith('/s/')) location.replace(j.til);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Noe gikk galt', { error: true });
      setSender(false);
    }
  };

  return (
    <div class="offentlig-skall gjest-side">
      <header><a href="/"><Wordmark /></a></header>
      <main>
        {feil ? (
          <div class="innlogging-kort gjest-kort">
            <Icon name="lock" size={32} />
            <h1>Lenken virker ikke</h1>
            <p class="dempet">{feil}</p>
          </div>
        ) : !info ? (
          <div class="laster-side"><span class="spinner" /></div>
        ) : (
          <form class="innlogging-kort gjest-kort" onSubmit={apne}>
            <div class="gjest-eier">
              <Avatar name={info.eier.name} url={info.eier.avatar_url} px={44} />
              <div><small class="dempet">{info.tjeneste}</small><b>{info.eier.name} har delt med deg</b></div>
            </div>
            <div class="gjest-delt">
              <span class="gjest-ikon"><Icon name={info.type === 'folder' ? 'folder' : 'file'} size={22} /></span>
              <span><b>{info.tittel}</b><small class="dempet">{RETT[info.rolle]}</small></span>
            </div>
            <h1>Hva heter du?</h1>
            <p class="dempet">Du trenger ingen konto. Navnet vises for {info.eier.name}{info.rolle !== 'viewer' ? ' og de andre som er med' : ''}.</p>
            <label class="felt">
              <span>Navnet ditt</span>
              <input autoFocus required maxLength={60} autoComplete="name" value={navn} onInput={(e) => setNavn((e.target as HTMLInputElement).value)} placeholder="Fornavn og etternavn" />
            </label>
            <button class="knapp hoved bred" disabled={sender}>{sender ? 'Åpner …' : 'Åpne'}</button>
            <p class="dempet liten">Lenken virker til {new Date(info.utloper).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>
          </form>
        )}
      </main>
    </div>
  );
}

/** «Du er inne som Nina · Glem meg»: linja for gjester på delte sider. */
export function GjestLinje({ navn }: { navn: string }) {
  const glem = async () => {
    const r = await fetch('/api/gjest/glem', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => null);
    if (!r?.ok) { toast('Kunne ikke glemme deg på denne enheten. Prøv igjen.', { error: true }); return; }
    toast('Du er glemt på denne enheten');
    location.replace('/');
  };
  return (
    <div class="gjest-linje">
      <Icon name="people" size={16} />
      <span>Du er inne som <b>{navn}</b></span>
      <button class="lenkeknapp" onClick={() => void glem()}>Glem meg på denne enheten</button>
    </div>
  );
}
