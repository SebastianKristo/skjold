import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError, type Entry, type Info, type Me } from '../api';
import { ContextMenu, toast, type MenuItem } from '../components/ui';
import { kontorUrl, tema } from '../kontor';
import { folderUrl, navigate } from '../router';
import { ShareDialog } from './ShareDialog';
// Startvinduet er felles med skrivebordsprogrammet (kontor/desktop), derfor uten Preact.
import { startvindu, type Slag, type StartFil, type StartKilde, type StartMal } from '../startvindu/startvindu';
import '../startvindu/startvindu.css';

/** Kontor-filene (samme som motoren åpner). */
const TYPER = /\.(docx|xlsx|pptx|odt|ods|odp|doc|xls|ppt|rtf|csv|dotx|xltx|potx|ppsx)$/i;

/** «Min Drive › Jobb» eller «Delt av Kari». */
function sti(e: Entry): string {
  if (e.owner) return `Delt av ${e.owner.name}`;
  const m = e.path.split('/').slice(1, -1);
  return ['Min Drive', ...m].join(' › ');
}

const tilFil = (e: Entry & { apnet_at?: number | null }): StartFil => ({
  id: e.id, navn: e.name, sti: sti(e), tid: e.apnet_at ?? e.shared_at ?? e.mtime, stjerne: e.starred,
  deltAv: e.owner?.name ?? null, deltTid: e.shared_at ?? null,
});

/**
 * /kontor/ny?slag=dokument&mappe=<id>: startvinduet for Dokument, Regneark og Presentasjon. Velg en mal og
 * «Opprett», eller åpne noe du har jobbet med. Filen lages i mappa du kom fra (ellers Min Drive).
 */
export function KontorStart(props: { me: Me; slag: Slag; mappe: string }) {
  const rot = useRef<HTMLDivElement>(null);
  const [deler, setDeler] = useState<Info | null>(null);
  const [meny, setMeny] = useState<{ x: number; y: number; items: (MenuItem | 'skille')[] } | null>(null);
  const fil = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = 'Skjold Kontor';
    const kilde: StartKilde = {
      bruker: { navn: props.me.name || props.me.username, bilde: props.me.avatar_url },
      maler: () => api.get<{ maler: StartMal[] }>('/api/kontor/maler').then((r) => r.maler),
      nylige: () => api.get<{ entries: Entry[] }>('/api/kontor/nylige').then((r) => r.entries.map(tilFil)),
      favoritter: () => api.get<{ entries: Entry[] }>('/api/starred').then((r) => r.entries.filter((e) => e.type === 'file' && TYPER.test(e.name)).map(tilFil)),
      delt: () => api.get<{ entries: Entry[] }>('/api/shared-with-me').then((r) => r.entries.filter((e) => e.type === 'file' && TYPER.test(e.name)).map(tilFil)),
      åpne: (f) => navigate(kontorUrl(f.id)),
      opprett: async (m) => {
        try {
          const e = await api.post<Entry>('/api/kontor/ny', { slag: m.slag, mal: m.id, parent_id: props.mappe });
          navigate(kontorUrl(e.id), true);
        } catch (e) {
          toast(e instanceof ApiError ? e.message : 'Kunne ikke lage filen', { error: true });
        }
      },
      åpneFraMaskin: () => fil.current?.click(),
      avbryt: () => (history.length > 1 ? history.back() : navigate('/')),
      del: (f) => void api.fileInfo(f.id).then((i) => (i.owner ? toast('Bare eieren kan dele filen.') : setDeler(i))).catch(() => undefined),
      stjerne: (f, på) => api.star(f.id, på).then(() => undefined),
      meny: (f, anker) => {
        const r = anker.getBoundingClientRect();
        setMeny({ x: r.right - 220, y: r.bottom + 4, items: [
          { label: 'Åpne', icon: 'edit', onClick: () => navigate(kontorUrl(f.id)) },
          { label: 'Last ned', icon: 'download', onClick: () => location.assign(api.download(f.id)) },
          { label: 'Vis i Drive', icon: 'folder', onClick: () => void api.fileInfo(f.id).then((i) => navigate(i.owner ? '/delt-med-meg' : folderUrl(i.parent_id ?? 'root'))) },
        ] });
      },
    };
    const rydd = startvindu(rot.current!, kilde, { slag: props.slag, tema: tema() });
    return rydd;
  }, [props.slag]);

  const lastOpp = async (f: File) => {
    try {
      const r = await fetch(`/api/kontor/last-opp?navn=${encodeURIComponent(f.name)}`, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream' }, body: f });
      const j = await r.json();
      if (!r.ok) throw new ApiError(r.status, j.error ?? 'Kunne ikke laste opp');
      navigate(kontorUrl((j as Entry).id));
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Kunne ikke laste opp filen', { error: true });
    }
  };

  return (
    <div class="kontor-start">
      <div ref={rot} class="kontor-start-rot" />
      <input ref={fil} type="file" class="skjult" accept=".docx,.xlsx,.pptx,.odt,.ods,.odp,.doc,.xls,.ppt,.rtf,.csv"
        onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void lastOpp(f); (e.target as HTMLInputElement).value = ''; }} />
      {deler && <ShareDialog entry={deler} onClose={() => setDeler(null)} />}
      {meny && <ContextMenu x={meny.x} y={meny.y} items={meny.items} onClose={() => setMeny(null)} />}
    </div>
  );
}
