// «⋮» for et bibliotek: på hver rad i sidepanelet (vises når pekeren eller fokus er på raden) og ved navnet i
// sidehodet. Samme valg begge steder: festing og rekkefølge i sidepanelet for alle, så «Administrer» for
// administratorer (skann, tilgang og en undermeny med rediger, metadata, analyse, papirkurv og sletting).
import { useNavigate } from 'react-router-dom';
import { admin } from '../api/admin';
import { api } from '../api/endpoints';
import type { Library } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { pokeActivity } from '../utils/activity';
import { errorMessage } from '../utils/hooks';
import { SETTINGS_HREF } from '../pages/settings/nav';
import { Icon } from './Icon';
import { Menu, type MenuEntry } from './Menu';
import { useShellData } from './ShellData';
import { useSidebarLibraries } from './sidebarPrefs';
import { useToast } from './Toast';

export function useLibraryMenuEntries(library: Library | null | undefined, opts: { onReorder?: () => void } = {}): MenuEntry[] {
  const { user, system } = useAuth();
  const notify = useToast();
  const navigate = useNavigate();
  const { libraries, reloadLibraries } = useShellData();
  const side = useSidebarLibraries(libraries);
  if (!library || !user) return [];
  const run = (p: Promise<unknown>, ok: string) => p.then(() => notify(ok, 'success'), (e) => notify(errorMessage(e), 'error'));
  const pinned = side.isPinned(library.id);
  const jf = system?.engine?.mode === 'jellyfin';
  return [
    pinned
      ? { label: 'Fjern fra sidepanelet', icon: 'pinOff', onSelect: () => (side.setPinned(library.id, false), notify(`${library.name} ligger nå under «Mer»`, 'info')) }
      : { label: 'Fest til sidepanelet', icon: 'pin', onSelect: () => side.setPinned(library.id, true) },
    { label: 'Endre rekkefølge', icon: 'sort', onSelect: () => opts.onReorder?.(), hidden: !opts.onReorder || !pinned || side.pinned.length < 2 },
    ...(user.isAdmin
      ? ([
          { section: 'Administrer' },
          {
            label: 'Skann bibliotekfiler',
            icon: 'scan',
            // Svar med en gang: melding nå, og ringen oppe til høyre begynner å gå (resultatet kommer når den er ferdig)
            onSelect: () =>
              void api.scanLibrary(library.id).then(
                (r) => (notify(`${r?.label ?? `Skanner ${library.name}`} …`, 'info'), pokeActivity()),
                (e) => notify(errorMessage(e), 'error'),
              ),
          },
          { label: 'Gi tilgang …', icon: 'users', onSelect: () => navigate(`${SETTINGS_HREF.users}?bibliotek=${encodeURIComponent(library.id)}`) },
          {
            label: 'Administrer bibliotek',
            icon: 'library',
            onSelect: () => undefined,
            submenu: [
              { label: 'Rediger …', icon: 'pencil', onSelect: () => navigate(`${SETTINGS_HREF.libraries}?rediger=${encodeURIComponent(library.id)}`) },
              { label: 'Oppdater all metadata', icon: 'refresh', onSelect: () => void run(admin.refreshLibraryMetadata(library.id), `Oppdaterer metadata for ${library.name} …`) },
              { label: 'Analyser', icon: 'waveform', onSelect: () => void run(admin.analyzeLibrary(library.id), `Analyserer ${library.name} …`) },
              // Jellyfin fjerner manglende filer selv – papirkurven finnes bare med den innebygde skanneren
              { label: 'Tøm papirkurven', icon: 'trash', onSelect: () => void run(admin.emptyTrash(library.id), 'Papirkurven er tømt'), hidden: jf },
              'separator',
              {
                label: 'Slett bibliotek …',
                icon: 'trash',
                danger: true,
                onSelect: () => {
                  if (!window.confirm(`Slette biblioteket «${library.name}»? Filene på disken røres ikke.`)) return;
                  void api.deleteLibrary(library.id).then(
                    () => {
                      notify('Biblioteket er slettet', 'success');
                      reloadLibraries();
                      navigate('/');
                    },
                    (e) => notify(errorMessage(e), 'error'),
                  );
                },
              },
            ],
          },
        ] as MenuEntry[])
      : []),
  ];
}

/** ⋮ ved biblioteknavnet i sidehodet. */
export function LibraryMenu({ library }: { library: Library | null | undefined }) {
  const items = useLibraryMenuEntries(library);
  if (!library || !items.length) return null;
  return <Menu label={`Valg for ${library.name}`} align="left" buttonClassName="phead__icon phead__more" trigger={<Icon name="moreVertical" size={20} />} items={items} />;
}
