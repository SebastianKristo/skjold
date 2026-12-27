// Skjold Huske 6 · vedlegg. Filen kopieres til appen først, og sendes når det er nett.
import { File, Directory, Paths } from 'expo-file-system'
import { fetch } from 'expo/fetch'
import * as Sharing from 'expo-sharing'
import type { Connection } from './calendar'
import { GRENSE, nyId, type Vedlegg } from './modell'
import { HODE, NettFeil, V6 } from './synk6'

const TYPER = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'application/pdf']
const mappe = () => { const d = new Directory(Paths.document, 'vedlegg'); if (!d.exists) d.create({ intermediates: true }); return d }
export const stoettes = true
export const lokalFil = (v: Vedlegg) => (v.lokal ? new File(mappe(), v.lokal) : null)

export async function velg(): Promise<{ id: string; name: string; lokal: string; mime: string; size: number } | null> {
  const r = await File.pickFileAsync({ mimeTypes: TYPER })
  if (r.canceled) return null
  const f = r.result
  if (f.size > GRENSE.fil) throw Error('Filen er for stor. Grensen er 10 MB.')
  if (f.type && !TYPER.includes(f.type)) throw Error('Filtypen støttes ikke. Bruk bilde eller PDF.')
  const id = nyId()
  await f.copy(new File(mappe(), id))
  return { id, name: (f.name || 'Vedlegg').slice(0, 200), lokal: id, mime: f.type || '', size: f.size }
}
export async function send(c: Connection, v: Vedlegg, signal?: AbortSignal) {
  const f = lokalFil(v)
  if (!f?.exists) throw new NettFeil(404)
  const r = await fetch(c.origin + V6 + '/files/' + v.id + '?task=' + encodeURIComponent(v.task) + '&name=' + encodeURIComponent(v.name), {
    method: 'PUT', signal, credentials: 'omit', redirect: 'error', body: await f.bytes(),
    headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/octet-stream', ...HODE },
  })
  if (!r.ok) throw new NettFeil(r.status)
  return r.json()
}
/** Henter filen hvis den ikke er på telefonen, og lar brukeren åpne eller dele den. */
export async function aapne(v: Vedlegg, c: Connection | null) {
  let f = lokalFil(v)
  if (!f?.exists) {
    if (!c) throw Error('Logg inn for å hente filen.')
    const r = await fetch(c.origin + V6 + '/files/' + v.id, { credentials: 'omit', redirect: 'error', headers: { Authorization: 'Bearer ' + c.token } })
    if (!r.ok) throw Error('Fikk ikke hentet filen. Prøv igjen.')
    const endelse = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/heic': '.heic', 'application/pdf': '.pdf' }[v.mime ?? ''] ?? ''
    f = new File(Paths.cache, v.id + endelse)
    await f.write(await r.bytes())
  }
  await Sharing.shareAsync(f.uri, { mimeType: v.mime || undefined, dialogTitle: v.name })
}
/** Bildet i detaljene. Lokale filer leses fra telefonen, andre med tilgangen i hodet. */
export function bildekilde(v: Vedlegg, c: Connection | null) {
  if (!v.mime?.startsWith('image/')) return null
  const f = lokalFil(v)
  if (f?.exists) return { uri: f.uri }
  return c && !v.venter ? { uri: c.origin + V6 + '/files/' + v.id, headers: { Authorization: 'Bearer ' + c.token } } : null
}
/** Fjerner filer ingen konto bruker lenger. Kjøres ved oppstart, når det ikke er noe å angre. */
export function rydd() {
  try {
    const lagrene = new Directory(Paths.document).list().flatMap((f) => (f instanceof File && /^lager-.*\.json$/.test(f.name) ? [f.textSync()] : [])).join('\n')
    if (lagrene) for (const f of mappe().list()) if (f instanceof File && !lagrene.includes(f.name)) f.delete()
  } catch { /* prøves igjen neste gang */ }
}
