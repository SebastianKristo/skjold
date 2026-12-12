import { useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { api } from '../../../../src/api';
import { gjenopprettSlettet, hentSletteBuffer, slettetFilUrl } from '../../../../src/admin';
import { byteTekst, fjernesTekst, perEier, type Slettet } from '../../../../src/adminLogikk';
import { AdminSide } from '../../../../src/components/admin/Skjerm';
import { Pille, Seksjon } from '../../../../src/components/admin/deler';
import { confirm } from '../../../../src/components/Dialog';
import { Icon } from '../../../../src/components/Icon';
import { Button, T } from '../../../../src/components/ui';
import { ago, shortDate } from '../../../../src/format';
import { useQuery } from '../../../../src/hooks';
import { toast } from '../../../../src/store';
import { colors } from '../../../../src/theme';

/**
 * Sikkerhetsbufferen (Administrasjon → Lagring): bilder brukerne har slettet for godt, de siste SLETTET_DAGER dagene.
 * Brukerne ser den ikke. Administratoren kan legge bildene tilbake i biblioteket til eieren (album og personer kommer
 * ikke tilbake). Øverst: når massevakten slo til (mange slettinger på kort tid).
 */
export default function SletteBuffer() {
  const q = useQuery(() => hentSletteBuffer(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const d = q.data;

  const tilbake = async (liste: Slettet[]) => {
    if (!liste.length) return;
    const en = liste.length === 1;
    if (!en && !(await confirm(`Legge tilbake ${liste.length} bilder?`, `De legges i biblioteket til ${liste[0]!.ownerName}.`, { ok: 'Legg tilbake' }))) return;
    setBusy(en ? liste[0]!.id : liste[0]!.ownerId);
    let ok = 0;
    try {
      for (const e of liste) { await gjenopprettSlettet(e.id); ok++; }
      toast(en ? `«${liste[0]!.name}» er lagt tilbake hos ${liste[0]!.ownerName}` : `${ok} bilder er lagt tilbake hos ${liste[0]!.ownerName}`);
    } catch (e) {
      toast(`${ok ? `${ok} lagt tilbake. ` : ''}${(e as Error).message}`);
    } finally {
      setBusy(null);
      q.reload();
    }
  };

  return (
    <AdminSide tittel="Sikkerhetsbuffer" kicker="Administrasjon" maxWidth={980}>
      {(w) => (
        <View style={{ gap: 16 }}>
          {d?.massevakt.length ? (
            <Seksjon tittel="Massevakt" linje="Mange bilder slettet på kort tid. Var det ikke brukeren selv, kan bildene legges tilbake her eller fra papirkurven.">
              <View style={{ gap: 8 }}>
                {d.massevakt.slice(0, 5).map((h) => (
                  <View key={`${h.at}-${h.ownerName}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Pille tekst="Kritisk" tone="feil" prikk />
                    <T size={13.5} style={{ flex: 1 }}>{`${h.antall} bilder ${h.hva} for ${h.ownerName}`}</T>
                    <T size={12.5} color={colors.dim}>{ago(h.at)}</T>
                  </View>
                ))}
              </View>
            </Seksjon>
          ) : null}

          <Seksjon tittel="Slettet for godt" antall={d?.entries.length ?? null}
            linje={!d ? undefined : d.dager ? `Det brukerne sletter for godt, ligger her i ${d.dager} dager. Brukerne ser det ikke.` : 'Bufferen er slått av (SLETTET_DAGER=0).'}
            hjelp="Bildet legges tilbake i biblioteket til eieren som et nytt bilde. Miniatyrer, ansikter og metadata lages på nytt. Album, personer og stikkord kommer ikke tilbake. Bilder fra eksterne biblioteker og det som tømmes av seg selv etter 30 dager i papirkurven, går ikke via bufferen.">
            {q.error ? <T color={colors.danger}>{q.error}</T>
              : !d ? <T color={colors.dim}>Henter …</T>
              : !d.entries.length ? <T color={colors.dim}>Ingenting i bufferen.</T>
              : (
                <View style={{ gap: 18 }}>
                  {perEier(d.entries).map((g) => (
                    <View key={g.ownerId} style={{ gap: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <T weight="semibold" size={15} style={{ flex: 1 }}>{`${g.ownerName} · ${g.entries.length} ${g.entries.length === 1 ? 'bilde' : 'bilder'}`}</T>
                        {g.entries.length > 1 ? (
                          <Button title="Legg tilbake alle" icon="restore" small variant="secondary" loading={busy === g.ownerId} disabled={!!busy} onPress={() => void tilbake(g.entries)} />
                        ) : null}
                      </View>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                        {g.entries.map((e) => (
                          <Kort key={e.id} e={e} bredde={w < 520 ? (w - 10) / 2 : 180} busy={busy === e.id} av={!!busy} onTilbake={() => void tilbake([e])} />
                        ))}
                      </View>
                    </View>
                  ))}
                </View>
              )}
          </Seksjon>
        </View>
      )}
    </AdminSide>
  );
}

function Kort({ e, bredde, busy, av, onTilbake }: { e: Slettet; bredde: number; busy: boolean; av: boolean; onTilbake: () => void }) {
  const [feil, setFeil] = useState(false);
  return (
    <View style={{ width: bredde, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }}>
      <View style={{ width: '100%', aspectRatio: 1, backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' }}>
        {e.type === 'image' && !feil ? (
          <Image source={api.source(slettetFilUrl(e.id))} style={{ width: '100%', height: '100%' }} contentFit="cover" recyclingKey={e.id}
            onError={() => setFeil(true)} accessibilityLabel={e.name} />
        ) : (
          <Icon name={e.type === 'video' ? 'video' : 'image'} size={28} color={colors.dim} />
        )}
      </View>
      <View style={{ padding: 10, gap: 4 }}>
        <T size={13} weight="medium" numberOfLines={1}>{e.name}</T>
        <T size={11.5} color={colors.dim} numberOfLines={1}>{`${e.takenAt ? shortDate(e.takenAt) : 'Uten dato'} · ${byteTekst(e.size)}`}</T>
        <T size={11.5} color={colors.dim} numberOfLines={1}>{`Slettet ${ago(e.purgedAt)} · ${fjernesTekst(e.slettesAt)}`}</T>
        <Button title="Legg tilbake" icon="restore" small variant="secondary" loading={busy} disabled={av} onPress={onTilbake} style={{ marginTop: 4 }} />
      </View>
    </View>
  );
}
