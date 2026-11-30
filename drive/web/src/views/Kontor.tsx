import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, type Info, type Me } from '../api';
import { Icon } from '../components/icons';
import { Avatar, ContextMenu, toast, type MenuItem } from '../components/ui';
import { SLAG, slagFor, tema, type KontorÅpning, type Modus } from '../kontor';
import { VersionsDialog } from './VersionsDialog';
import { folderUrl, navigate } from '../router';
import { ShareDialog } from './ShareDialog';
import '../kontor.css';

const MODUS: Record<Modus, string> = { rediger: 'Redigerer', kommentar: 'Kan kommentere', se: 'Bare lesing' };

// Ikonene i tittellinja: egne, enkle strektegninger (ingen ikoner fra andre kontorpakker).
const T = (d: string) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />
);
const IK = {
  hjem: T('<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/>'),
  lagre: T('<path d="M5 4.5h11l3 3V19a.5.5 0 0 1-.5.5h-13A.5.5 0 0 1 5 19z"/><path d="M8 4.5V9h7V4.5M8 19.5v-5h8v5"/>'),
  angre: T('<path d="M9 14 4.5 9.5 9 5"/><path d="M4.5 9.5H14a5 5 0 0 1 0 10h-3"/>'),
  gjenta: T('<path d="m15 14 4.5-4.5L15 5"/><path d="M19.5 9.5H10a5 5 0 0 0 0 10h3"/>'),
  skrivUt: T('<path d="M7 9V4.5h10V9"/><rect x="4" y="9" width="16" height="7.5" rx="1.5"/><path d="M7 14h10v5.5H7z"/>'),
  mer: T('<circle cx="6" cy="12" r="1.1"/><circle cx="12" cy="12" r="1.1"/><circle cx="18" cy="12" r="1.1"/>'),
  kommentar: T('<path d="M5 5.5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4.5 3.5v-3.5H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z"/>'),
  søk: T('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>'),
  pil: T('<path d="m7 10 5 5 5-5"/>'),
};

type Kilde =
  | { slag: 'bruker'; id: string; me: Me }
  | { slag: 'start'; id: string; start: string }
  | { slag: 'lenke'; token: string; path: string };

/**
 * Skjold Kontor: Dokument, Regneark og Presentasjon i egen visning. Skjolds egen toppstripe (tilbake til Drive,
 * filnavn, lagringsstatus, del) og redigeringsmotoren i en ramme under. Motoren får skjemaet (tilgangsnøkkel og
 * utseende) med POST, så nøkkelen aldri havner i adressen eller historikken.
 */
export function KontorView(props: { kilde: Kilde }) {
  const { kilde } = props;
  const [data, setData] = useState<KontorÅpning | null>(null);
  const [feil, setFeil] = useState('');
  const [navn, setNavn] = useState('');
  const [status, setStatus] = useState<'laster' | 'klar' | 'endret' | 'lagrer' | 'lagret'>('laster');
  const [info, setInfo] = useState<Info | null>(null);
  const [deler, setDeler] = useState(false);
  const [meny, setMeny] = useState<{ x: number; y: number; items: (MenuItem | 'skille')[] } | null>(null);
  const [versjoner, setVersjoner] = useState(false);
  const [sporer, setSporer] = useState(false);
  const [lesemodus, setLesemodus] = useState(false);
  const [gjest, setGjest] = useState(() => {
    try {
      return localStorage.getItem('kontor-gjest') ?? '';
    } catch {
      return '';
    }
  });
  const [gjestKlar, setGjestKlar] = useState(kilde.slag !== 'lenke');
  const ramme = useRef<HTMLIFrameElement>(null);
  const skjema = useRef<HTMLFormElement>(null);

  // Åpne: be Drive om adressen og tilgangsnøkkelen.
  useEffect(() => {
    if (!gjestKlar) return;
    let stopp = false;
    (async () => {
      try {
        let d: KontorÅpning;
        if (kilde.slag === 'lenke') {
          let access = '';
          try {
            access = sessionStorage.getItem(`drive-tilgang-${kilde.token}`) ?? '';
          } catch {
            /* ingen lagring */
          }
          const r = await fetch(`/api/public/${encodeURIComponent(kilde.token)}/kontor`, {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ path: kilde.path, navn: gjest || undefined, tema: tema(), access: access || undefined }),
          });
          const j = await r.json();
          if (!r.ok) throw new ApiError(r.status, j.error ?? 'Noe gikk galt');
          d = j as KontorÅpning;
        } else {
          d = await api.post<KontorÅpning>('/api/kontor/apne', { id: kilde.id, tema: tema(), ...(lesemodus ? { modus: 'se' } : {}), ...(kilde.slag === 'start' ? { start: kilde.start } : {}) });
          // Engangslenken er brukt: fjern den fra adressen.
          if (kilde.slag === 'start') history.replaceState(null, '', location.pathname);
        }
        if (stopp) return;
        setData(d);
        setNavn(d.navn);
        document.title = `${d.navn} · Skjold Kontor`;
      } catch (e) {
        if (!stopp) setFeil(e instanceof ApiError ? e.message : 'Fikk ikke kontakt med serveren');
      }
    })();
    return () => {
      stopp = true;
    };
  }, [gjestKlar, lesemodus]);

  // Eieren kan dele fra toppstripen (og fra «Del» i motoren).
  useEffect(() => {
    if (kilde.slag === 'bruker') void api.fileInfo(kilde.id).then(setInfo).catch(() => undefined);
  }, [data?.id]);

  // Post skjemaet inn i rammen når adressen er klar.
  useEffect(() => {
    if (data) skjema.current?.submit();
  }, [data]);

  // Meldinger fra motoren (postMessage). Bare fra motorens egen opprinnelse.
  useEffect(() => {
    if (!data) return;
    const send = (MessageId: string, Values: Record<string, unknown> = {}) =>
      ramme.current?.contentWindow?.postMessage(JSON.stringify({ MessageId, SendTime: Date.now(), Values }), data.motor);
    const på = (ev: MessageEvent) => {
      if (ev.origin !== data.motor || ev.source !== ramme.current?.contentWindow) return;
      let m: { MessageId?: string; Values?: Record<string, any> };
      try {
        m = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
      } catch {
        return;
      }
      const v = m.Values ?? {};
      switch (m.MessageId) {
        case 'App_LoadingStatus':
          if (v.Status === 'Frame_Ready') send('Host_PostmessageReady');
          if (v.Status === 'Document_Loaded') setStatus('klar');
          break;
        case 'Doc_ModifiedStatus':
          setStatus(v.Modified ? 'endret' : 'lagret');
          break;
        case 'Action_Save_Resp':
          setStatus(v.success === false ? 'endret' : 'lagret');
          if (v.success === false) toast('Kunne ikke lagre. Prøver igjen.', { error: true });
          break;
        case 'File_Rename':
          if (typeof v.NewName === 'string') setNavn(v.NewName);
          break;
        case 'UI_Share':
          if (info?.role === 'owner' || (!info?.owner && kilde.slag === 'bruker')) setDeler(true);
          break;
        case 'UI_Close':
          tilbake();
          break;
        case 'Session_Closed':
          setFeil('Økten i Skjold Kontor er avsluttet. Last inn siden på nytt for å fortsette.');
          break;
      }
    };
    addEventListener('message', på);
    return () => removeEventListener('message', på);
  }, [data, info]);

  const tilbake = () => {
    if (kilde.slag === 'bruker') {
      const mappe = info?.owner ? '/delt-med-meg' : folderUrl(info?.parent_id ?? 'root');
      navigate(mappe);
    } else if (kilde.slag === 'lenke') {
      location.assign(`/s/${encodeURIComponent(kilde.token)}`);
    } else if (history.length > 1) history.back();
    else window.close();
  };

  if (!gjestKlar) {
    return (
      <div class="kontor-gjest">
        <form class="innlogging-kort" onSubmit={(e) => {
          e.preventDefault();
          try {
            localStorage.setItem('kontor-gjest', gjest.trim());
          } catch {
            /* ingen lagring */
          }
          setGjestKlar(true);
        }}>
          <img src="/kontor.svg" width={48} height={48} alt="" />
          <h1>Hva heter du?</h1>
          <p class="dempet">Navnet vises for de andre som har dokumentet åpent. Du trenger ikke en konto.</p>
          <label class="felt"><span>Navn (valgfritt)</span><input autoFocus maxLength={40} value={gjest} onInput={(e) => setGjest((e.target as HTMLInputElement).value)} /></label>
          <button class="knapp hoved bred">Åpne</button>
        </form>
      </div>
    );
  }

  const s = SLAG[slagFor(navn || data?.navn || '')];
  const sl = slagFor(navn || data?.navn || '');
  const eier = kilde.slag === 'bruker' && info && !info.owner;
  const redigerer = data?.modus === 'rediger';
  const statusTekst = !data ? 'Åpner …' : data.modus !== 'rediger' ? MODUS[data.modus]
    : status === 'laster' ? 'Åpner …' : status === 'endret' ? 'Endringer lagres …' : status === 'lagrer' ? 'Lagrer …' : 'Lagret i Drive';
  // Knappene i tittellinja styrer motoren med postMessage (motorens eget API for verter).
  const til = (MessageId: string, Values: Record<string, unknown> = {}) => {
    if (data) ramme.current?.contentWindow?.postMessage(JSON.stringify({ MessageId, SendTime: Date.now(), Values }), data.motor);
  };
  const uno = (Command: string) => til('Send_UNO_Command', { Command });
  const lagre = () => {
    setStatus('lagrer');
    til('Action_Save', { DontTerminateEdit: true, DontSaveIfUnmodified: false, Notify: true });
  };
  const åpneMeny = (ev: MouseEvent, items: (MenuItem | 'skille')[], høyre = false) => {
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    setMeny({ x: høyre ? r.right - 220 : r.left, y: r.bottom + 6, items });
  };
  const modusTekst = !redigerer ? (lesemodus ? 'Visning' : MODUS[data?.modus ?? 'se']) : sporer ? 'Se gjennom' : 'Redigering';
  return (
    <div class="kontor">
      <header class="kontor-topp">
        <div class="kontor-venstre">
          <span class="kontor-autolagring" title="Skjold Kontor lagrer alltid til Drive mens du skriver. Hver lagring blir en versjon.">
            <span class="kontor-bryter på" role="switch" aria-checked="true" aria-disabled="true" /> <span class="kontor-autotekst">Lagre automatisk</span>
          </span>
          <span class="kontor-skille" />
          <button class="kontor-ikon" onClick={tilbake} aria-label="Hjem: tilbake til Drive" title="Hjem (tilbake til Drive)">{IK.hjem}</button>
          {redigerer && <button class="kontor-ikon" onClick={lagre} aria-label="Lagre" title="Lagre (⌘/Ctrl+S)">{IK.lagre}</button>}
          {redigerer && <button class="kontor-ikon" onClick={() => uno('.uno:Undo')} aria-label="Angre" title="Angre (⌘/Ctrl+Z)">{IK.angre}</button>}
          {redigerer && <button class="kontor-ikon" onClick={() => uno('.uno:Redo')} aria-label="Gjenta" title="Gjenta (⌘/Ctrl+Y)">{IK.gjenta}</button>}
          <button class="kontor-ikon" onClick={() => til('Action_Print')} aria-label="Skriv ut" title="Skriv ut (⌘/Ctrl+P)">{IK.skrivUt}</button>
          <button class="kontor-ikon" aria-label="Mer" title="Mer" onClick={(ev) => åpneMeny(ev, [
            { label: 'Last ned', icon: 'download', hidden: kilde.slag !== 'bruker', onClick: () => location.assign(api.download((kilde as { id: string }).id)) },
            { label: 'Versjoner', icon: 'history', hidden: !info, onClick: () => setVersjoner(true) },
            { label: 'Finn og erstatt', icon: 'search', hidden: !redigerer, onClick: () => uno('.uno:SearchDialog') },
            'skille',
            { label: 'Åpne mappa i Drive', icon: 'folder', hidden: kilde.slag !== 'bruker', onClick: tilbake },
          ])}>{IK.mer}</button>
        </div>
        <div class="kontor-midt">
          <span class="kontor-slag" style={{ '--slag': s.farge } as any} title={s.navn}><Icon name={s.ikon} size={16} /></span>
          <div class="kontor-navn">
            <b title={navn}>{navn || ' '}</b>
            <small class={`kontor-status ${status}`}><span class="kontor-merke">SKJOLD</span> {statusTekst}</small>
          </div>
        </div>
        <div class="kontor-høyre">
          {info?.owner && <Avatar name={info.owner.name} url={info.owner.avatar_url} ring={info.owner.ring} px={26} />}
          {data && data.modus !== 'se' && (
            <button class="kontor-ikon" onClick={() => uno('.uno:InsertAnnotation')} aria-label="Ny kommentar" title="Ny kommentar">{IK.kommentar}</button>
          )}
          <button class="kontor-modusknapp" disabled={!data} onClick={(ev) => åpneMeny(ev, [
            { label: 'Redigering', icon: 'edit', hidden: !redigerer && !lesemodus, onClick: () => { if (lesemodus) { setData(null); setLesemodus(false); } else if (sporer) { uno('.uno:TrackChanges'); setSporer(false); } } },
            { label: sporer ? 'Slå av sporing av endringer' : 'Se gjennom (spor endringer)', icon: 'history', hidden: !redigerer || sl !== 'dokument', onClick: () => { uno('.uno:TrackChanges'); setSporer(!sporer); } },
            { label: 'Visning (bare lese)', icon: 'info', hidden: !redigerer || kilde.slag === 'start', onClick: () => { setData(null); setLesemodus(true); } },
          ], true)}>{modusTekst} {IK.pil}</button>
          <span class="kontor-delgruppe">
            {eier && <button class="kontor-del" onClick={() => setDeler(true)}><Icon name="share" size={16} /> Del</button>}
            {(eier || kilde.slag === 'bruker') && (
              <button class={`kontor-del kontor-delpil${eier ? '' : ' alene'}`} aria-label="Flere valg for deling" onClick={(ev) => åpneMeny(ev, [
                { label: 'Del med andre …', icon: 'share', hidden: !eier, onClick: () => setDeler(true) },
                { label: 'Kopier lenken', icon: 'link', onClick: () => void navigator.clipboard?.writeText(`${location.origin}/kontor/${encodeURIComponent((kilde as { id: string }).id)}`).then(() => toast('Lenken er kopiert. Den virker for dem som har tilgang til filen.')) },
                { label: 'Last ned en kopi', icon: 'download', onClick: () => location.assign(api.download((kilde as { id: string }).id)) },
              ], true)}>{eier ? IK.pil : <><Icon name="share" size={16} /> Del {IK.pil}</>}</button>
            )}
          </span>
          {redigerer && <button class="kontor-ikon" onClick={() => uno('.uno:SearchDialog')} aria-label="Søk" title="Søk i dokumentet">{IK.søk}</button>}
        </div>
      </header>
      <div class="kontor-flate">
        {feil ? (
          <div class="kontor-feil">
            <h2>Kunne ikke åpne filen</h2>
            <p class="dempet">{feil}</p>
            <button class="knapp" onClick={tilbake}>Tilbake</button>
          </div>
        ) : (
          <>
            {!data && <div class="laster-side"><span class="spinner" /></div>}
            {data && (
              <form ref={skjema} action={data.action} method="post" target="kontor-ramme" class="skjult">
                {Object.entries(data.form).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              </form>
            )}
            <iframe ref={ramme} name="kontor-ramme" title={navn || 'Skjold Kontor'} class={data ? '' : 'skjult'}
              allow="clipboard-read *; clipboard-write *; fullscreen *" allowFullScreen />
          </>
        )}
      </div>
      {deler && info && <ShareDialog entry={info} onClose={() => setDeler(false)} />}
      {versjoner && info && <VersionsDialog entry={info} onClose={() => setVersjoner(false)} />}
      {meny && <ContextMenu x={meny.x} y={meny.y} items={meny.items} onClose={() => setMeny(null)} />}
    </div>
  );
}
