import { useEffect, useRef, useState } from 'preact/hooks';
import { kall } from './felles';
import { Sidehode } from './ui';
import './oppsett.css';

const sti = '/api/hjem/konto/oppsett';
const typer = { receipt: 'Kvitteringer', order: 'Ordre', invoice: 'Faktura', credit_note: 'Kreditnota' };
type Type = keyof typeof typer;
type Valg = 'pakker' | 'post' | 'drive' | 'bilder';
type Server = { id: string; navn: string; kind: string; adresse: string | null; backup: number | null };
type Post = { id: string; provider: string; kinds: Type[]; sist: number | null; venter: boolean };
type Data = { servere: Server[]; post: Post[] };
const tekst = { pakker: 'Pakker', post: 'E-post til Finans', drive: 'Skjold Drive', bilder: 'Skjold Bilder' };
const tjenester = { pakker: 'skjold-lab', post: 'skjold-lab', drive: 'skjold-drive', bilder: 'skjold-bilder' };
const maal = { proton: 'Proton Drive', google: 'Google Drive', onedrive: 'OneDrive' };
const ikoner = {
  pakker: 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',
  post: 'M3 5h18v14H3z M3 6l9 7 9-7',
  drive: 'M2 6h8l2 2h10v12H2z M2 11h20',
  bilder: 'M3 3h18v18H3z M3 17l6-6 5 5 3-3 4 4 M16 7h1v1h-1z',
};
function Kode({ verdi, privat = false }: { verdi: string; privat?: boolean }) {
  const [status, vis] = useState('');
  const [aapen, sett] = useState(false);
  return <div class="ko-kode">
    <code>{privat && !aapen ? '•••• •••• •••• ••••' : verdi}</code>
    {privat && <button onClick={() => sett(!aapen)}>{aapen ? 'Skjul' : 'Vis'}</button>}
    <button onClick={async () => { try { await navigator.clipboard.writeText(verdi); vis('Kopiert'); } catch { vis('Kopier manuelt'); sett(true); } }}>{status || 'Kopier'}</button>
  </div>;
}

export function KontoOppsett() {

  const [vert, settVert] = useState('');
  let terminal = '';
  try {
    const url = new URL(vert.includes('://') ? vert : 'https://' + vert);
    if (url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash)
      terminal = url.origin + '/webterminal/ttyd/';
  } catch { /* Ufullstendig adresse */ }
  const [d, data] = useState<Data>({ servere: [], post: [] });
  const [valg, velg] = useState<Valg>('post');
  const [id, server] = useState('');
  const [steg, gaa] = useState(0);
  const [leverandor, bytt] = useState('proton');
  const [dest, maalvalg] = useState<keyof typeof maal>('proton');
  const [kinds, typerValgt] = useState<Type[]>(['receipt']);
  const [samtykke, tillat] = useState(false);
  const [kode, settKode] = useState('');
  const [feil, si] = useState('');
  const [venter, jobb] = useState(false);
  const tittel = useRef<HTMLHeadingElement>(null);
  const post = valg === 'post', drive = valg === 'drive', proton = leverandor === 'proton';
  const aktuelle = d.servere.filter(x => x.kind === tjenester[valg]);
  if (post) aktuelle.unshift({ id: "srv_lokal", navn: "Selvstendig Finans på Unraid", kind: "finans", adresse: null, backup: null });
  const valgt = id ? aktuelle.find(x => x.id === id) : aktuelle[0];
  const unraid = valgt?.id === 'srv_lokal';
  const aktiv = d.post.find(x => x.id === valgt?.id);
  const stegNavn = post ? ['Velg postkasse', 'Velg bilag', 'Klargjør e-post', 'Gi tilgang', 'Koble til og test']
    : ['Velg server', 'Klargjør lagring', 'Koble til skylager', 'Velg innhold', 'Kontroller kopien'];
  const siste = steg === stegNavn.length - 1;
  const type = dest === 'proton' ? 'protondrive' : dest === 'google' ? 'drive' : 'onedrive';
  const navn = drive ? dest : type;
  const les = async () => data(await kall<Data>('GET', sti));
  async function utfor(fn: () => Promise<void>) {
    si(''); jobb(true);
    try { await fn(); } catch (e) { si((e as Error).message); } finally { jobb(false); }
  }
  useEffect(() => { void utfor(les); }, []);
  useEffect(() => { if (steg) tittel.current?.focus(); }, [steg]);
  function nullstill(v: Valg, s = '') {
    velg(v); server(s); gaa(0); tillat(false); settKode(''); si('');
  }
  const lag = () => utfor(async () => {
    if (!valgt) return;
    const r = await kall<{kode:string}>('POST', sti, { server: valgt.id, provider: leverandor, samtykke, kinds });
    settKode(r.kode); gaa(4); await les();
  });
  const fjern = (p: Post) => utfor(async () => {
    if (!confirm('Stopp nye leveringer og slett ventende bilag fra Cloud? Allerede importerte bilag blir i Finans.')) return;
    await kall('DELETE', sti + '?server=' + encodeURIComponent(p.id));
    nullstill('post'); await les();
  });
  return <div class="k-side ko">
    <Sidehode tittel="E-post og backup" under="Velg hva du vil koble til. Du kan gå tilbake og endre valgene underveis." />
    <div class="ko-valg">{(Object.keys(tekst) as Valg[]).map(v =>
      <button disabled={venter} aria-pressed={valg === v} onClick={() => nullstill(v)} key={v}>
        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d={ikoner[v]} /></svg>
        {tekst[v]}
      </button>)}</div>
    {valg === 'pakker' ? <PakkeOppsett /> : <section class="ko-kort" aria-labelledby="ko-tittel">
      <div class="ko-linje" role="progressbar" aria-label={tekst[valg]} aria-valuemin={1} aria-valuenow={steg+1} aria-valuemax={5}>
        {stegNavn.map((v,i) => <span key={v} class={i <= steg ? 'ko-fylt' : ''} />)}
      </div>
      <small>STEG {steg+1} AV 5 · {tekst[valg]}</small>
      <h2 ref={tittel} tabIndex={-1} id="ko-tittel">{stegNavn[steg]}</h2>
      {!steg && <>
        <label>Din {post ? 'Finans' : tekst[valg]}-server
          <select disabled={!valgt || venter} value={valgt?.id || ''} onChange={e => nullstill(valg,e.currentTarget.value)}>
            {!valgt && <option>Ingen tilkoblet server</option>}
            {aktuelle.map(x => <option value={x.id}>{x.navn} · {x.adresse ? new URL(x.adresse).host : x.id === 'srv_lokal' ? 'Lokal import' : x.id}</option>)}
          </select>
        </label>
        {!valgt && <p>Logg inn som eier og koble serveren til denne kontoen via Skjold Cloud i tjenestens innstillinger. <a href="/konto/?side=cloud">Se tjenestene dine</a></p>}
        {post ? aktiv ? <p>{aktiv.provider === 'proton' ? 'Proton Mail' : 'Gmail'} er valgt. Gå til tilkoblingen for å sjekke status eller trekke tilbake tilgang.</p> : <>
          <p>Finans henter bare meldinger fra egne bilagsmapper. Du trenger tilgang til serveren som kjører leseren for å installere leseren én gang.</p>
          <div class="ko-valg">{['proton','gmail'].map(x => <button aria-pressed={leverandor === x} onClick={() => { bytt(x); tillat(false); }}>{x === 'proton' ? 'Proton Mail' : 'Gmail'}</button>)}</div>
          <p>{proton ? 'Du trenger et betalt Proton-abonnement med Bridge. Har du allerede Bridge i Lab, kan du bruke den videre.' : 'Du trenger totrinnsbekreftelse og en Google-konto som tillater app-passord.'}</p>
        </> : <>
          <p>{drive ? 'Ta versjonerte kopier av valgte mapper med Restic.' : 'Kopier originalbilder og videoer til et ekstra skylager. Endringer i databasen og albumstruktur krever egen backup.'}</p>
          <label>Hvor vil du lagre kopien?<select value={dest} onChange={e => maalvalg(e.currentTarget.value as keyof typeof maal)}>
            {Object.entries(maal).map(([k,v]) => <option value={k}>{v}</option>)}</select></label>
          {dest === 'proton' && <p>Proton Drive i rclone er i beta. Behold en ekstra kopi og prøv gjenoppretting.</p>}
        </>}
      </>}
      {post && steg === 1 && <>
        <p>Velg dokumentene du vil dele. Opprett mappene med nøyaktig disse navnene i Proton Mail eller som etiketter i Gmail. Flytt først én ufarlig testkvittering dit.</p>
        {(Object.keys(typer) as Type[]).map(k => <label class="ko-rad"><input type="checkbox" checked={kinds.includes(k)} onChange={() => { tillat(false); typerValgt(kinds.includes(k) ? kinds.filter(x => x !== k) : [...kinds,k]); }} />Skjold-{typer[k]}</label>)}
        <p>Hele meldingen med vedlegg følger med. Bruk bare disse mappene til bilag. Lag eventuelt en regel hos leverandøren for en bestemt avsender etter testen.</p>
      </>}
      {post && steg === 2 && (proton ? <>
        <h3>Proton Mail Bridge</h3>
        {unraid ? <>
          <p>Bruk serveren der skjold-protonmail er installert. Åpne en lokal konsoll eller skriv inn din egen sikre Unraid-adresse her. Adressen brukes bare til å åpne terminalen.</p>
          <label>Unraid-adresse<input value={vert} placeholder="https://server.example.org" onInput={e => settVert(e.currentTarget.value.trim())} /></label>
          {terminal ? <a target="_blank" rel="noopener noreferrer" href={terminal}>Åpne terminalen på {new URL(terminal).host} ↗</a> : vert && <p>Bruk en HTTPS-adresse uten sti, eller åpne serverkonsollen lokalt.</p>}
          <p>Hvis Bridge allerede kjører, gå til sertifikatkontrollen. Ellers kopierer du kommandoen til terminalen.</p>
          <Kode verdi="docker exec -it skjold-protonmail bash /protonmail/entrypoint.sh init" />
        </> : <Kode verdi="docker compose --profile mail run --rm protonmail-bridge init" />}
        <h4>Hva ser du i terminalen?</h4>
        <p>Start på linjen som passer, og trykk Enter etter hvert svar. Ser du <code>root@…</code>, må du først starte Bridge med kommandoen over.</p>
        <ol>
          <li><b>&gt;&gt;&gt;</b> før innlogging – skriv <code>login</code>.</li>
          <li><b>Username</b> – skriv e-postadressen du bruker på mail.proton.me. Du finner den i profilmenyen i Proton Mail.</li>
          <li><b>Password</b> – skriv det vanlige Proton-passordet. Det er normalt at ingenting vises mens du skriver.</li>
          <li><b>2FA</b> – hvis du blir spurt, skriv engangskoden fra kodeappen din.</li>
          <li><b>&gt;&gt;&gt;</b> etter innlogging – skriv <code>info</code>. Ta vare på <b>Username</b> og <b>Password</b> under IMAP i passordbehandleren din.</li>
        </ol>
        <p>Bridge lager dette siste passordet for e-postleseren. Oppgi det bare i leserens lokale oppsett. Hold passord, engangskoder og bilder av terminalen utenfor chat og Cloud.</p>
        <p>Etter vellykket innlogging skriver du <b>exit</b>. Start deretter Bridge i bakgrunnen med denne kommandoen.</p>
        <Kode verdi={unraid ? 'docker exec skjold-protonmail touch /root/.skjold-klar' : 'docker compose --profile mail up -d protonmail-bridge'} />
        <details><summary>Kontroller sertifikatet i Bridge</summary><p>Kjør denne kommandoen i en betrodd terminal på serveren. Sammenlign hele SHA-256-fingeravtrykket med det leseren viser. Ved avvik må du stoppe og undersøke årsaken.</p>
          <Kode verdi={(unraid ? "docker exec skjold-protonmail" : "docker compose exec protonmail-bridge") + " sh -c 'openssl s_client -starttls imap -connect 127.0.0.1:143 </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256'"} /></details>
      </> : <>
        <p>Åpne <a href="https://myaccount.google.com/security" target="_blank" rel="noreferrer">Sikkerhet hos Google</a> og slå på totrinnsbekreftelse. Åpne deretter <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">App-passord</a>. Kall det «Skjold Finans» og velg Opprett.</p>
        <p>Ta vare på de 16 tegnene til neste steg. Bruk Gmail-adressen som brukernavn. Leseren kobler til imap.gmail.com på port 993 med TLS. Mangler valget, kan kontoen ha begrensninger. Behold sikkerhetsinnstillingene.</p>
      </>)}
      {post && steg === 3 && <>
        <p><b>{valgt?.navn}</b> får hente bilag fra {proton ? 'Proton Mail' : 'Gmail'} til din private kø i Finans. E-postpassordet blir på serveren din. {unraid ? 'Bilag lagres lokalt hos hovedbrukeren i Finans. Cloud kontrollerer tilgangen og mottar ingen bilag.' : 'Cloud beholder ett kryptert bilag om gangen til mottak er bekreftet eller i maksimalt 24 timer per forsøk.'}</p>
        <p>{kinds.map(k => 'Skjold-' + typer[k]).join(' · ')}</p>
        <label class="ko-rad"><input type="checkbox" checked={samtykke} onChange={e => tillat(e.currentTarget.checked)} />Jeg gir Finans tilgang til alt innhold i de valgte mappene, også eksisterende e-post og vedlegg.</label>
      </>}
      {post && siste && <>
        {kode && <><p><b>Privat lesernøkkel</b> · Kopier den nå. Den vises kun her. Den gjelder bare den valgte postkassen og må aldri sendes på e-post eller i chat.</p><Kode verdi={kode} privat /></>}
        {aktiv && <p role="status">{aktiv.venter ? 'Ett bilag venter på Finans.' : aktiv.sist ? 'Siste kontakt med leseren ' + new Date(aktiv.sist).toLocaleString('nb-NO') : 'Venter på første kontakt med leseren.'}</p>}
        <p>{unraid ? 'Kjør dette i den sikre Unraid-terminalen. Oppgi e-postadressen til Skjold-kontoen når du blir spurt.' : 'Kjør dette i Lab-mappen.'} Stopp en eventuell eldre finanspost-leser før ny tilkobling. Du kan bare bruke én postkasse per leservolum.</p>
        <Kode verdi={unraid ? 'docker exec -it skjold-finans node server/cloud/finanspost.js oppsett' : 'docker compose build finanspost\ndocker compose run --rm finanspost node server/cloud/finanspost.js oppsett'} />
        <p>Skriv inn Cloud-adressen <b>{location.origin}</b>, deretter <b>{aktiv?.provider || leverandor}</b> og lesernøkkelen. { (aktiv?.provider || leverandor) === 'proton' ? 'Kontroller fingeravtrykket før du godtar sertifikatet og oppgir Bridge-brukernavn og IMAP-passord.' : 'Oppgi Gmail-adressen og app-passordet.'} Kontroller mappene før du svarer ja.</p>
        {unraid ? <p>Finans sjekker oppsettet automatisk innen to minutter.</p> : <Kode verdi="docker compose up -d finanspost" />}
        <p>Åpne Finans med samme Skjold-konto. Sjekk at testbilaget kommer inn én gang, og slå av eventuell tidligere import. Ingen meldinger flyttes eller merkes som lest av den nye leseren.</p>
        <details><summary>Bytt nøkkel eller stans import</summary><p>{!unraid && <>Kjør <code>docker compose stop finanspost</code>. </>} Trekk tilbake tilgangen nedenfor. Start fra første steg for å få ny nøkkel. Allerede importerte bilag og passordet i det lokale Docker-volumet beholdes. Fjern også app-passordet hos Google hvis det ikke lenger trengs.</p></details>
      </>}
      {!post && steg === 1 && (drive ? <>
        <p>Lag en privat mappe på Drive-serveren utenfor brukerfilene. Gi bare Drive-brukeren lese- og skrivetilgang (modus 700). Legg disse verdiene til i eksisterende Compose-oppsett. Behold øvrige mål og volumer.</p>
        <Kode verdi={'environment:\n  SKYBACKUP_DIR: /skybackup\n  SKYBACKUP_MAAL: ' + navn + '\nvolumes:\n  - /srv/skjold-skybackup:/skybackup'} />
        <p>Start Drive på nytt med konfigurasjonen. Åpne et skall i containeren med Drive-brukerens ID. Eksempel for standardbrukeren:</p><Kode verdi="docker compose exec --user 1000:1000 drive sh" />
      </> : <>
        <p>Åpne et skall på Bilder-serveren som brukeren som kjører Bilder. Kontroller at /data er på et varig volum. Opprett en privat mappe til rclone og begrens filtilgangen.</p>
        <Kode verdi={'umask 077\nmkdir -p /data/skykopi\nchmod 700 /data/skykopi'} />
        <p>Har du en eksisterende rclone.conf, behold filen. Den kan inneholde innloggingsnøkler for andre tjenester.</p>
      </>)}
      {!post && steg === 2 && <>
        <p>Velg ny tilkobling i rclone. Bruk navnet <b>{navn}</b> og typen <b>{type}</b>. Logg inn hos {maal[dest]}. Velg en eksisterende tilkobling hvis den allerede er satt opp.</p>
        <Kode verdi={'umask 077\nexport RCLONE_CONFIG=' + (drive ? '/skybackup' : '/data/skykopi') + '/rclone.conf\nrclone config\nrclone lsd ' + navn + ':'} />
        {drive && <><p>Bruk det opprinnelige Restic-passordet for et eksisterende arkiv. Bare for et nytt arkiv lager du en privat passordfil med et unikt passord fra passordbehandleren. Behold en sikker kopi. Uten passordet kan du miste tilgangen.</p>
          <Kode verdi={'export RESTIC_PASSWORD_FILE=/skybackup/' + navn + '.pass\nexport RESTIC_REPOSITORY=rclone:' + navn + ':SkjoldDrive'} />
          <p>Kjør <code>restic init</code> bare for et nytt, tomt arkiv. Kontroller med <code>restic snapshots</code>.</p></>}
      </>}
      {!post && steg === 3 && <>
        <p>Logg inn som administrator på {valgt?.navn}. For din sikkerhet bekrefter du tilgang til filer i selve tjenesten.</p>
        <p>{drive ? 'Velg Profil → Skybackup. Velg lagringsmål, bruker og en liten testmappe. Lagre planen med automatikk av, og trykk «Kopier nå».' : 'Velg Administrasjon → Skybackup → Sett opp skybackup. Velg mål, test tilkoblingen og velg én bruker og ett lite album. «Lagre og start skybackup» starter også automatisk kopiering hvert 30. minutt.'}</p>
        {valgt?.adresse ? <a class="k-knapp" href={valgt.adresse.replace(/\/$/,'') + (drive ? '/skybackup' : '/admin')} target="_blank" rel="noreferrer">Åpne {tekst[valg]} ↗</a> : <p>Åpne appen lokalt. Serveren har ingen registrert HTTPS-adresse.</p>}
      </>}
      {!post && siste && <>
        <p>{valgt?.backup ? 'Siste backup rapportert av serveren ' + new Date(valgt.backup*1000).toLocaleString('nb-NO') : 'Ingen backuptid er rapportert til Cloud.'} Kontroller resultatet for akkurat dette målet i {tekst[valg]}.</p>
        <p>{drive ? 'Gjenopprett en testfil til en annen mappe, åpne filen og sammenlign. Slå så på automatikk og velg intervall i Drive.' : 'Last ned ett originalbilde fra skylageret og kontroller størrelse og kvalitet. Utvid deretter utvalget. Bruk «Slå av» i Bilder for å stoppe kopieringen.'}</p>
        <a href="/konto/?side=status">Vis serverstatus</a>
      </>}
      {feil && <p role="alert">{feil}</p>}
      <div class="ko-fot">
        {steg > 0 && <button disabled={venter} onClick={() => post && siste ? nullstill('post') : gaa(steg-1)}>{post && siste ? 'Til oversikten' : '← Forrige'}</button>}
        {(siste || !valgt) && <button disabled={venter} onClick={() => utfor(les)}>Oppdater status</button>}
        {!siste && <button class="ko-neste" disabled={venter || !valgt || (post && ((steg===1 && !kinds.length) || (steg===3 && !samtykke)))}
          onClick={() => { if (!valgt) return; server(valgt.id); if (post && steg===3) void lag(); else gaa(aktiv && post ? 4 : steg+1); }}>{post && steg===3 ? 'Gi tilgang og lag nøkkel' : aktiv && post ? 'Vis tilkobling' : 'Neste →'}</button>}
        {siste && <button class="ko-neste" disabled={venter} onClick={() => nullstill(valg)}>Ferdig</button>}
      </div>
    </section>}
    {post && d.post.map(p => <div class="ko-kort">
      <b>{p.provider === 'proton' ? 'Proton Mail' : 'Gmail'} · {aktuelle.find(x => x.id === p.id)?.navn || 'Frakoblet server'}</b>
      <p>{p.kinds.map(k => typer[k]).join(' · ')}</p>
      <button disabled={venter} onClick={() => fjern(p)}>Trekk tilbake tilgang</button>
    </div>)}
  </div>;
}

type Kobling = {
  server: string; provider: string; folder: string | null; folders: string[];
  revision: string | null; pending: number; last: number | null;
};
type Pakkedata = { servers: {id: string; name: string}[]; connections: Kobling[] };

function PakkeOppsett() {
  const api = sti + '?del=pakker';
  const [data, settData] = useState<Pakkedata>({servers: [], connections: []});
  const [server, velgServer] = useState('');
  const [provider, velgPost] = useState('proton');
  const [kode, settKode] = useState('');
  const [mappe, velgMappe] = useState('');
  const [samtykke, tillat] = useState(false);
  const [venter, jobb] = useState(true);
  const [feil, meld] = useState('');
  const kobling = data.connections.find(x => x.server === server);
  const navn = data.servers.find(x => x.id === server)?.name;
  const steg = !kobling ? 0 : kobling.folder ? 3 : kobling.folders.length ? 2 : 1;
  const stegNavn = ['Velg e-post og Lab', 'Koble til leseren', 'Velg én mappe', 'Sporing er aktivert'];
  function bytt(id: string, d: Pakkedata) {
    velgServer(id); tillat(false); settKode(''); meld('');
    const mapper = d.connections.find(x => x.server === id)?.folders || [];
    velgMappe(mapper.find(x => x === 'Skjold-Pakker' || x === 'Folders/Skjold-Pakker') || '');
  }
  async function oppdater(handling?: 'pair'|'select'|'delete') {
    jobb(true); meld('');
    try {
      let ny = '';
      if (handling === 'pair') {
        ny = (await kall<{kode:string}>('POST', api, {action:handling, server, provider, listConsent:samtykke})).kode;
        settKode(ny);
      } else if (handling === 'select') {
        await kall('POST', api, {action:handling, server, revision:kobling?.revision, folder:mappe, samtykke});
      } else if (handling === 'delete') {
        await kall('DELETE', api + '&server=' + encodeURIComponent(server));
        settKode('');
      }
      const d = await kall<Pakkedata>('GET', api);
      const id = server || d.servers[0]?.id || d.connections[0]?.server || '';
      settData(d); bytt(id, d);
      if (d.connections.some(x => x.server === id && !x.folders.length && !x.folder)) settKode(ny || kode);
    } catch (e) { meld((e as Error).message); }
    finally { jobb(false); }
  }
  useEffect(() => { void oppdater(); }, []);
  return <section class="ko-kort" aria-labelledby="pakke-tittel">
    <div class="ko-linje" role="progressbar" aria-label="Pakker" aria-valuemin={1} aria-valuemax={4} aria-valuenow={steg+1}>
      {stegNavn.map((n,i) => <span key={n} class={i <= steg ? 'ko-fylt' : ''} />)}
    </div>
    <small>STEG {steg+1} AV 4 · PAKKER</small>
    <h2 id="pakke-tittel" aria-live="polite">{stegNavn[steg]}</h2>
    <label>Lab-server
      <select disabled={venter || !server} value={server} onChange={e => bytt(e.currentTarget.value, data)}>
        {!server && <option>Ingen tilkoblet Lab-server</option>}
        {data.servers.map(x => <option key={x.id} value={x.id}>{x.name} · {x.id}</option>)}
        {data.connections.filter(x => !data.servers.some(s => s.id === x.server)).map(x =>
          <option value={x.server}>Frakoblet · {x.server}</option>)}
      </select>
    </label>
    {!server && !venter && <p>Koble Lab til Skjold Cloud først. <a href="/konto/?side=cloud">Se tjenestene dine</a></p>}
    {navn && !kobling && <>
      <label>E-posttjeneste
        <select disabled={venter} value={provider} onChange={e => { velgPost(e.currentTarget.value); tillat(false); }}>
          <option value="proton">Proton Mail Bridge</option><option value="gmail">Gmail</option>
        </select>
      </label>
      <p>Lag gjerne mappen «Skjold-Pakker» i e-posten og flytt sporingsmeldinger dit. Du kan også velge en annen egen mappe.</p>
      <label class="ko-rad"><input disabled={venter} type="checkbox" checked={samtykke} onChange={e => tillat(e.currentTarget.checked)} />
        Jeg tillater at den lokale leseren deler mappenavn med Cloud i opptil 30 minutter. Leseren venter med å lese meldinger til jeg har valgt en mappe.</label>
    </>}
    {kobling && <p>{kobling.provider === 'proton' ? 'Proton Mail Bridge' : 'Gmail'} · {navn || 'Frakoblet'}</p>}
    {kode && <><p>Lim inn denne private nøkkelen i den lokale Pakker-leseren. Passordet til e-postkontoen skal bare brukes lokalt.</p>
      <Kode verdi={kode} privat /></>}
    {steg === 1 && <p>Start Pakker-leseren og trykk «Hent mapper». Hvis du har mistet nøkkelen, kan du fjerne koblingen og starte på nytt.</p>}
    {steg === 2 && kobling && <>
      <label>Mappe med sporingsmeldinger
        <select disabled={venter} value={mappe} onChange={e => { velgMappe(e.currentTarget.value); tillat(false); }}>
          <option value="">Velg en mappe</option>
          {kobling.folders.map(x => <option key={x} value={x}>{x}</option>)}
        </select>
      </label>
      <p>Leseren åpner bare denne mappen og endrer ingen meldinger. Cloud sletter de andre mappenavnene ved bekreftelse.</p>
      <label class="ko-rad"><input disabled={venter || !mappe} type="checkbox" checked={samtykke} onChange={e => tillat(e.currentTarget.checked)} />
        Jeg gir {navn} tilgang til sporingsnummer, transportør, status og tidspunkt fra «{mappe || 'valgt mappe'}». Cloud oppbevarer ventende hendelser i opptil 24 timer.</label>
    </>}
    {kobling?.folder && <><p>Valgt mappe <strong>{kobling.folder}</strong></p>
      <p>{kobling.last ? 'Siste hendelse mottatt ' + new Date(kobling.last).toLocaleString('nb-NO') : 'Ingen hendelser mottatt ennå.'} · {kobling.pending} venter på Lab.</p>
      <p>Vil du bytte mappe, må du først trekke tilbake tilgangen.</p></>}
    {feil && <p role="alert">{feil}</p>}
    <div class="ko-fot">
      {kobling && <button disabled={venter} onClick={() => {
        if (confirm('Fjerne nøkkelen og ventende sporingsdata? Det som er importert i Lab, blir liggende.')) void oppdater('delete');
      }}>{kobling.folder ? 'Trekk tilbake tilgang' : '← Fjern koblingen'}</button>}
      <button disabled={venter} onClick={() => oppdater()}>{steg === 1 || steg === 2 ? 'Hent mapper' : 'Oppdater status'}</button>
      {(steg === 0 || steg === 2) && <button class="ko-neste" disabled={venter || !navn || !samtykke || (steg === 2 && !mappe)}
        onClick={() => oppdater(steg === 0 ? 'pair' : 'select')}>{steg === 0 ? 'Lag nøkkel →' : 'Aktiver sporing'}</button>}
    </div>
  </section>;
}
