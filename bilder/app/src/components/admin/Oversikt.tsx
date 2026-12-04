import { View } from 'react-native';
import { Pressable } from '../Trykk';
import { byteTekst, diskTekst, jobbLinje, mlTilstand, prosent, tall, varsler, type Oversikt as Data } from '../../adminLogikk';
import { colors, radius } from '../../theme';
import { Icon } from '../Icon';
import { T } from '../ui';
import { Flis } from './deler';

/**
 * De fire statusflisene øverst i Administrasjon (som i Skjold Drive): Skjold Cloud, maskinlæringen, jobbene og lagringen.
 * Over dem står det som bør ses på (feilede jobber, maskinlæring som ikke svarer, filer som mangler, full disk).
 */
export function Oversikt({ data, ga, smal }: { data: Data | undefined; ga: (hvor: 'jobber' | 'cloud' | 'ml' | 'lagring') => void; smal?: boolean }) {
  const disk = data?.disk ? diskTekst(data.disk.total, data.disk.free) : null;
  const ml = data ? mlTilstand(data.ml) : null;
  const v = data ? varsler(data) : [];
  const p = data?.progress ?? {};
  const mlProg = (['faces', 'objects', 'clip'] as const).filter((k) => p[k]);
  const mlSnitt = mlProg.length ? Math.min(...mlProg.map((k) => prosent(p[k].done, p[k].total))) : null;
  const jobber = data?.jobs;
  const igjen = jobber ? jobber.running + jobber.pending : 0;
  const basis = smal ? { flexBasis: 150 } : undefined;
  const til = { jobber: 'jobber', tilkoblinger: 'ml', vedlikehold: 'lagring' } as const;

  return (
    <View style={{ gap: 12 }}>
      {v.map((x) => (
        <Pressable key={x.tekst} onPress={() => ga(til[x.seksjon as keyof typeof til] ?? 'jobber')} accessibilityRole="button"
          style={(st) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.md, backgroundColor: 'rgba(231,115,95,0.10)', borderWidth: 1, borderColor: 'rgba(231,115,95,0.35)' }, st.pressed && { opacity: 0.7 }]}>
          <Icon name="info" size={17} color={colors.danger} />
          <T size={13.5} weight="medium" style={{ flex: 1 }}>{x.tekst}</T>
          <Icon name="chevronRight" size={16} color={colors.danger} />
        </Pressable>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Flis etikett="Skjold Cloud" tone={data?.cloud?.paired ? 'ok' : 'av'} verdi={data?.cloud ? (data.cloud.paired ? 'Koblet' : 'Ikke koblet') : '–'} onPress={() => ga('cloud')} style={basis}
          linje={data?.cloud?.paired ? (data.cloud.remoteUrl ? <T size={12.5} mono color={colors.accent} numberOfLines={1}>{data.cloud.remoteUrl.replace(/^https?:\/\//, '')}</T> : 'Uten Skjold-adresse') : 'Logg inn med Skjold er av'} />
        <Flis etikett="Maskinlæring" tone={ml ? (ml.tone === 'ok' ? 'ok' : ml.tone === 'feil' ? 'feil' : 'av') : 'av'} verdi={ml?.tekst ?? '–'} onPress={() => ga('ml')} style={basis}
          linje={data?.people ? `${tall(data.people.people)} personer · ${tall(data.people.faces)} ansikter` : 'Ansikter, ting og smart søk'}
          andel={mlSnitt != null && data?.ml.ok ? mlSnitt / 100 : null} andelTone={mlSnitt === 100 ? 'ok' : undefined} />
        <Flis etikett="Jobber" tone={jobber?.failed ? 'feil' : jobber?.running ? 'aktiv' : 'ok'} onPress={() => ga('jobber')} style={basis}
          verdi={jobber ? (
            <>
              <T weight="semibold" size={19} color={jobber.failed ? colors.danger : colors.text}>{jobber.failed ? `${tall(jobber.failed)} feilet` : igjen ? tall(igjen) : 'Ferdig'}</T>
              {!jobber.failed && igjen ? <T size={15} weight="semibold" color={colors.dim}>igjen</T> : null}
            </>
          ) : '–'}
          linje={jobber ? (jobber.failed ? `${jobbLinje(jobber)} · se jobbene` : jobbLinje(jobber)) : ''} />
        <Flis etikett="Lagring" onPress={() => ga('lagring')} style={basis}
          verdi={data?.assets ? (
            <>
              <T weight="semibold" size={19}>{byteTekst(data.assets.bytes)}</T>
              <T size={15} weight="semibold" color={colors.dim}>brukt</T>
            </>
          ) : '–'}
          linje={disk ? disk.tekst : data?.assets ? `${tall(data.assets.images)} bilder · ${tall(data.assets.videos)} videoer` : ''}
          andel={disk?.andel ?? null} andelTone={disk?.lite ? 'feil' : undefined} />
      </View>
    </View>
  );
}
