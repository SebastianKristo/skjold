import { createContext } from 'preact';
import { useContext, useMemo, useState } from 'preact/hooks';
import type { AppTile, Entry, Label, Me, Project } from './api';
import type { GodkjennData } from './views/Godkjenn';
import type { SmbDeling } from './views/SmbImport';
import type { MenuItem } from './components/ui';

export type Menu = (MenuItem | 'skille')[];

/** Det alle visningene trenger fra skallet: handlinger, dialoger, opplasting og detaljpanelet. */
export interface DriveCtx {
  me: Me;
  reloadMe: () => void;
  /** Øker når noe er endret (her eller på en annen enhet). Visningene laster inn på nytt. */
  tick: number;
  refresh: () => void;
  pins: Set<string>;
  labels: Label[];
  apps: AppTile[];
  cloudUrl: string | null;
  open: (e: Entry, list?: Entry[]) => void;
  showMenu: (x: number, y: number, items: Menu) => void;
  entryMenu: (e: Entry, selection: Entry[], opts?: { trash?: boolean; project?: Project; onChange?: () => void }) => Menu;
  newMenu: (target: string | null) => Menu;
  download: (items: Entry[]) => void;
  trash: (items: Entry[]) => Promise<void>;
  restore: (items: Entry[]) => Promise<void>;
  purge: (items?: Entry[]) => Promise<void>;
  share: (e: Entry) => void;
  copyLink: (e: Entry) => Promise<void>;
  move: (items: Entry[], copy: boolean) => void;
  drop: (ev: DragEvent, target: string | null) => void;
  pickFiles: (target: string) => void;
  newProject: (ids?: string[]) => void;
  details: boolean;
  toggleDetails: (on?: boolean) => void;
  /** Det detaljpanelet viser (valgt element, eller mappa man står i). */
  focus: Entry | null;
  setFocus: (e: Entry | null) => void;
  /** «Godkjenn innlogging»: det som venter hos Skjold Cloud (null før første svar). */
  godkjenn: GodkjennData | null;
  oppdaterGodkjenn: () => void;
  /** «Importer fra nettverksdeling (SMB)». Med en lagret deling åpnes den. */
  importerSmb: (deling?: SmbDeling) => void;
  /** Låste mapper: vis opplåsingsarket. `etter` kjøres når mappa er låst opp. */
  laasOpp: (mappe: { id: string; name: string }, etter?: () => void) => void;
}

export const Ctx = createContext<DriveCtx>(null as unknown as DriveCtx);
export const useDrive = () => useContext(Ctx);

/** Valg med klikk, Cmd/Ctrl-klikk (legg til), Shift-klikk (område) og avkrysning. */
export function useSelection(entries: Entry[]) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const select = (e: Entry, ev: MouseEvent | KeyboardEvent, toggle = false) => {
    const add = toggle || ev.metaKey || ev.ctrlKey;
    const s = new Set(add ? selected : []);
    if (ev.shiftKey && anchor) {
      const ids = entries.map((x) => x.id);
      const a = ids.indexOf(anchor);
      const b = ids.indexOf(e.id);
      if (a >= 0 && b >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) s.add(ids[i]!);
    } else if (add && s.has(e.id)) s.delete(e.id);
    else {
      s.add(e.id);
      setAnchor(e.id);
    }
    setSelected(s);
  };
  const items = useMemo(() => entries.filter((e) => selected.has(e.id)), [entries, selected]);
  return {
    selected,
    items,
    select,
    set: (ids: string[]) => setSelected(new Set(ids)),
    clear: () => setSelected(new Set()),
    all: () => setSelected(new Set(entries.map((e) => e.id))),
  };
}
export type Selection = ReturnType<typeof useSelection>;
