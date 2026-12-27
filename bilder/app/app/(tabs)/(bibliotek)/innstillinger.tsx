import { harSystemfarger, usePalett } from '../../../src/Palett';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { innlogging } from '../../../src/innloggingslag';
import { api } from '../../../src/api';
import { byteTekst, diskTekst, lagringTekst } from '../../../src/adminLogikk';
import { listFolders } from '../../../src/avlukket';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { BackupKort } from '../../../src/components/BackupKort';
import { Icon, type IconName } from '../../../src/components/Icon';
import { Pressable } from '../../../src/components/Trykk';
import { confirm, prompt } from '../../../src/components/Dialog';
import { Maaler, Verdi } from '../../../src/components/admin/deler';
import { ipadOppsettMulig, useBottomInset, useSidebarLayout, useSidepanelPlass } from '../../../src/components/layout';
import { MeAvatar } from '../../../src/components/SkjoldRing';
import { android, gruppe, flate, Row as MaterialRow, Toggle } from '../../../src/components/MaterialValg';
import { Header, Row as Grunnrad, T } from '../../../src/components/ui';
import { MAX_LEVEL, setGridLevel, useGridLevel } from '../../../src/grid';
import { useApiVersion, useQuery } from '../../../src/hooks';
import { setLiveAuto, useLiveAuto } from '../../../src/live';
import { setStabler, useStabler } from '../../../src/stabler';
import { forgetSearches, useRecentSearches } from '../../../src/recentSearches';
import { linkSkjoldAccount } from '../../../src/skjoldLogin';
import { toast } from '../../../src/store';
import { useOpplasting } from '../../../src/backup/webOpplasting';
import { colors, lystWeb } from '../../../src/theme';
import { visAlleNyheter } from '../../../src/components/Nyheter';
import { glemFeil, krasjTekst, sisteFeil } from '../../../src/krasjlogg';

const NIVAER = ['Størst', 'Store', 'Middels', 'Små', 'Mindre', 'Minst'];
const ENHET: Record<string, string> = { ios: 'iPhone eller iPad', android: 'Android', web: 'Nettleseren', macos: 'Mac', windows: 'Windows' };

type Meg = { has_password?: boolean; two_factor?: boolean; used_bytes?: number; quota_bytes?: number | null };
type Lagring = { used_bytes: number; quota_bytes: number | null; disk_total_bytes?: number; disk_free_bytes?: number };

/**
 * Innstillinger for brukeren selv, gruppert som i iOS: Konto, Backup, Visning, Personvern, Varsler, Lagring, Enheter og
 * økter, og Om. På Apple med Liquid Glass (iOS 26), ellers kort. På brede skjermer i to kolonner.
 */
export default function Settings() {
  const palett = usePalett();
  useApiVersion();
  const bottom = useBottomInset();
  const sidebar = useSidebarLayout();
  const plass = useSidepanelPlass();
  const { width } = useWindowDimensions();
  // iPad: sidepanelet sier selv hvor mye plass det tar. Web og Android: den faste sidemenyen.
  const to = (plass || ipadOppsettMulig ? width - plass : sidebar ? width - 300 : width) >= 940;
  const level = useGridLevel();
  const liveAuto = useLiveAuto();
  const stabler = useStabler();
  const sok = useRecentSearches();
  const health = useQuery(() => api.health(api.serverUrl), []);
  const skjoldCfg = useQuery(() => api.skjoldConfig(api.serverUrl), []);
  const meg = useQuery(() => api.req<Meg>('/api/me'), []);
  const lagring = useQuery(() => api.req<Lagring>('/api/me/storage'), []);
  const mapper = useQuery(() => listFolders().catch(() => []), []);
  const personer = useQuery(() => api.people().catch(() => []), []);
  const [varsler, setVarsler] = useState<'på' | 'av' | 'spør' | null>(null);
  const u = api.user;
  const web = Platform.OS === 'web';
  const opplasting = useOpplasting();
  function byttTema() {
    if (opplasting && !opplasting.ferdig) return toast('Vent til opplastingen er ferdig');
    try {
      window.localStorage.setItem('bilder.tema', lystWeb ? 'mørk' : 'lys');
      // React Native-stilene opprettes ved oppstart.
      window.location.reload();
    } catch { toast('Kunne ikke lagre temaet i nettleseren'); }
  }

  useEffect(() => {
    if (web) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Notifications = require('expo-notifications') as typeof import('expo-notifications');
      const les = () => void Notifications.getPermissionsAsync().then((p) => setVarsler(p.granted ? 'på' : p.canAskAgain ? 'spør' : 'av')).catch(() => undefined);
      les();
      if (android) {
        const lytter = AppState.addEventListener('change', state => { if (state === 'active') les(); });
        return () => lytter.remove();
      }
    } catch { /* ikke tilgjengelig */ }
  }, [web]);

  const linkSkjold = async () => {
    try {
      if ((await linkSkjoldAccount()) === 'ok' && api.user?.skjold) toast('Skjold-kontoen er koblet til.');
    } catch (e) { toast((e as Error).message); }
  };
  const endreNavn = async () => {
    const navn = await prompt('Navn', { initial: u?.name ?? '', placeholder: 'Navnet ditt', text: 'Navnet vises for dem du deler album med.' });
    if (navn === null || !navn.trim()) return;
    try { await api.req('/api/me', { method: 'PATCH', body: { name: navn.trim() } }); await api.refreshMe(); toast('Navnet er lagret'); } catch (e) { toast((e as Error).message); }
  };
  const byttPassord = async () => {
    const har = meg.data?.has_password !== false;
    const naa = har ? await prompt('Nåværende passord', { secure: true, ok: 'Neste' }) : '';
    if (naa === null) return;
    const nytt = await prompt(har ? 'Nytt passord' : 'Lag et passord', { secure: true, text: 'Minst 8 tegn.', placeholder: 'Passord' });
    if (!nytt) return;
    try {
      await api.req('/api/me', { method: 'PATCH', body: { password: nytt, ...(har ? { current_password: naa } : {}) } });
      toast('Passordet er lagret');
      meg.reload();
    } catch (e) { toast((e as Error).message); }
  };
  const ber = async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Notifications = require('expo-notifications') as typeof import('expo-notifications');
      const p = await Notifications.requestPermissionsAsync();
      setVarsler(p.granted ? 'på' : p.canAskAgain ? 'spør' : 'av');
    } catch { void Linking.openSettings(); }
  };
  const logout = async () => {
    if (await confirm('Logge ut?', 'Backup fra denne enheten stopper til du logger inn igjen.', { ok: 'Logg ut', danger: true })) await innlogging.loggUt();
  };

  const lag = lagring.data;
  const brukt = lag ? lagringTekst(lag.used_bytes, lag.quota_bytes) : null;
  const disk = lag ? diskTekst(lag.disk_total_bytes, lag.disk_free_bytes) : null;
  const skjulte = (personer.data ?? []).filter((p) => p.isHidden).length;
  const appVersjon = Constants.expoConfig?.version ?? '0.2.3';
  // Siste feil appen møtte (krasjlogg.ts), så den kan kopieres og sendes til oss.
  const [feil, setFeil] = useState(() => sisteFeil());
  const visFeil = async () => {
    if (!feil) return;
    const tekst = krasjTekst(feil);
    if (!(await confirm('Siste feil', tekst, { ok: 'Kopier', cancel: 'Lukk' }))) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Clip = require('expo-clipboard') as typeof import('expo-clipboard');
      if (!(await Clip.setStringAsync(tekst))) throw new Error();
      glemFeil();
      setFeil(null);
      toast('Feilen er kopiert. Send den til oss.');
    } catch {
      toast('Kunne ikke kopiere. Ta et skjermbilde i stedet.');
    }
  };

  // ---------- gruppene ----------
  const profil = (
    <Pressable key="profil" onPress={endreNavn} accessibilityRole="button" accessibilityLabel={`Endre navn, ${u?.name ?? u?.email ?? ''}`} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1, marginBottom: 14 })}>
      <LinearGradient colors={android ? ['#2a282b', '#2a282b'] : [colors.indigo, colors.slate, colors.teal]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={{ borderRadius: 24, padding: 18, alignItems: 'center', gap: 6 }}>
        <MeAvatar size={78} background={colors.slate} />
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 4 }}>
          <T size={19} weight="semibold" style={{ textAlign: 'center', flexShrink: 1 }}>{u?.name || u?.email || 'Ukjent'}</T>
          {!android && <Icon name="edit" size={16} color={colors.blue} />}
        </View>
        {u?.name ? <T size={13} color={colors.silver} style={{ textAlign: 'center' }}>{u.email}</T> : null}
        {u?.role === 'admin' || u?.skjold ? <T size={12} weight="medium" color={colors.mint}>{[u?.role === 'admin' && 'Administrator', u?.skjold && 'Skjold-konto'].filter(Boolean).join('  ·  ')}</T> : null}
        {android && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 6, backgroundColor: '#57332c', borderRadius: 24, paddingHorizontal: 18, paddingVertical: 12 }}>
          <Icon name="edit" size={18} color="#ffc7bb" /><T size={13} weight="semibold" color="#ffc7bb">Rediger profil</T>
        </View>}
      </LinearGradient>
    </Pressable>
  );

  const konto = (
    <Gruppe key="konto" tittel="Konto og sikkerhet">
      <Row icon="link" title="Skjold-konto"
        subtitle={u?.skjold ? undefined : skjoldCfg.data?.enabled ? 'Logg inn med Skjold neste gang' : 'Serveren er ikke koblet til Skjold Cloud'}
        right={u?.skjold ? <Verdi tone="ok">Koblet</Verdi> : skjoldCfg.data?.enabled ? undefined : <Verdi>Ikke tilgjengelig</Verdi>}
        onPress={!u?.skjold && skjoldCfg.data?.enabled ? linkSkjold : undefined} />
      {skjoldCfg.data?.passkey ? (
        <Row icon="lock" title={android ? 'Passnøkkel' : 'Passkey'}
          subtitle={u?.skjold ? 'Styres i Skjold Cloud' : 'Koble Skjold-kontoen for å logge inn med passkey'}
          right={<Verdi tone={u?.skjold ? 'ok' : undefined}>{u?.skjold ? 'Klar' : 'Av'}</Verdi>}
          onPress={u?.skjold && skjoldCfg.data?.issuer ? () => void Linking.openURL(skjoldCfg.data!.issuer!) : undefined} />
      ) : null}
      <Row icon="lock" title={meg.data?.has_password === false ? 'Lag passord' : 'Bytt passord'}
        subtitle={meg.data?.has_password === false ? 'Du logger inn med Skjold. Et passord er valgfritt.' : undefined} onPress={byttPassord}
        last={!meg.data?.has_password} />
      {meg.data?.has_password ? (
        <Row icon="qr" title="Tofaktor" subtitle="Kode fra autentiseringsapp"
          right={<Verdi tone={meg.data.two_factor ? 'ok' : undefined}>{meg.data.two_factor ? 'På' : 'Av'}</Verdi>}
          onPress={() => router.navigate('/tofaktor' as never)} last />
      ) : null}
    </Gruppe>
  );

  const backupGruppe = <View key="backup" style={{ marginBottom: 22 }}><BackupKort /></View>;

  const visning = (
    <Gruppe key="visning" tittel="Visning" fot="Knip i tidslinjen for å endre størrelsen. Stabler endrer aldri originalene.">
      {harSystemfarger && (
        <Row icon="eye" title="Bruk systemfarger" subtitle="Følg fargepaletten på Android"
          right={<Toggle tint={palett.farger.accentDeep} label="Bruk systemfarger" value={palett.aktiv} onChange={palett.velg} />} />
      )}
      {Platform.OS !== 'web' && <Row icon="photos" title="Widgeter på hjemmeskjermen" onPress={() => router.push('/widget')} />}
      <Row icon="eye" title="Tema" onPress={web ? byttTema : undefined} right={<Verdi>{lystWeb ? 'Lyst' : 'Mørkt'}</Verdi>} />
      <View style={{ ...(android && flate), paddingHorizontal: 14, paddingVertical: 14, gap: 10, borderBottomWidth: android ? 0 : 1, borderBottomColor: colors.line }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <T size={15} weight="medium" style={{ flex: 1 }}>Rutenett i tidslinjen</T>
          <Verdi>{NIVAER[level]}</Verdi>
        </View>
        <View style={{ flexDirection: 'row', backgroundColor: android ? 'transparent' : colors.bg, gap: android ? 3 : 0, padding: 3, borderRadius: 15 }} accessibilityRole="radiogroup">
          {Array.from({ length: MAX_LEVEL + 1 }, (_, i) => (
            <Pressable key={i} onPress={() => setGridLevel(i)} accessibilityRole="radio" accessibilityLabel={NIVAER[i]} accessibilityState={{ checked: level === i }}
              style={{ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: android ? (i === level ? palett.farger.accentLight : '#383639') : i === level ? colors.blue : 'transparent' }}>
              <Svg width={23} height={23} viewBox="0 0 28 28">
                <Path d={ruter[i]} fill={i === level ? colors.indigo : colors.silver} />
              </Svg>
            </Pressable>
          ))}
        </View>
      </View>
      <Row icon="stack" title="Slå sammen like bilder" subtitle="Vis serieopptak som én stabel"
        right={<Toggle tint={colors.mintDeep} label="Slå sammen like bilder" value={stabler} onChange={setStabler} />} />
      <Row icon="live" title="Spill av levende bilder" subtitle="Når du åpner bildet"
        right={<Toggle tint={colors.mintDeep} label="Spill av levende bilder automatisk" value={liveAuto} onChange={setLiveAuto} />} last />
    </Gruppe>
  );

  const personvern = (
    <Gruppe key="personvern" tittel="Personvern">
      <Row icon="lock" title="Låste mapper" subtitle={android ? 'Passord, PIN-kode eller biometri' : 'Bilder bak passord, PIN-kode eller Face ID'} right={<Verdi>{mapper.data ? String(mapper.data.length) : ''}</Verdi>} onPress={() => router.navigate('/mapper' as never)} />
      <Row icon="eyeOff" title="Skjulte personer" subtitle="Vises ikke i Personer eller søk" right={<Verdi>{personer.data ? String(skjulte) : ''}</Verdi>} onPress={() => router.navigate('/personer?skjulte=1' as never)} />
      <Row icon="search" title="Glem siste søk" subtitle={sok.length ? `${sok.length} søk huskes på denne enheten` : 'Ingen søk huskes nå'}
        onPress={sok.length ? () => { forgetSearches(); toast('Siste søk er glemt'); } : undefined} right={<View />} last />
    </Gruppe>
  );

  const varselGruppe = (
    <Gruppe key="varsler" tittel="Varsler" fot={web ? 'Varsler finnes i appen for iPhone, iPad og Android.' : 'Du får et varsel når backup i bakgrunnen har tatt vare på nye bilder.'}>
      <Row icon="bell" title="Varsler fra backup"
        subtitle={web ? undefined : varsler === 'av' ? 'Slått av i innstillingene til telefonen' : varsler === 'spør' ? 'Trykk for å slå på' : undefined}
        right={android && varsler ? <Toggle label="Varsler fra backup" value={varsler === 'på'} onChange={() => varsler === 'spør' ? void ber() : void Linking.openSettings()} /> : web ? <Verdi>Bare i appen</Verdi> : <Verdi tone={varsler === 'på' ? 'ok' : undefined}>{varsler === 'på' ? 'På' : varsler ? 'Av' : ''}</Verdi>}
        onPress={web || android ? undefined : varsler === 'spør' ? ber : () => void Linking.openSettings()} last />
    </Gruppe>
  );

  const analyse = <Analysevalg key="analyse" />;
  const lagringGruppe = (
    <Gruppe key="lagring" tittel="Lagring" fot={lag?.quota_bytes ? 'Grensen settes av administratoren eller i Skjold Cloud.' : undefined}>
      <View style={{ ...(android && flate), padding: 16, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <T size={22} weight="semibold" style={{ letterSpacing: -0.4 }}>{lag ? byteTekst(lag.used_bytes) : '–'}</T>
          <T size={13} color={colors.dim} style={{ flex: 1 }}>{lag?.quota_bytes ? `av ${byteTekst(lag.quota_bytes)}` : 'brukt av deg'}</T>
        </View>
        {brukt?.andel != null ? <Maaler andel={brukt.andel} tone={brukt.full ? 'feil' : undefined} /> : android && disk && lag?.disk_total_bytes ? (
          <View accessibilityLabel={disk.tekst} style={{ height: 12, backgroundColor: '#49464a', borderRadius: 8, overflow: 'hidden' }}>
            <View style={{ width: `${disk.andel * 100}%`, backgroundColor: disk.lite ? colors.danger : colors.blue, height: 12 }} />
            <View style={{ position: 'absolute', width: `${100 * Math.min(disk.andel, lag.used_bytes / lag.disk_total_bytes)}%`, height: 12, backgroundColor: palett.farger.accentLight }} />
          </View>
        ) : disk ? <Maaler andel={disk.andel} tone={disk.lite ? 'feil' : undefined} /> : null}
        <T size={12.5} mono color={brukt?.full ? colors.danger : colors.dim}>
          {brukt?.full ? 'Nesten full. Slett noe, eller be om mer plass.' : lag?.quota_bytes ? `${byteTekst(Math.max(0, lag.quota_bytes - lag.used_bytes))} igjen` : disk ? `Serveren: ${disk.tekst}` : 'Ingen grense'}
        </T>
      </View>
      <Row icon="trash" title="Papirkurv" subtitle="Tømmes av seg selv etter 30 dager" onPress={() => router.navigate('/papirkurv' as never)} last />
    </Gruppe>
  );

  const enheter = (
    <Gruppe key="enheter" tittel="Enheter og økter">
      <Row icon={web ? 'globe' : 'phone'} title="Denne enheten" subtitle={u?.skjoldSession ? 'Logget inn med Skjold' : 'Logget inn med e-post og passord'} right={<Verdi>{ENHET[Platform.OS] ?? Platform.OS}</Verdi>} />
      <Row icon="qr" title="Godkjenn innlogging" subtitle="«Er det deg?» for nye enheter, og kode fra en server" onPress={() => router.navigate('/godkjenn' as never)} />
      <Row icon="logout" title="Logg ut" danger onPress={logout} last />
    </Gruppe>
  );

  const om = (
    <Gruppe key="om" tittel="Om" fot="Skjold Bilder bygger på Immich (AGPL-3.0).">
      <Row icon="info" title="Skjold Bilder" right={<Verdi>v{appVersjon}</Verdi>} />
      <Row icon="sparkle" title="Hva er nytt" subtitle="Nyhetene i appen, også de du har sett" onPress={visAlleNyheter} />
      {feil ? <Row icon="info" title="Siste feil" subtitle={`${feil.navn}: ${feil.melding}`} onPress={() => void visFeil()} /> : null}
      <Row icon="server" title="Server" subtitle={api.serverUrl.replace(/^https?:\/\//, '')} right={<Verdi>{health.data?.version ? `v${health.data.version}` : ''}</Verdi>} last={!api.isAdmin} />
      {api.isAdmin ? <Row icon="sliders" title="Administrasjon" subtitle="Brukere, jobber, tilkoblinger og lagring" onPress={() => router.navigate('/admin' as never)} last /> : null}
    </Gruppe>
  );

  const venstre: ReactNode[] = [profil, konto, enheter, om];
  const hoyre: ReactNode[] = [backupGruppe, lagringGruppe, visning, personvern, analyse, varselGruppe];

  return (
    <View style={{ flex: 1 }}>
      <Header large={!android} back title="Innstillinger" />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: web ? 1122 : to ? 1120 : 680, paddingHorizontal: 16, paddingTop: 4 }}>
          {to ? (
            <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>{venstre}</View>
              <View style={{ flex: 1 }}>{hoyre}</View>
            </View>
          ) : (
            [profil, backupGruppe, konto, visning, personvern, analyse, varselGruppe, lagringGruppe, enheter, om]
          )}
        </View>
      </ScrollView>
    </View>
  );
}

// Miniatyrer av de seks størrelsene i tidslinjen.
const ruter = NIVAER.map((_, i) => {
  const n = i + 2, steg = 28 / n, side = steg - 1.4;
  return Array.from({ length: n * n }, (_, j) => `M${(j % n) * steg + 0.7} ${Math.floor(j / n) * steg + 0.7}h${side}v${side}h-${side}Z`).join('');
});

function Gruppe({ tittel, fot, children }: { tittel: string; fot?: string; children: ReactNode }) {
  return (
    <View style={{ marginBottom: 24 }}>
      <T size={17} weight="semibold" accessibilityRole="header" style={{ marginLeft: 4, marginBottom: 10 }}>{tittel}</T>
      <View style={android ? gruppe : { backgroundColor: colors.card, borderRadius: 22, overflow: 'hidden' }}>{children}</View>
      {fot ? <T size={12.5} color={colors.dim} style={{ marginTop: 8, marginHorizontal: 10, lineHeight: 18 }}>{fot}</T> : null}
    </View>
  );
}

const toner: Partial<Record<IconName, string>> = {
  link: colors.mint, lock: colors.blue, qr: colors.blue, stack: colors.violet, live: colors.sand, bell: colors.sand,
  eye: colors.violet, eyeOff: colors.mint, search: colors.mint, sparkle: colors.sand, server: colors.mint,
};

function Row({ icon, ...props }: Parameters<typeof Grunnrad>[0]) {
  if (android) return <MaterialRow icon={icon} {...props} />;
  const farge = props.danger ? colors.danger : (icon && toner[icon]) || colors.silver;
  return <Grunnrad {...props} left={icon ? <Icon name={icon} size={21} color={farge} /> : undefined} />;
}

type Analyse = {
  server:boolean; enabled:boolean; indexed:number; total:number; feil:number; aktive:number; venter:number;
  valg:Record<'motiv'|'ansikter'|'tekst'|'tale'|'pause',boolean>;
  missing:string[];
};

function Analysevalg(){
  const [data,vis]=useState<Analyse>();
  const [venter,settVenter]=useState(false);
  useEffect(()=>{
    let aktiv=true;
    const hent=async()=>{
      if(AppState.currentState==='background') return;
      try{
        const svar=await api.req<Analyse>('/api/analyse');
        if(aktiv&&svar?.valg) vis(svar);
      }catch{ /* Eldre servere mangler denne ruten. */ }
    };
    void hent();
    const timer=setInterval(hent,10000);
    return ()=>{aktiv=false;clearInterval(timer);};
  },[]);
  if(!data) return null;
  const lagre=async(body:object,admin=false)=>{
    if(venter) return;
    settVenter(true);
    try{
      await api.req(admin?'/api/admin/analyse':'/api/analyse',{method:'POST',body});
      vis(await api.req<Analyse>('/api/analyse'));
    }catch(e){toast((e as Error).message);}
    finally{settVenter(false);}
  };
  const navn={motiv:'Motiver',ansikter:'Ansikter',tekst:'Tekst i bilder og video',tale:'Tale i video'};
  return <Gruppe tittel="Lokal analyse" fot="Valgene gjelder dine filer. Slå av for å stoppe ny analyse. Velg Analyser på nytt for å ta med eldre filer.">
    {api.isAdmin && <Row icon="sliders" title="AI på serveren" subtitle={data.server&&!data.enabled?'ML-tjenesten må aktiveres på serveren':undefined}
      onPress={Platform.OS==='web'?()=>lagre({aktiv:!data.server},true):undefined}
      right={Platform.OS==='web'?<Verdi>{data.server?'På':'Av'}</Verdi>:<Toggle label="AI på serveren" value={data.server} onChange={()=>lagre({aktiv:!data.server},true)} />} />}
    <Row icon="photos" title={data.valg.pause?'På pause':data.enabled?data.indexed+' av '+data.total+' analysert':'AI er av'}
      subtitle={data.aktive+' aktive · '+data.venter+' venter · '+data.feil+' feil'} />
    {(Object.keys(navn) as (keyof typeof navn)[]).map(k=><Row key={k} icon="eye" title={navn[k]}
      subtitle={data.valg[k]&&data.missing.includes(k)?'Ikke tilgjengelig på serveren':undefined}
      onPress={Platform.OS==='web'?()=>lagre({[k]:!data.valg[k]}):undefined}
      right={Platform.OS==='web'?<Verdi>{data.valg[k]?'På':'Av'}</Verdi>:<Toggle label={navn[k]} value={data.valg[k]} onChange={()=>lagre({[k]:!data.valg[k]})} />} />)}
    <Row icon="sliders" title={data.valg.pause?'Fortsett':'Sett på pause'} onPress={()=>lagre({pause:!data.valg.pause})} />
    <Row icon="photos" title="Analyser på nytt" onPress={()=>lagre({handling:'igjen'})} />
    <Row last icon="trash" title="Slett analysen" onPress={async()=>{
      if(await confirm('Slette analysen?', 'Slår av analyse og fjerner automatisk gjenkjente ansikter, motiver, tekst og tale. Bilder og album beholdes.',{ok:'Slett',danger:true})) await lagre({handling:'slett'});
    }}/>
  </Gruppe>;
}
