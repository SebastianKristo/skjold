// «Send e-post fra skjold-lab.com» (Skjold Post): en enkel sendeside for tjenesteeieren. E-posten sendes av Skjold Cloud
// via Proton Mail (SMTP-innsending). Innboksen leses i Proton-appen; se skjold/sky/README.md «Skjold Post».
import { useEffect, useState } from 'preact/hooks';
import { kall, S, visMelding } from './felles';
import { Sidehode } from './ui';

interface PostInfo { aktiv: boolean; kanSende: boolean; navn: string; vert: string; port: number; avsendere: string[] }

const MALER: [string, string][] = [['del', 'Du har fått tilgang til …'], ['ny_innlogging', 'Ny innlogging'], ['kode', 'Kode for innlogging'], ['tilbakestill', 'Tilbakestill passord'], ['bekreft', 'Bekreft e-postadressen'], ['brev', 'Brev (denne siden)']];

export function SendEpost() {
  const [info, setInfo] = useState<PostInfo | null>(null), [feil, setFeil] = useState('');
  const [fra, setFra] = useState(''), [fraNavn, setFraNavn] = useState('Skjold Lab'), [til, setTil] = useState(''), [svarTil, setSvarTil] = useState('');
  const [emne, setEmne] = useState(''), [tekst, setTekst] = useState(''), [opptatt, setOpptatt] = useState(false);
  useEffect(() => {
    kall<PostInfo>('GET', '/api/hjem/post').then((i) => { setInfo(i); setFra(i.avsendere[0] || ''); }).catch((e) => setFeil((e as Error).message));
  }, []);
  const send = async () => {
    setOpptatt(true);
    try {
      await kall('POST', '/api/hjem/post/send', { fra, fraNavn, til, emne, tekst, svarTil: svarTil || undefined });
      visMelding('E-posten er sendt'); setTil(''); setEmne(''); setTekst('');
    } catch (e) { visMelding((e as Error).message); }
    setOpptatt(false);
  };
  const etikett = 'width:110px;flex-shrink:0;color:var(--demp);font-size:13.5px';
  const klar = !!(fra && til.trim() && emne.trim() && tekst.trim());
  return (
    <div class="inn k-side">
      <Sidehode tittel="Send e-post" under="Send fra skjold-lab.com med Skjold Post. E-posten går gjennom Proton Mail, og svar havner i Proton-innboksen." />
      {feil && <div style={S.kort}><span style={S.liten}>{feil}</span></div>}
      {info && !info.kanSende && <div style={S.kort}><span style={S.liten}>Bare tjenesteeieren kan sende e-post fra domenet.</span></div>}
      {info && info.kanSende && !info.aktiv && <div style={S.kort + ';border-color:#5a4420'}>
        <b>Skjold Post er ikke satt opp ennå</b>
        <span style={S.liten}>Lag en adresse på skjold-lab.com i Proton, lag et SMTP-token for den, og legg det inn i Skjold Cloud med <span class="mono">npx wrangler secret put SMTP_TOKEN</span> (og <span class="mono">SMTP_BRUKER</span>). Hele oppskriften står i <span class="mono">skjold/sky/README.md</span> under «Skjold Post».</span>
      </div>}
      {info && info.kanSende && info.aktiv && <div style={S.kort}>
        <div style={S.rad + ';border-top:none'}><span style={etikett}>Fra</span>
          <input value={fraNavn} onInput={(e) => setFraNavn(e.currentTarget.value)} placeholder="Navn" style={S.felt + ';max-width:200px'} />
          <select value={fra} onChange={(e) => setFra(e.currentTarget.value)} style={S.felt + ';flex:1;appearance:auto'}>{info.avsendere.map((a) => <option key={a} value={a}>{a}</option>)}</select></div>
        <div style={S.rad}><span style={etikett}>Til</span><input value={til} onInput={(e) => setTil(e.currentTarget.value)} placeholder="ola@eksempel.no, kari@eksempel.no" style={S.felt} inputMode="email" /></div>
        <div style={S.rad}><span style={etikett}>Svar til</span><input value={svarTil} onInput={(e) => setSvarTil(e.currentTarget.value)} placeholder="Valgfritt – ellers svarer de til avsenderen" style={S.felt} inputMode="email" /></div>
        <div style={S.rad}><span style={etikett}>Emne</span><input value={emne} onInput={(e) => setEmne(e.currentTarget.value)} placeholder="Emne" style={S.felt} /></div>
        <textarea value={tekst} onInput={(e) => setTekst(e.currentTarget.value)} placeholder="Skriv e-posten her. Tom linje gir nytt avsnitt." rows={12}
          style="border-radius:12px;border:1px solid var(--kant);background:#101011;padding:12px 14px;font:inherit;font-size:15px;color:inherit;resize:vertical;width:100%" />
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <button disabled={!klar || opptatt} onClick={() => void send()} class="k-knapp gull">{opptatt ? 'Sender …' : 'Send'}</button>
          <span style={S.liten}>Høyst 10 mottakere. Sendes via {info.vert}:{info.port} (STARTTLS).</span>
        </div>
      </div>}
      {info && info.kanSende && <div style={S.kort}>
        <span style="font-size:17px;font-weight:600">Malene</span>
        <span style={S.liten}>E-postene Skjold sender av seg selv. Åpne en for å se hvordan den ser ut (med eksempeltekst).</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap">{MALER.map(([id, n]) => <a key={id} href={'/api/hjem/post/mal/' + id} target="_blank" rel="noopener" class="k-knapp liten">{n}</a>)}</div>
      </div>}
      <div style={S.kort}>
        <span style="font-size:17px;font-weight:600">Innboksen</span>
        <span style={S.liten}>Proton lar bare egne apper og Proton Mail Bridge lese e-post (IMAP). Les og svar derfor i Proton-appen eller på mail.proton.me. Vil du ha innboksen i Apple Mail eller Thunderbird, kjør Proton Mail Bridge på en Mac eller PC.</span>
      </div>
    </div>);
}
