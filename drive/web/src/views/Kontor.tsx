import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, type Info, type Me } from '../api';
import { Icon } from '../components/icons';
import { ContextMenu, toast, type MenuItem } from '../components/ui';
import { SLAG, slagFor, tema, type KontorÅpning, type Modus } from '../kontor';
import { VersionsDialog } from './VersionsDialog';
import { folderUrl, navigate } from '../router';
import { ShareDialog } from './ShareDialog';
import '../kontor.css';

const MODUS: Record<Modus, string> = { rediger: 'Redigerer', kommentar: 'Kan kommentere', se: 'Bare lesing' };

type Kilde =
  | { slag: 'bruker'; id: string; me: Me }
  | { slag: 'start'; id: string; start: string }
  | { slag: 'lenke'; token: string; path: string };

/**
 * Skjold Kontor: Dokument, Regneark og Presentasjon i hele vinduet. Drive har ingen egen linje over motoren: ‹
 * (tilbake), navnet, lagringsstatusen, last ned, Del og ⋯ står i motorens fanelinje (kontor/tema/branding.js).
 * Motoren og Drive snakker sammen med postMessage: motorens API for verter, pluss Skjold_Tilstand (hit → motoren)
 * og Skjold_Fanerad og Skjold_Knapp (motoren → hit). Har motoren ikke den tittellinja (et eldre Kontor-image),
 * viser Drive en enkel reservelinje over motoren.
 * Motoren får skjemaet (tilgangsnøkkel og utseende) med POST, så nøkkelen aldri havner i adressen eller historikken.
 */
export function KontorView(props: { kilde: Kilde }) {
  const { kilde } = props;
  const [data, setData] = useState<KontorÅpning | null>(null);
  const [feil, setFeil] = useState('');
  const [navn, setNavn] = useState('');
  const [status, setStatus] = useState<'laster' | 'klar' | 'endret' | 'lagrer' | 'lagret'>('laster');
  // Når filen sist ble lagret i Drive (vises som «✓ Lagret 14:32» i tittellinja).
  const [lagretTid, setLagretTid] = useState(0);
  const [info, setInfo] = useState<Info | null>(null);
  const [deler, setDeler] = useState(false);
  const [meny, setMeny] = useState<{ x: number; y: number; items: (MenuItem | 'skille')[] } | null>(null);
  const [versjoner, setVersjoner] = useState(false);
  const [sporer, setSporer] = useState(false);
  const [lesemodus, setLesemodus] = useState(false);
  // Motoren har Skjolds tittellinje (Skjold_Fanerad). Kommer den ikke, viser Drive reservelinja.
  const [fanerad, setFanerad] = useState(false);
  const [reserve, setReserve] = useState(false);
  const [gjest, setGjest] = useState(() => {
    try {
      return localStorage.getItem('kontor-gjest') ?? '';
    } catch {
      return '';
    }
  });
  const [gjestKlar, setGjestKlar] = useState(kilde.slag !== 'lenke');
  // Invitasjon på e-post: gjesten har alt skrevet navnet (gjesteøkten). Da spør vi ikke igjen.
  useEffect(() => {
    if (kilde.slag !== 'lenke') return;
    void fetch(`/api/public/${encodeURIComponent(kilde.token)}`)
      .then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => ({})) }))
      .then(({ ok, j }) => {
        if (ok && j.share?.gjest?.navn) {
          setGjest(j.share.gjest.navn);
          setGjestKlar(true);
        } else if (!ok && j.needs_guest) setFeil(j.error ?? 'Åpne lenken i invitasjonen og skriv inn navnet ditt');
      })
      .catch(() => undefined);
  }, []);
  const ramme = useRef<HTMLIFrameElement>(null);
  const skjema = useRef<HTMLFormElement>(null);
  // Venter på at motoren bekrefter lagringen før vi går tilbake (Action_Save_Resp).
  const lagret = useRef<(() => void) | null>(null);
  const lukker = useRef(false);
  const reservetid = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(reservetid.current), []);

  // Åpne: be Drive om adressen og tilgangsnøkkelen.
  useEffect(() => {
    if (!gjestKlar) return;
    let stopp = false;
    setFanerad(false);
    setReserve(false);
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
      } catch (e) {
        if (!stopp) setFeil(e instanceof ApiError ? e.message : 'Fikk ikke kontakt med serveren');
      }
    })();
    return () => {
      stopp = true;
    };
  }, [gjestKlar, lesemodus]);

  // Navnet står alltid i vindustittelen (fanen i nettleseren, vinduet i Mac- og Windows-programmet).
  useEffect(() => {
    if (navn) document.title = `${navn} · Skjold Kontor`;
  }, [navn]);

  // Eieren kan dele (Del i fanelinja og «Del» i motorens Fil-meny).
  useEffect(() => {
    if (kilde.slag === 'bruker') void api.fileInfo(kilde.id).then(setInfo).catch(() => undefined);
  }, [data?.id]);

  // Post skjemaet inn i rammen når adressen er klar.
  useEffect(() => {
    if (data) skjema.current?.submit();
  }, [data]);

  const sl = slagFor(navn || data?.navn || '');
  const s = SLAG[sl];
  const eier = kilde.slag === 'bruker' && !!info && !info.owner;
  const redigerer = data?.modus === 'rediger';
  const statusTekst = !data ? 'Åpner …' : data.modus !== 'rediger' ? MODUS[data.modus]
    : status === 'laster' ? 'Åpner …' : status === 'endret' ? 'Endret' : status === 'lagrer' ? 'Lagrer …' : 'Lagret i Drive';
  // Motorens API for verter (postMessage), bare til motorens egen opprinnelse.
  const til = (MessageId: string, Values: Record<string, unknown> = {}) => {
    if (data) ramme.current?.contentWindow?.postMessage(JSON.stringify({ MessageId, SendTime: Date.now(), Values }), data.motor);
  };
  const uno = (Command: string) => til('Send_UNO_Command', { Command });
  const lastNed = () => location.assign(api.download((kilde as { id: string }).id));

  const tilbake = () => {
    // Inne i Kontor-appene (WebView, kontor/app/app/rediger.tsx): appen lukker skjermen selv.
    const app = (window as { ReactNativeWebView?: { postMessage: (m: string) => void } }).ReactNativeWebView;
    if (app) { app.postMessage(JSON.stringify({ skjold: 'lukk' })); return; }
    if (kilde.slag === 'bruker') {
      const mappe = info?.owner ? '/delt-med-meg' : folderUrl(info?.parent_id ?? 'root');
      navigate(mappe);
    } else if (kilde.slag === 'lenke') {
      location.assign(`/s/${encodeURIComponent(kilde.token)}`);
    } else if (history.length > 1) history.back();
    else window.close();
  };
  // ‹ i fanelinja (motoren sender UI_Close) eller i reservelinja: lagre det som ikke er lagret, vent på svaret fra
  // motoren og gå tilbake. Motoren lagrer også når den siste visningen lukkes, men slik er filen i Drive oppdatert
  // før mappa vises.
  const lukk = async () => {
    if (lukker.current) return;
    lukker.current = true;
    if (data && data.modus !== 'se' && !feil) {
      setStatus('lagrer');
      await new Promise<void>((ferdig) => {
        const t = setTimeout(ferdig, 8000);
        lagret.current = () => {
          clearTimeout(t);
          ferdig();
        };
        til('Action_Save', { DontTerminateEdit: true, DontSaveIfUnmodified: true, Notify: true });
      });
      lagret.current = null;
    }
    lukker.current = false;
    tilbake();
  };

  // Appene (tilbakeknappen på Android) ber om å lagre og lukke via window.skjoldLukk.
  useEffect(() => {
    const w = window as { skjoldLukk?: () => void };
    w.skjoldLukk = () => void lukk();
    return () => { delete w.skjoldLukk; };
  });

  // ⋯ (og Del for dem som ikke eier filen): det som før lå i Drive sin linje.
  const merMeny = (): (MenuItem | 'skille')[] => [
    { label: 'Del med andre …', icon: 'share', hidden: !eier, onClick: () => setDeler(true) },
    { label: 'Kopier lenken', icon: 'link', hidden: kilde.slag !== 'bruker', onClick: () => void navigator.clipboard?.writeText(`${location.origin}/kontor/${encodeURIComponent((kilde as { id: string }).id)}`).then(() => toast('Lenken er kopiert. Den virker for dem som har tilgang til filen.')) },
    { label: 'Last ned en kopi', icon: 'download', hidden: kilde.slag !== 'bruker', onClick: lastNed },
    { label: 'Versjoner', icon: 'history', hidden: !info, onClick: () => setVersjoner(true) },
    'skille',
    { label: 'Finn og erstatt', icon: 'search', hidden: !redigerer, onClick: () => uno('.uno:SearchDialog') },
    { label: sporer ? 'Slå av sporing av endringer' : 'Spor endringer', icon: 'history', hidden: !redigerer || sl !== 'dokument', onClick: () => { uno('.uno:TrackChanges'); setSporer(!sporer); } },
    { label: 'Visning (bare lese)', icon: 'info', hidden: !redigerer || kilde.slag === 'start', onClick: () => { setData(null); setLesemodus(true); } },
    { label: 'Redigering', icon: 'edit', hidden: !lesemodus, onClick: () => { setData(null); setLesemodus(false); } },
    'skille',
    { label: 'Åpne mappa i Drive', icon: 'folder', hidden: kilde.slag !== 'bruker', onClick: () => void lukk() },
  ];
  // «Redigerer ⌄» i tittellinja: bytt mellom redigering og lesing (samme som i ⋯).
  const modusMeny = (): (MenuItem | 'skille')[] => [
    { label: 'Redigering', icon: 'edit', hidden: lesemodus || data?.modus !== 'rediger', onClick: () => undefined },
    { label: 'Redigering', icon: 'edit', hidden: !lesemodus, onClick: () => { setData(null); setLesemodus(false); } },
    { label: 'Bare lesing', icon: 'info', hidden: lesemodus || data?.modus !== 'rediger' || kilde.slag === 'start', onClick: () => { setData(null); setLesemodus(true); } },
  ];
  // Menyen åpnes under knappen, høyrejustert. Fokus flyttes til menyen, så et klikk tilbake i dokumentet lukker den.
  const visMeny = (x: number, y: number, items: (MenuItem | 'skille')[]) => {
    setMeny({ x: Math.max(8, x - 240), y: y + 6, items });
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.meny button')?.focus({ focusVisible: false } as FocusOptions));
  };

  // Meldinger fra motoren (postMessage). Bare fra motorens egen opprinnelse og vår egen ramme.
  useEffect(() => {
    if (!data) return;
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
          if (v.Status === 'Frame_Ready') {
            til('Host_PostmessageReady');
            // Drive lukker selv, etter lagringen (lukk), ikke motoren.
            til('Disable_Default_UIAction', { action: 'UI_Close', disable: true });
          }
          if (v.Status === 'Document_Loaded') {
            setStatus('klar');
            clearTimeout(reservetid.current);
            reservetid.current = setTimeout(() => setReserve(true), 4000);
          }
          break;
        case 'Skjold_Fanerad':
          clearTimeout(reservetid.current);
          setFanerad(true);
          setReserve(false);
          if (typeof v.navn === 'string' && v.navn) setNavn(v.navn);
          break;
        case 'Skjold_Knapp': {
          const x = Number(v.x) || 0;
          const y = Number(v.y) || 0;
          if (v.knapp === 'del') {
            if (eier) setDeler(true);
            else visMeny(x, y, merMeny());
          } else if (v.knapp === 'last-ned') lastNed();
          else if (v.knapp === 'mer') visMeny(x, y, merMeny());
          else if (v.knapp === 'modus') {
            const valg = modusMeny();
            if (valg.some((i) => i !== 'skille' && !i.hidden)) visMeny(x, y, valg);
          }
          break;
        }
        case 'Doc_ModifiedStatus':
          setStatus(v.Modified ? 'endret' : 'lagret');
          if (!v.Modified) setLagretTid(Date.now());
          break;
        case 'Action_Save_Resp': {
          lagret.current?.();
          // «unmodified»: ingenting å lagre (DontSaveIfUnmodified), altså lagret.
          const ok = v.success !== false || v.result === 'unmodified';
          setStatus(ok ? 'lagret' : 'endret');
          if (ok) setLagretTid(Date.now());
          if (!ok) toast('Kunne ikke lagre. Prøver igjen.', { error: true });
          break;
        }
        case 'File_Rename':
          if (typeof v.NewName === 'string') setNavn(v.NewName);
          break;
        case 'UI_Share':
          if (eier) setDeler(true);
          break;
        case 'UI_Close':
          void lukk();
          break;
        case 'Session_Closed':
          setFeil('Økten i Skjold Kontor er avsluttet. Last inn siden på nytt for å fortsette.');
          break;
      }
    };
    addEventListener('message', på);
    return () => removeEventListener('message', på);
  }, [data, info, sporer, lesemodus, feil]);

  // Fortell motoren hva fanelinja skal vise.
  useEffect(() => {
    if (!fanerad) return;
    til('Skjold_Tilstand', {
      status: statusTekst,
      endret: status === 'endret' || status === 'lagrer',
      // Tidspunktet for siste lagring (0: ikke lagret i denne økten ennå, da vises bare «Lagret»-teksten).
      lagret: status === 'lagret' || status === 'klar' ? lagretTid || info?.mtime || 0 : 0,
      modus: lesemodus ? 'se' : data?.modus,
      lastNed: kilde.slag === 'bruker',
      del: eier,
      mer: merMeny().some((i) => i !== 'skille' && !i.hidden),
    });
  }, [fanerad, statusTekst, status, eier, info, sporer, lagretTid, lesemodus, data?.modus]);

  if (!gjestKlar && !feil) {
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

  return (
    <div class="kontor">
      {reserve && !fanerad && (
        <header class="kontor-topp">
          <button class="kontor-ikon" onClick={() => void lukk()} aria-label="Tilbake til Drive" title="Tilbake til Drive"><Icon name="back" size={18} /></button>
          <span class="kontor-slag" style={{ '--slag': s.farge } as any} title={s.navn}><Icon name={s.ikon} size={16} /></span>
          <div class="kontor-navn">
            <b title={navn}>{navn || ' '}</b>
            <small class={`kontor-status ${status}`}><span class="kontor-merke">SKJOLD</span> {statusTekst}</small>
          </div>
          {eier && <button class="kontor-del" onClick={() => setDeler(true)}><Icon name="share" size={16} /> Del</button>}
          <button class="kontor-ikon" aria-label="Mer" title="Mer" onClick={(ev) => {
            const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
            visMeny(r.right, r.bottom, merMeny());
          }}><Icon name="more" size={18} /></button>
        </header>
      )}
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
