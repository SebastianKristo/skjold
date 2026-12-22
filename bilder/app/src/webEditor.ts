import { api } from './api';
import { lastOpp } from './backup/webOpplasting';
import { toast } from './store';
import type { Asset } from './types';

type Edit = (
  source: { url: string; name: string; library: boolean },
  tab: number,
  save: (url: string, name: string, data: Blob) => Promise<void>,
  report: (message: string) => void,
) => Promise<void>;

let loader: Promise<Edit> | undefined;
function load() {
  return (loader ??= new Promise<Edit>((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/material/shared/viewer.css';
    const script = document.createElement('script');
    script.src = '/material/shared/editor.js';
    script.onload = () => resolve((window as unknown as Window & { SkjoldPhoto: { edit: Edit } }).SkjoldPhoto.edit);
    css.onload = () => document.head.append(script);
    css.onerror = script.onerror = () => {
      loader = undefined;
      css.remove();
      script.remove();
      reject(new Error('Kunne ikke laste redigeringen.'));
    };
    document.head.append(css);
  }));
}

let opening = false;
export async function editWeb(asset: Asset, tab = 0) {
  if (opening || document.getElementById('editor') || asset.folderId) return;
  opening = true;
  const server = api.serverUrl,
    owner = api.user?.id;
  const check = () => {
    if (server !== api.serverUrl || owner !== api.user?.id) throw new Error('Kontoen er endret.');
  };
  let url: string | undefined;
  try {
    const [edit, response] = await Promise.all([
      load(),
      fetch(api.fileUrl(asset.id, 'original'), {
        headers: api.authHeaders,
        credentials: 'include',
      }),
    ]);
    if (!response.ok) throw new Error('Kunne ikke hente originalbildet.');
    url = URL.createObjectURL(await response.blob());
    check();
    // Mobiloriginaler som HEIC og RAW kan mangle dekoder i nettleseren.
    const probe = new Image();
    probe.src = url;
    try {
      await probe.decode();
    } catch {
      check();
      if (!window.confirm('Nettleseren kan ikke lese originalformatet. Redigere serverens forhåndsvisning med lavere oppløsning?')) return;
      const preview = await fetch(api.fileUrl(asset.id, 'preview'), { headers: api.authHeaders, credentials: 'include' });
      if (!preview.ok) throw new Error('Kunne ikke laste forhåndsvisningen.');
      URL.revokeObjectURL(url);
      url = URL.createObjectURL(await preview.blob());
      check();
    }
    await edit(
      { url, name: asset.fileName || 'Bilde', library: true },
      tab,
      async (copy, name, data) => {
        try {
          check();
          const file = new File([data], name, { type: data.type, lastModified: Date.parse(asset.takenAt) || Date.now() });
          if (!(await lastOpp([file]))) throw new Error('Kunne ikke lagre kopien. Kontroller opplastingen.');
        } finally {
          URL.revokeObjectURL(copy);
        }
      },
      toast,
    );
  } catch (err) {
    toast((err as Error).message);
  } finally {
    opening = false;
    if (url) URL.revokeObjectURL(url);
  }
}
