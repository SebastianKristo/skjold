import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, type Info, type Me } from '../api';
import { Icon } from '../components/icons';
import { Avatar, toast } from '../components/ui';
import { SLAG, slagFor, tema, type KontorÅpning, type Modus } from '../kontor';
import { folderUrl, navigate } from '../router';
import { ShareDialog } from './ShareDialog';
import '../kontor.css';

const MODUS: Record<Modus, string> = { rediger: 'Redigerer', kommentar: 'Kan kommentere', se: 'Bare lesing' };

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
          d = await api.post<KontorÅpning>('/api/kontor/apne', { id: kilde.id, tema: tema(), ...(kilde.slag === 'start' ? { start: kilde.start } : {}) });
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
  }, [gjestKlar]);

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
  const eier = kilde.slag === 'bruker' && info && !info.owner;
  const statusTekst = !data ? 'Åpner …' : data.modus !== 'rediger' ? MODUS[data.modus]
    : status === 'laster' ? 'Åpner …' : status === 'endret' ? 'Endringer lagres …' : status === 'lagrer' ? 'Lagrer …' : 'Lagret i Drive';
  return (
    <div class="kontor">
      <header class="kontor-topp">
        <button class="ikonknapp" onClick={tilbake} aria-label="Tilbake til Drive" title="Tilbake til Drive"><Icon name="back" size={20} /></button>
        <span class="kontor-slag" style={{ '--slag': s.farge } as any} title={s.navn}><Icon name={s.ikon} size={20} /></span>
        <div class="kontor-navn">
          <b title={navn}>{navn || ' '}</b>
          <small class="dempet">
            <span class="kontor-merke">SKJOLD Kontor</span> · <span class={`kontor-status ${status}`}>{statusTekst}</span>
          </small>
        </div>
        <span class="flex" />
        {data && data.modus !== 'rediger' && <span class="kontor-modus">{MODUS[data.modus]}</span>}
        {info?.owner && <Avatar name={info.owner.name} url={info.owner.avatar_url} ring={info.owner.ring} px={28} />}
        {kilde.slag === 'bruker' && (
          <a class="ikonknapp" href={api.download(kilde.id)} download aria-label="Last ned" title="Last ned"><Icon name="download" size={19} /></a>
        )}
        {eier && <button class="knapp hoved kontor-del" onClick={() => setDeler(true)}><Icon name="share" size={17} /> Del</button>}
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
    </div>
  );
}
