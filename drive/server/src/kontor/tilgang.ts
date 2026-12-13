import { AKTIV_DELING, eierAktiv, roleFor } from '../access.js';
import type { UserRow } from '../auth.js';
import { HttpError } from '../http.js';
import type { ShareRow } from '../routes/shares.js';
import type { FileRow, Store } from '../store.js';
import { passordAvtrykk, type Nøkkel } from './nokkel.js';

/** Hva en bruker kan gjøre i Skjold Kontor: redigere, bare kommentere, eller bare se. */
export type Modus = 'rediger' | 'kommentar' | 'se';

export interface Tilgang {
  row: FileRow;
  modus: Modus;
  /** Stabil id for motoren (samme bruker = samme farge i samredigeringen). */
  brukerId: string;
  navn: string;
  user?: UserRow;
  share?: ShareRow;
  eier: boolean;
}

const RANG: Record<Modus, number> = { se: 1, kommentar: 2, rediger: 3 };
export const minst = (a: Modus, b: Modus): Modus => (RANG[a] <= RANG[b] ? a : b);

/** Fil-id-ene fra filen og opp til roten (filen selv først). */
function oppover(store: Store, row: FileRow): string[] {
  return store.db.all<{ id: string }>(
    `WITH RECURSIVE up(id, parent_id) AS (
        SELECT id, parent_id FROM files WHERE id = ?
        UNION ALL SELECT f.id, f.parent_id FROM files f JOIN up ON f.id = up.parent_id)
     SELECT id FROM up`,
    row.id,
  ).map((r) => r.id);
}

/** Modusen en innlogget bruker har på filen (eier og redaktør redigerer, «Kan kommentere» kommenterer). */
export function brukerModus(store: Store, user: UserRow, row: FileRow): Modus | null {
  // Filer i låste mapper åpnes aldri i Kontor (motoren ville fått innholdet ukryptert). Se laast/.
  if (store.laas?.mappeForRad(row)) return null;
  const r = roleFor(store, user, row);
  if (!r) return null;
  if (r === 'owner' || r === 'editor') return 'rediger';
  const ids = oppover(store, row);
  const kommentar = store.db.get(
    `SELECT 1 AS x FROM shares s WHERE s.kind = 'user' AND s.user_id = ? AND s.role = 'commenter' AND (s.expires_at IS NULL OR s.expires_at > ?)
       AND ${AKTIV_DELING} AND s.file_id IN (${ids.map(() => '?').join(',')})`,
    user.id, Date.now(), ...ids,
  );
  return kommentar ? 'kommentar' : 'se';
}

/** Modusen en delelenke gir: «Kan redigere», «Kan kommentere» eller «Kan se». */
export function lenkeModus(s: Pick<ShareRow, 'role'>): Modus {
  return s.role === 'editor' ? 'rediger' : (s.role as string) === 'commenter' ? 'kommentar' : 'se';
}

/** Ligger filen i (eller er) det som er delt? */
export function iDelingen(store: Store, row: FileRow, delt: string): boolean {
  return oppover(store, row).includes(delt);
}

/**
 * Sjekker en tilgangsnøkkel mot filen slik den er nå: finnes filen, har brukeren (eller lenken) fortsatt tilgang, og
 * hva kan den gjøre. Modusen er aldri mer enn nøkkelen ba om. Kaster 401 når tilgangen er borte.
 */
export function sjekkTilgang(store: Store, n: Nøkkel | null, id: string): Tilgang {
  if (!n || n.f !== id) throw new HttpError(401, 'Ugyldig eller utløpt tilgangsnøkkel');
  const row = store.byId(id);
  if (!row || row.trashed_at || row.type !== 'file') throw new HttpError(404, 'Filen finnes ikke');
  const ønsket: Modus = n.w ? 'rediger' : 'se';
  if (n.u) {
    const user = store.db.get<UserRow>('SELECT * FROM users WHERE id = ? AND disabled = 0', n.u);
    if (!user) throw new HttpError(401, 'Brukeren finnes ikke lenger');
    // Bundet til en økt: er den logget ut, er nøkkelen død.
    if (n.k && !store.db.get('SELECT 1 AS x FROM sessions WHERE pub_id = ? AND user_id = ?', n.k, n.u)) throw new HttpError(401, 'Økten er logget ut');
    const m = brukerModus(store, user, row);
    if (!m) throw new HttpError(401, 'Du har ikke tilgang til filen lenger');
    return { row, modus: minst(m, ønsket), brukerId: user.id, navn: user.name || user.username, user, eier: row.owner_id === user.id };
  }
  if (n.s) {
    const share = store.db.get<ShareRow>(`SELECT * FROM shares WHERE id = ? AND kind = 'link'`, n.s);
    // Lenker fra en deaktivert bruker virker ikke (heller ikke nøkler som er laget før brukeren ble deaktivert).
    if (!share || (share.expires_at && share.expires_at < Date.now()) || !eierAktiv(store, share.owner_id) || !iDelingen(store, row, share.file_id)) {
      throw new HttpError(401, 'Lenken er stoppet eller utløpt');
    }
    // Nytt passord på lenken: gjester som åpnet filen før, må skrive det nye passordet.
    if ((n.h ?? '') !== passordAvtrykk(share.password_hash)) throw new HttpError(401, 'Lenken har fått nytt passord');
    const navn = (n.g ?? '').trim() || 'Gjest';
    return { row, modus: minst(lenkeModus(share), ønsket), brukerId: `gjest-${n.n}`, navn: `${navn} (gjest)`, share, eier: false };
  }
  throw new HttpError(401, 'Ugyldig tilgangsnøkkel');
}
