import { DemoFil } from '../src/DemoMeny';
import { useEffect, useMemo, useReducer, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, BackHandler, Dimensions, Keyboard, Linking, Platform, Share, View, useWindowDimensions } from 'react-native';
import { Toning, useBeholdt, ut, VARIGHET } from '../src/bevegelse';
import { Pressable } from '../src/components/Trykk';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { File, Paths } from 'expo-file-system';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest, WebViewErrorEvent, WebViewHttpErrorEvent } from 'react-native-webview/lib/WebViewTypes';
import { api } from '../src/api';
import { Ikon, T } from '../src/ui';
import { colors, currentScheme, WIDE } from '../src/theme';
import { VARIANT } from '../src/variant';
import { Haptics } from '../src/haptikk';
import { broSkript, filnavnFor, LUKK_SKRIPT, meldingFor, oppdater, sendSkript, START, tolkMelding, type Hendelse } from '../src/logikk/bro';
import {
  bryterPå, bunnKnapper, EGENSKAPER, formatKnapper, fulgteKommandoer, gåTilHandling, innholdHandling, kopiNavn, nesteSteg, nyttFilnavn,
  slagForRedigering, søkEtikett, søkHandling, telefonOppsett, toppKnapper, toppKnapperTelefon, undertittel, visningsnavn,
  type ArkId, type BunnKnapp, type FormatKnapp, type Handling, type MenyId, type ToppKnapp, type Valg,
} from '../src/logikk/redigering';
import { LinearGradient } from 'expo-linear-gradient';
import { Toppfelt, ToppfeltTelefon, toppfeltEnRad, toppfeltHøyde } from '../src/redigering/Toppfelt';
import { Bunnkapsel, BUNNKAPSEL_HØYDE } from '../src/redigering/Bunnkapsel';
import { Formellinje, FORMELLINJE_HØYDE } from '../src/redigering/Formellinje';
import { FilArk } from '../src/redigering/FilArk';
import { skriptForRammer } from '../src/redigering/dokumentramme';
import { toner } from '../src/redigering/ios';
import { KapselKnapp } from '../src/redigering/glass';
import { Formatlinje, FORMATLINJE_HØYDE } from '../src/redigering/Formatlinje';
import { Meny } from '../src/redigering/Meny';
import { Beskjed } from '../src/redigering/Beskjed';
import { Ark } from '../src/redigering/Ark';
import { Lysbildestripe, LysbildepanelTelefon, LYSBILDEPANEL_HØYDE, STRIPE_HØYDE } from '../src/redigering/Lysbildestripe';
import { Innholdsfelt, INNHOLDSFELT_HØYDE } from '../src/redigering/Innholdsfelt';
import { Lagremerke, Valgdialog } from '../src/redigering/Lagring';
import { beholdIDrive, hentLagring, settAutolagre, slettMidlertidig } from '../src/kontor';
import { hentOgLagre, lagreFraDrive, lagrePåEnheten } from '../src/lokal';
import { kopiFormat, LAGRE, lagrestatus, oppdaterUlagret, vedLukking } from '../src/logikk/lagring';
import { BRYTER_AUTOLAGRE } from '../src/logikk/redigering';

/**
 * Redigeringen inne i appen: Drive sin Kontor-side (motoren) i en WebView, med appens egne kontroller rundt:
 *  - toppfeltet: en rund glassknapp med hake («Ferdig»: lukker tastaturet, eller lagrer og lukker når du ikke skriver)
 *    og én glasskapsel. Dokument: Angre, Tekst, Sett inn, Søk, Del og «…». Regneark: Angre, Format, Sett inn, Søk,
 *    Del og «…». Presentasjon: Angre, Format, Sett inn, Spill av, Del og «…»,
 *  - arkene nederst (Tekst, Format, Sett inn, Ark, Lysbilde), og søkefeltet øverst,
 *  - Regneark: innholdsfeltet (cellen og formelen) over formatlinja. Presentasjon: lysbildestripa nederst (til venstre
 *    på brede skjermer) med miniatyrer, + og «…»,
 *  - «…»-menyen med miniatyren, navnet og Del, dokumentvalg, eksport, utskrift, visning og valg for programmet,
 *  - formatlinja over tastaturet, og korte beskjeder øverst til høyre.
 * iPhone (smale skjermer) i Regneark og Presentasjon: et eget oppsett rundt dokumentet med Liquid Glass, som
 * kontorpakkene på iOS 26 (ToppfeltTelefon, Bunnkapsel, Formellinje, LysbildepanelTelefon og FilArk):
 *  - Presentasjon: ✓ og kapselen Angre, Format, Fremvis, Søk, Del og «…» øverst; under lysbildet «Lysbilde 1 av 3»,
 *    Notater og Kommentarer, miniatyrstripa og den flytende kapselen med det du setter inn.
 *  - Regneark: ‹, filnavnet med ⌄ og kapselen Del og «…» øverst; formellinja og kapselen Ark1 | Søk | Filter |
 *    Fyllfarge | «…» nederst. Ark1 bytter til arkfanene.
 *  - ⌄ og «…» åpner Fil-arket (navn, plassering, Autolagre, kopier, eksport, utskrift og egenskaper).
 * Hva hver variant får, og hvilke kommandoer knappene sender, står i src/logikk/redigering.ts. Meldingene til og fra
 * motoren går gjennom broen i Drive-siden (src/logikk/bro.ts) og Skjold-broen i motoren (kontor/tema/branding.js).
 * Engangslenken gir bare tilgang til denne filen, og appens token sendes aldri.
 *
 * Lukking: ‹ lagrer via Drive-siden (`skjoldLukk`), som sender `{skjold:"lukk"}` hit når lagringen er bekreftet.
 * Eldre Drive-servere uten dette: navigering bort fra redigeringen lukker skjermen.
 *
 * Lagringen (src/logikk/lagring.ts): «Lagre i Skjold Drive» i «…» (på som standard, huskes i Drive for hver fil). Av:
 * merket «Ikke lagret» / «Lagret» øverst, «Lagre» i «…», og et spørsmål før du lukker med endringer. En midlertidig
 * fil («Bare på denne enheten») lagres på enheten når du lukker, og slettes så på serveren.
 */
export default function Rediger() {
  const p=useLocalSearchParams<{id?:string;navn?:string}>();
  if (api.demo) return <DemoFil id={p.id || ''} navn={p.navn || ''} />;
  return <ServerRedigering />;
}
function ServerRedigering() {
  const p = useLocalSearchParams<{ url?: string; navn?: string; id?: string; storrelse?: string; midlertidig?: string }>();
  const inn = useSafeAreaInsets();
  const { width: bredde, height: høyde } = useWindowDimensions();
  const vis = useRef<ComponentRef<typeof WebView>>(null);
  const [laster, setLaster] = useState(true);
  const [feil, setFeil] = useState('');
  const lukket = useRef(false);
  const url = String(p.url ?? '');
  // Navnet kan endres i Fil-arket («Gi nytt navn»).
  const [filnavn, setFilnavn] = useState(String(p.navn ?? ''));
  const navn = filnavn;
  const id = String(p.id ?? '');
  const opphav = (() => { try { return new URL(url).origin; } catch { return ''; } })();
  const server = (() => { try { return new URL(api.serverUrl).origin; } catch { return opphav; } })();

  const slag = slagForRedigering(navn, VARIANT.slag);
  // iPhone-oppsettet: smale skjermer i Regneark og Presentasjon. iPad og Dokument beholder toppfeltet med «…»-menyen.
  const telefon = bredde < WIDE && telefonOppsett(slag);
  const bunn = useMemo(() => bunnKnapper(slag), [slag]);
  const format = useMemo(() => formatKnapper(slag), [slag]);
  const [r, send1] = useReducer(oppdater, START);
  const reserve = Platform.OS === 'ios' && !r.bro;
  // Uten bunnkapsel må blant annet Sett inn være tilgjengelig øverst.
  const telefonTopp = telefon && !reserve;
  const topp = useMemo(() => (telefonTopp ? toppKnapperTelefon(slag) : toppKnapper(slag)), [slag, telefonTopp]);
  const [tastatur, setTastatur] = useState(0);
  const [meny, setMeny] = useState<{ id: MenyId; fra: 'topp' | 'format' | 'stripe' | 'bunn'; knapp: string } | null>(null);
  // iPhone: Fil-arket, og arkfanene i stedet for verktøyene i kapselen nederst (Regneark).
  const [filArk, setFilArk] = useState(false);
  const [faner, setFaner] = useState(false);
  const [ark, setArk] = useState<ArkId | null>(null);
  const [søk, setSøk] = useState<string | null>(null);
  const [sist, setSist] = useState<Record<string, number>>({});
  const [lokalt, setLokalt] = useState<Record<string, boolean>>({});
  const [beskjed, setBeskjed] = useState({ tekst: '', n: 0 });
  const vis1 = (tekst: string) => setBeskjed((b) => ({ tekst, n: b.n + 1 }));
  // Menyer, ark og dialoger blir stående til de har animert ut (docs/bevegelse.md).
  const [visMeny, menyUt] = useBeholdt(meny, ut(VARIGHET.middels));
  const [visArk, arkUt] = useBeholdt(ark, ut(VARIGHET.lang));

  // ---------- lagringen ----------
  const [støtte, setStøtte] = useState(false); // Drive har «Lagre i Skjold Drive» av/på
  const [autolagre, setAutolagre] = useState(true);
  const [midlertidig, setMidlertidig] = useState(p.midlertidig === '1');
  const [ulagret, setUlagret] = useState(false);
  const [lagrer, setLagrer] = useState(false);
  const [dialog, setDialog] = useState<'lagre' | 'enhet' | null>(null);
  const [visDialog, dialogUt] = useBeholdt(dialog, ut(VARIGHET.middels));
  const [opptatt, setOpptatt] = useState(false);
  const etterLagring = useRef<((ok: boolean) => void) | null>(null);
  const etterKopi = useRef<((ok: boolean) => void) | null>(null);
  useEffect(() => {
    if (!id) return;
    void hentLagring(id).then((l) => {
      if (!l) return;
      setStøtte(true);
      setAutolagre(l.autolagre);
      setMidlertidig(l.midlertidig);
    });
  }, [id]);

  const lukk = () => {
    if (lukket.current) return;
    lukket.current = true;
    api.changed(); // filen er kanskje endret
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  // Lagre og lukk via siden (eller lukk selv om siden ikke svarer).
  const lagreOgLukk = () => {
    vis.current?.injectJavaScript(LUKK_SKRIPT);
    setTimeout(lukk, 9000); // reserve: motoren svarte ikke på lagringen
  };

  /** «Lagre»: skriv filen til Drive nå (også når autolagringen er av). `etter` får svaret. */
  const lagre = (etter?: (ok: boolean) => void) => {
    if (etterLagring.current) return;
    setLagrer(true);
    etterLagring.current = (ok) => {
      setLagrer(false);
      setUlagret((u) => oppdaterUlagret(u, { type: 'lagret-selv', ok }, autolagre));
      if (!etter) vis1(ok ? 'Lagret i Skjold Drive.' : 'Kunne ikke lagre. Prøv igjen.');
      etter?.(ok);
    };
    const denne = etterLagring.current;
    tilMotor(LAGRE);
    // Svarer ikke motoren, gir vi opp denne lagringen (men ikke en ny som er startet etterpå).
    setTimeout(() => { if (etterLagring.current === denne) { etterLagring.current = null; denne(false); } }, 20000);
  };

  /**
   * «Lagre en kopi på enheten» (og «Send en kopi» og «Eksporter» i Fil-arket): motoren lager filen (samme format som
   * filen, eller `format`), og du velger hvor den skal ligge eller hvem den skal til.
   */
  const lagreKopi = (etter?: (ok: boolean) => void, format?: string) => {
    if (!r.bro) { vis1('Motoren er for gammel til å lage en kopi. Oppdater Skjold Kontor.'); etter?.(false); return; }
    etterKopi.current = etter ?? null;
    vis1('Gjør klar filen …');
    tilMotor({ type: 'bro', handling: 'last-ned', verdier: { type: 'export', format: format ?? kopiFormat(navn, slag) } });
  };

  /** «Lagre en kopi» i Fil-arket: lagre endringene, og kopier så filen i samme mappe i Drive («Bok (kopi).xlsx»). */
  const lagreKopiIDrive = () => {
    if (!id) return;
    vis1('Lagrer en kopi …');
    lagre(async (ok) => {
      if (!ok) { vis1('Kunne ikke lagre. Prøv igjen.'); return; }
      try {
        const info = await api.client.info({ id });
        const mappe = info.path.slice(0, info.path.lastIndexOf('/'));
        const ny = await api.client.copy({ id }, `${mappe}/${kopiNavn(info.name || navn)}`);
        api.changed();
        vis1(`Kopien «${visningsnavn(ny.name, slag)}» ligger i Skjold Drive.`);
      } catch {
        vis1('Kunne ikke lagre en kopi. Finnes det allerede en kopi?');
      }
    });
  };

  /** «Gi nytt navn» i Fil-arket: samme filendelse, gjennom Drive. Svarer med en feilmelding, eller null. */
  const giNyttNavn = async (tekst: string): Promise<string | null> => {
    const nytt = nyttFilnavn(navn, tekst);
    if (!nytt) return 'Skriv et navn.';
    if (nytt === navn || !id) return null;
    try {
      const e = await api.client.rename({ id }, nytt);
      setFilnavn(e.name || nytt);
      api.changed();
      vis1(`Filen heter nå ${visningsnavn(e.name || nytt, slag)}.`);
      return null;
    } catch (x) {
      return x instanceof Error && x.message ? x.message : 'Kunne ikke gi filen nytt navn.';
    }
  };

  /** Lukk Fil-arket, og gjør det du valgte når arket er borte (delingsarket og motorens vinduer kan ikke ligge under). */
  const fraFilArk = (gjør: () => void) => {
    setFilArk(false);
    setTimeout(gjør, 450);
  };

  /** Ferdig (ikke mens du skriver) og tilbake på Android: lagre og lukk, eller spør først. */
  const avslutt = () => {
    const v = vedLukking({ støtte, autolagre, midlertidig, ulagret });
    if (v === 'spør-lagre') setDialog('lagre');
    else if (v === 'spør-enhet') setDialog('enhet');
    else if (støtte && !autolagre) lukk(); // autolagring av og ingenting nytt: Drive har det du lagret sist
    else lagreOgLukk();
  };

  const byttAutolagre = () => {
    const ny = !autolagre;
    setAutolagre(ny);
    vis1(ny ? 'Lagres fortløpende i Skjold Drive.' : 'Lagres bare når du trykker Lagre.');
    void settAutolagre(id, ny).then(() => {
      // På igjen med endringer som ikke er lagret: lagre dem nå.
      if (ny && ulagret) lagre(() => undefined);
    }).catch(() => { setAutolagre(!ny); vis1('Kunne ikke endre lagringen. Prøv igjen.'); });
  };

  // Midlertidig fil: lagre den på enheten (filen slik den er i Drive etter «Lagre»), og slett den så på serveren.
  const lagreMidlertidigPåEnheten = () => {
    setOpptatt(true);
    lagre(async (ok) => {
      try {
        if (!ok) { vis1('Kunne ikke lagre. Prøv igjen.'); return; }
        const lagret = await lagreFraDrive(id, navn);
        if (!lagret) return; // avbrutt: filen blir liggende, så du kan prøve igjen
        await slettMidlertidig(id).catch(() => undefined);
        setDialog(null);
        lukk();
      } catch {
        vis1('Kunne ikke lagre filen på enheten.');
      } finally {
        setOpptatt(false);
      }
    });
  };

  // Android: tilbakeknappen lukker en åpen meny først, så lagrer og lukker den.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (meny) { setMeny(null); return true; }
      if (ark) { setArk(null); return true; }
      if (søk !== null) { setSøk(null); return true; }
      if (dialog) { setDialog(null); return true; }
      avslutt();
      return true;
    });
    return () => sub.remove();
  }, [meny, ark, søk, dialog, støtte, autolagre, midlertidig, ulagret]);

  // Tastaturet: formatlinja står rett over det, og «Ferdig» lukker det.
  // iPad med maskinvaretastatur: bare snarveislinja (ca. 55–70 pt) synes, men rammen kan være like høy som hele
  // tastaturet og ligge nesten helt under skjermen. Derfor brukes delen som faktisk dekker vinduet (som i Musikk),
  // ellers ble det et tomt bånd mellom linja og formatlinja. Se docs/ipad-tastatur.md.
  useEffect(() => {
    const vis2 = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      const { height: h, screenY } = e.endCoordinates;
      setTastatur(Platform.OS === 'ios' && screenY > 0 ? Math.min(h, Math.max(0, Dimensions.get('window').height - screenY)) : h);
    });
    const skjul = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setTastatur(0));
    return () => { vis2.remove(); skjul.remove(); };
  }, []);

  // ---------- til motoren ----------
  const tilMotor = (h: Handling) => {
    const m = meldingFor(h);
    if (m) vis.current?.injectJavaScript(sendSkript(m));
  };

  // Snur du telefonen (bredt oppsett), viser motoren formellinja og arkfanene igjen.
  useEffect(() => {
    if (slag === 'regneark' && r.versjon >= 3) tilMotor({ type: 'bro', handling: 'linjer', verdier: { skjul: telefon } });
  }, [telefon]);

  // «Del»: arket med e-post (også til folk uten konto), rettighet og «Delt med» (app/del.tsx).
  const del = () => {
    if (!id) return;
    setMeny(null);
    router.push({ pathname: '/del', params: { id, navn: visningsnavn(navn, slag) } } as never);
  };

  // Arkene ligger der tastaturet var (som i skriveprogrammene på iPhone): tastaturet lukkes når et ark åpnes.
  const åpneArk = (a: ArkId) => {
    setMeny(null);
    setSøk(null);
    if (ark === a) { setArk(null); return; }
    if (tastatur > 0) ferdig();
    setArk(a);
  };

  const utfør = (h: Handling) => {
    if (h.type === 'meny') return;
    if (h.type === 'flere') { h.handlinger.forEach(utfør); return; }
    if (h.type === 'ark') { åpneArk(h.ark); return; }
    if (h.type === 'app') {
      if (h.handling === 'del') del();
      else if (h.handling === 'sok') { setMeny(null); setArk(null); setSøk((s) => (s === null ? '' : null)); }
      else if (h.handling === 'fil') { setMeny(null); setArk(null); if (tastatur > 0) ferdig(); setFilArk(true); }
      else if (h.handling === 'faner') { setMeny(null); setFaner((f) => !f); }
      else if (h.handling === 'autolagre') byttAutolagre();
      else if (h.handling === 'lagre') lagre();
      else if (h.handling === 'lokal') lagreKopi();
      else ferdig();
      return;
    }
    if (h.type === 'bro' && h.handling === 'last-ned') vis1(h.verdier?.type === 'print' ? 'Gjør klar utskriften …' : 'Gjør klar filen …');
    tilMotor(h);
  };

  const toppTrykk = (k: ToppKnapp) => {
    if (k.handling.type === 'meny') {
      const m = k.handling.meny;
      setMeny((nå) => (nå?.knapp === k.id ? null : { id: m, fra: 'topp', knapp: k.id }));
      return;
    }
    setMeny(null);
    if (k.handling.type !== 'ark') setArk(null);
    if (k.handling.type === 'bro' && !r.bro && k.reserve) utfør(k.reserve);
    else utfør(k.handling);
  };

  const formatTrykk = (k: FormatKnapp) => {
    if (k.syklus) {
      const n = nesteSteg(k.syklus, r.tilstander, sist[k.id] ?? 0);
      setSist({ ...sist, [k.id]: n.indeks });
      if (n.kommando) tilMotor({ type: 'uno', kommando: n.kommando });
      return;
    }
    if (k.handling?.type === 'meny') {
      const m = k.handling.meny;
      setMeny((nå) => (nå?.knapp === k.id ? null : { id: m, fra: 'format', knapp: k.id }));
      return;
    }
    if (k.handling) utfør(k.handling);
  };

  const valg = (v: Valg) => {
    setMeny(null);
    if (v.handling) utfør(v.handling);
    if (v.bryter === BRYTER_AUTOLAGRE) return; // tilstanden ligger i Drive (byttAutolagre)
    if (v.bryter) {
      const på = !bryterPå(v, r.tilstander, lokalt);
      setLokalt({ ...lokalt, [v.bryter]: på });
      if (v.beskjed) vis1((på ? v.beskjed[0] : v.beskjed[1]) ?? v.beskjed[0]);
    } else if (v.beskjed) vis1(v.beskjed[0]);
  };

  /** Kapselen nederst på iPhone: menyene glir ut over den, resten går som knappene i toppfeltet. */
  const bunnTrykk = (k: BunnKnapp) => {
    if (k.handling.type === 'meny') {
      const m = k.handling.meny;
      setMeny((nå) => (nå?.knapp === k.id ? null : { id: m, fra: 'bunn', knapp: k.id }));
      return;
    }
    setMeny(null);
    if (k.handling.type !== 'ark') setArk(null);
    if (k.reserve && !r.bro) utfør(k.reserve);
    else utfør(k.handling);
  };

  /** Notater og Kommentarer over lysbildestripa. Notater er en bryter; uten tilstand fra motoren husker appen den. */
  const panelTrykk = (h: Handling, bryter?: string) => {
    setMeny(null);
    // Kommentarlista er motorens (broen). Uten broen: menyen med ny kommentar og visningen.
    if (h.type === 'bro' && !r.bro) { setMeny({ id: 'kommentarer', fra: 'bunn', knapp: 'kommentarer' }); return; }
    utfør(h);
    if (bryter && r.tilstander[bryter] !== 'true' && r.tilstander[bryter] !== 'false') setLokalt({ ...lokalt, [bryter]: !lokalt[bryter] });
  };

  function ferdig() {
    tilMotor({ type: 'bro', handling: 'ferdig' });
    Keyboard.dismiss();
    setMeny(null);
  }

  // ---------- fra motoren ----------
  const fil = async (h: Extract<Hendelse, { type: 'fil' }>) => {
    const etter = etterKopi.current;
    etterKopi.current = null;
    // Eksport og «Lagre en kopi på enheten»: delingsarket på iPhone og iPad (Arkiver i Filer, iCloud, en mappe),
    // mappevelgeren på Android (Storage Access Framework), nedlasting på web.
    if (h.formål === 'export') {
      try {
        const ok = await hentOgLagre(h.url, filnavnFor(h, navn));
        if (ok) { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); if (Platform.OS !== 'ios') vis1('Lagret på enheten.'); }
        etter?.(ok);
      } catch {
        vis1('Kunne ikke lagre filen på enheten.');
        etter?.(false);
      }
      return;
    }
    if (Platform.OS === 'web') { void Linking.openURL(h.url); return; }
    try {
      const mål = new File(Paths.cache, filnavnFor(h, navn));
      const f = await File.downloadFileAsync(h.url, mål, { idempotent: true });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // Utskrift: iPhone og iPad: delingsarket (Skriv ut, Arkiver i Filer, send). Android: åpne i en annen app.
      if (Platform.OS === 'ios') await lagrePåEnheten(f, mål.name);
      else await File.preview(f);
    } catch {
      // Reserve: la nettleseren laste ned fila.
      void Linking.openURL(h.url).catch(() => vis1('Kunne ikke hente filen.'));
    }
  };

  const melding = (e: WebViewMessageEvent) => {
    for (const h of tolkMelding(e.nativeEvent.data)) {
      if (h.type === 'lukk') { lukk(); continue; }
      if (h.type === 'fil') { void fil(h); continue; }
      if (h.type === 'bro') {
        tilMotor({ type: 'bro', handling: 'folg', verdier: { kommandoer: fulgteKommandoer(slag) } });
        // Regneark på iPhone: appen viser formellinja og arkfanene selv (motoren med broen versjon 3 skjuler sine).
        if (slag === 'regneark' && h.versjon >= 3) tilMotor({ type: 'bro', handling: 'linjer', verdier: { skjul: telefon } });
        // Presentasjon: appen viser lysbildene selv (stripa), så motoren sender miniatyrene og skjuler sin egen liste.
        if (slag === 'presentasjon') tilMotor({ type: 'bro', handling: 'stripe' });
      }
      if (h.type === 'lagret' && etterLagring.current) {
        // Svar på appens egen «Lagre».
        const f = etterLagring.current;
        etterLagring.current = null;
        f(h.ok);
      } else if (h.type === 'lagret' && !h.ok) vis1('Kunne ikke lagre. Prøver igjen.');
      if (h.type === 'endret') setUlagret((u) => oppdaterUlagret(u, h, autolagre));
      if (h.type === 'avsluttet') setFeil('Økten i Skjold Kontor er avsluttet. Åpne filen på nytt for å fortsette.');
      send1(h);
    }
  };

  // Hovedrammen skal bli på redigeringen. Går den til Drive (mappa) eller en annen side, lukker vi og åpner eksterne
  // lenker i nettleseren. Rammer inne i siden (motoren) får laste som vanlig.
  const navigering = (q: ShouldStartLoadRequest & { mainDocumentURL?: string }) => {
    if (q.isTopFrame === false) return true;
    if (Platform.OS === 'ios' && q.mainDocumentURL && q.mainDocumentURL !== q.url) return true;
    let mål: URL;
    try { mål = new URL(q.url); } catch { return true; }
    if (mål.protocol === 'about:' || mål.protocol === 'blob:' || mål.protocol === 'data:') return true;
    if (mål.origin === opphav || mål.origin === server) {
      if (/^\/(kontor|api\/kontor|s\/[^/]+\/kontor)/.test(mål.pathname) || q.url === url) return true;
      lukk(); // tilbake til Drive: vi er en app, så gå tilbake hit i stedet
      return false;
    }
    void Linking.openURL(q.url);
    return false;
  };

  if (!url) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}>
        <T size={15} color={colors.dim}>Fant ikke filen.</T>
        <Pressable onPress={lukk}><T size={15} weight="semibold" color={colors.accent}>Tilbake</T></Pressable>
      </View>
    );
  }

  const bred = bredde >= WIDE;
  const skriver = tastatur > 0;
  const enRad = toppfeltEnRad(bredde, bred);
  const toppKant = inn.top + toppfeltHøyde(enRad);
  const menyBredde = Math.min(bred ? 340 : 316, bredde - 24);
  // Dokumentets vanlige lastemelding er nok for Skjolds grunnverktøy.
  // Ekstra ark- og lysbildelinjer krever fortsatt den utvidede broen.
  const enkelTopp = reserve && !r.lastet && søk === null;
  const synligTopp = enkelTopp ? inn.top + 48 : toppKant;
  const tomt = Platform.OS === 'android' || (reserve && !skriver) ? inn.bottom : 0;
  // iOS: tastaturet ligger over skjermen, så linja løftes like høyt. Android: vinduet krymper selv (adjustResize).
  const formatBunn = 8 + (Platform.OS === 'ios' ? (skriver ? tastatur : inn.bottom) : (skriver ? 0 : inn.bottom));
  const løft = Platform.OS === 'ios' ? tastatur : 0;
  // Regneark: innholdsfeltet står over formatlinja mens du skriver (på iPhone med ny motor: formellinja). Presentasjon:
  // stripa når du ikke skriver.
  const egneLinjer = telefon && slag === 'regneark' && r.versjon >= 3;
  const innholdsfelt = slag === 'regneark' && !egneLinjer;
  const overFormat = formatBunn + FORMATLINJE_HØYDE + 8 + (slag === 'regneark' ? INNHOLDSFELT_HØYDE + 8 : 0);
  const stripe = !reserve && !telefon && slag === 'presentasjon' && !skriver && søk === null && r.lastet && !feil;
  // iPhone: området nederst (lysbildene eller formellinja, og kapselen) står under dokumentet, ikke over det, så
  // lysbildet og rutenettet får plassen over. Kapselen flyter like over hjemlinja.
  const bunnPad = Platform.OS === 'ios' ? Math.max(inn.bottom - 12, 10) : 10;
  const visBunn = !reserve && telefon && !skriver && !feil;
  const bunnHøyde = !visBunn ? 0
    : BUNNKAPSEL_HØYDE + 8 + bunnPad + (slag === 'presentasjon' ? LYSBILDEPANEL_HØYDE : egneLinjer ? FORMELLINJE_HØYDE : 0);
  const mørkPresentasjon = telefon && slag === 'presentasjon' && currentScheme() === 'dark';
  // iPhone: stripa står like lavt som på bildene, men over hjemlinja (den ligger i de nederste ca. 13 punktene, mens
  // safe area sier 34). Knappene nederst i stripa blir da ikke liggende i sveipeområdet. Android: over navigasjonen.
  const stripeKant = Platform.OS === 'ios' ? Math.max(inn.bottom - 20, 0) : 0;
  // Arkene flyter 8 punkter fra bunnen, som arkene i iOS 26 (og som på bildene). Innholdet har 18 i luft under seg,
  // så det står over hjemlinja. Android: over navigasjonslinja.
  const arkBunn = Platform.OS === 'ios' ? 8 + tastatur : Math.max(inn.bottom, 8);
  const stripeUnder = stripe && !bred ? STRIPE_HØYDE + stripeKant : 0;
  const miniatyr = id && api.serverUrl ? { uri: api.client.thumbUrl({ id }, 256), headers: api.client.authHeaders } : null;

  const søkefelt = søk === null ? null : {
    tekst: søk,
    plassholder: søkEtikett(slag),
    onEndre: setSøk,
    onSøk: (bakover: boolean) => { if (søk) tilMotor(søkHandling(søk, bakover)); },
    onLukk: () => { setSøk(null); Keyboard.dismiss(); },
  };
  const åpenTopp = meny?.fra === 'topp' ? meny.knapp : ark === 'lysbilde' ? 'format' : ark;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: inn.top, paddingBottom: tomt }}>
      {/* Presentasjon på iPhone: mørk, svakt gradert bakgrunn rundt lysbildet. */}
      {mørkPresentasjon ? <LinearGradient colors={['#1f1f1f', '#0b0b0b']} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} pointerEvents="none" /> : null}
      <StatusBar style={currentScheme() === 'dark' ? 'light' : 'dark'} />
      {enkelTopp ? (
        <View style={{ height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, backgroundColor: colors.card }}>
          <KapselKnapp ikon={skriver ? 'ferdig' : 'tilbake'} etikett={skriver ? 'Lukk tastaturet' : 'Tilbake'}
            onPress={skriver ? ferdig : avslutt} />
          <T size={16} weight="semibold" accessibilityRole="header" numberOfLines={1} style={{ flex: 1, textAlign: 'center' }}>
            {visningsnavn(navn, slag)}
          </T>
          <KapselKnapp ikon="mer" etikett="Fil og flere valg" onPress={() => {
            if (telefon) utfør({ type: 'app', handling: 'fil' });
            else setMeny({ id: 'mer', fra: 'topp', knapp: 'mer' });
          }} />
        </View>
      ) : telefonTopp && søk === null ? (
        <ToppfeltTelefon slag={slag === 'presentasjon' ? 'presentasjon' : 'regneark'} knapper={topp} tilstander={r.tilstander} skriver={skriver}
          navn={visningsnavn(navn, slag)} onFerdig={ferdig} onTilbake={avslutt} onKnapp={toppTrykk} åpen={åpenTopp} enRad={enRad}
          onFil={() => utfør({ type: 'app', handling: 'fil' })} />
      ) : (
      <Toppfelt knapper={topp} tilstander={r.tilstander} skriver={skriver && søk === null} navn={visningsnavn(navn, slag)} enRad={enRad}
        onFerdig={ferdig} onTilbake={avslutt} onKnapp={toppTrykk} åpen={åpenTopp} søk={søkefelt} />
      )}
      <View style={{ flex: 1, flexDirection: 'row' }}>
      {stripe && bred ? (
        <Lysbildestripe loddrett deler={r.deler} miniatyrer={r.miniatyrer} bunnKant={stripeKant}
          onGå={(nr) => tilMotor(gåTilHandling(nr))} onNy={() => tilMotor({ type: 'uno', kommando: '.uno:InsertPage' })}
          onMeny={() => setMeny((nå) => (nå?.fra === 'stripe' ? null : { id: 'lysbilde-valg', fra: 'stripe', knapp: 'stripe' }))} />
      ) : null}
      <WebView
        ref={vis}
        source={{ uri: url }}
        style={{ flex: 1, backgroundColor: mørkPresentasjon ? 'transparent' : colors.bg }}
        containerStyle={{ backgroundColor: mørkPresentasjon ? 'transparent' : colors.bg }}
        originWhitelist={['https://*', 'http://*', 'about:*', 'blob:*', 'data:*']}
        onShouldStartLoadWithRequest={navigering}
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly={Platform.OS !== 'ios'}
        injectedJavaScriptBeforeContentLoaded={Platform.OS === 'ios' ? skriptForRammer(broSkript(), toner[slag]) : broSkript()}
        // Gjenta kun visningsdelen ved ferdig lasting hvis rammen ble navngitt sent.
        injectedJavaScriptForMainFrameOnly={Platform.OS !== 'ios'}
        injectedJavaScript={Platform.OS === 'ios' ? skriptForRammer('', toner[slag]) : undefined}
        onMessage={melding}
        onLoadEnd={() => setLaster(false)}
        onError={(e: WebViewErrorEvent) => { setLaster(false); setFeil(e.nativeEvent.description || 'Kunne ikke åpne redigeringen.'); }}
        onHttpError={(e: WebViewHttpErrorEvent) => { if (e.nativeEvent.statusCode >= 400) setFeil(`Serveren svarte ${e.nativeEvent.statusCode}. Lenken varer i to minutter – prøv å åpne filen på nytt.`); }}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        allowsInlineMediaPlayback
        allowsBackForwardNavigationGestures={false}
        keyboardDisplayRequiresUserAction={false}
        // Formatlinja vår står over tastaturet, så systemets linje (‹ › Ferdig) trengs ikke.
        hideKeyboardAccessoryView
        // iOS: siden skal fylle WebView-en helt, uten innrykk fra safe area (hvitt ark helt ned, som på bildene), og
        // uten systemets forhåndsvisning av lenker eller oppdagede telefonnumre og adresser.
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        allowsLinkPreview={false}
        dataDetectorTypes="none"
        setSupportMultipleWindows={false}
        allowFileAccess={false}
        mediaPlaybackRequiresUserAction
        pullToRefreshEnabled={false}
        bounces={false}
        overScrollMode="never"
        textZoom={100}
        applicationNameForUserAgent={`SkjoldKontorApp/${VARIANT.id}`}
        forceDarkOn={false}
      />
      </View>
      {stripe && !bred ? (
        <Lysbildestripe loddrett={false} deler={r.deler} miniatyrer={r.miniatyrer} bunnKant={stripeKant}
          onGå={(nr) => tilMotor(gåTilHandling(nr))} onNy={() => tilMotor({ type: 'uno', kommando: '.uno:InsertPage' })}
          onMeny={() => setMeny((nå) => (nå?.fra === 'stripe' ? null : { id: 'lysbilde-valg', fra: 'stripe', knapp: 'stripe' }))} />
      ) : null}
      {/* Regneark på iPhone: formellinja over kapselen, og over formatlinja mens du skriver (samme felt, så det beholder
          fokus når tastaturet kommer). */}
      {egneLinjer && søk === null && !feil ? (
        <View pointerEvents="box-none" style={skriver
          ? { position: 'absolute', left: 8, right: 8, bottom: formatBunn + FORMATLINJE_HØYDE + 8, borderRadius: 24, backgroundColor: colors.card2, display: ark ? 'none' : 'flex' }
          : null}>
          <Formellinje celle={r.celle} onSend={(t) => tilMotor(innholdHandling(t))} />
        </View>
      ) : null}
      {visBunn ? (
        <View>
          {slag === 'presentasjon' ? (
            <LysbildepanelTelefon deler={r.deler} miniatyrer={r.miniatyrer} tilstander={r.tilstander} lokalt={lokalt}
              onGå={(nr) => tilMotor(gåTilHandling(nr))} onNy={() => tilMotor({ type: 'uno', kommando: '.uno:InsertPage' })}
              onMeny={() => setMeny({ id: 'lysbilde-valg', fra: 'bunn', knapp: 'stripe' })} onHandling={panelTrykk} />
          ) : null}
          {/* Presentasjon: kapselen flyter over den samme svarte flaten som stripa. */}
          <View style={{ paddingTop: 8, paddingBottom: bunnPad, paddingHorizontal: 18, backgroundColor: mørkPresentasjon ? '#000000' : slag === 'presentasjon' ? colors.card2 : 'transparent' }}>
            <Bunnkapsel knapper={bunn} tilstander={r.tilstander} evne={{ bro: r.bro, mobil: r.mobil }} deler={r.deler} faner={faner}
              maksBredde={bredde - 36} åpen={meny?.fra === 'bunn' ? meny.knapp : ark} onKnapp={bunnTrykk} onDempet={vis1}
              onGåTil={(nr) => tilMotor(gåTilHandling(nr))}
              onNyttArk={() => tilMotor(r.bro ? { type: 'bro', handling: 'side', verdier: { gjør: 'ny' } } : { type: 'uno', kommando: '.uno:Insert' })}
              onArkValg={() => åpneArk('arkfaner')} />
          </View>
        </View>
      ) : null}
      {/* Venter og feil ligger under formatlinja, arkene og menyene. */}
      {/* Ventingen toner bort når dokumentet er lastet, i stedet for å forsvinne brått. */}
      <Toning vis={laster && !feil} pointerEvents="none" varighet={VARIGHET.lang}
        style={{ position: 'absolute', left: 0, right: 0, top: synligTopp, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: colors.bg }}>
        <ActivityIndicator color={VARIANT.farge} />
        <T size={14} color={colors.dim} numberOfLines={1} style={{ maxWidth: '80%' }}>Åpner {navn || 'filen'} …</T>
      </Toning>
      {feil ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: synligTopp, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 28, backgroundColor: colors.bg }}>
          <Ikon navn="info" size={28} color={colors.danger} />
          <T size={15} color={colors.text} style={{ textAlign: 'center', lineHeight: 22 }}>{feil}</T>
          <Pressable onPress={lukk} accessibilityRole="button" style={(s) => [{ height: 46, paddingHorizontal: 22, borderRadius: 23, backgroundColor: colors.pill, alignItems: 'center', justifyContent: 'center' }, s.pressed && { opacity: 0.8 }]}>
            <T size={15} weight="semibold" color={colors.onPill}>Tilbake</T>
          </Pressable>
        </View>
      ) : null}
      {/* Formatlinja toner inn og glir litt opp når du begynner å skrive. */}
      <Toning vis={skriver && søk === null && !ark && r.lastet && !feil} løft={8} style={{ position: 'absolute', left: 8, right: 8, bottom: formatBunn }}>
          {innholdsfelt ? (
            <View style={{ marginBottom: 8 }}>
              <Innholdsfelt celle={r.celle} maksBredde={Math.min(bredde - 16, 640)} onSend={(t) => tilMotor(innholdHandling(t))} />
            </View>
          ) : null}
          <Formatlinje knapper={format} tilstander={r.tilstander} sist={sist} onKnapp={formatTrykk} maksBredde={bredde - 16} />
      </Toning>
      {visMeny ? (
        <Meny
          key={`${visMeny.knapp}-${visMeny.id}`}
          slag={slag}
          start={visMeny.id}
          evne={{ bro: r.bro, mobil: r.mobil, lagring: støtte && !midlertidig }}
          tilstander={r.tilstander}
          lokalt={{ ...lokalt, [BRYTER_AUTOLAGRE]: autolagre }}
          zoom={r.zoom}
          bredde={menyBredde}
          plass={visMeny.fra === 'topp' ? { topp: synligTopp - 2, høyre: 12 }
            : visMeny.fra === 'bunn' ? { bunn: tomt + bunnHøyde + 4, høyre: 12 }
            : visMeny.fra === 'stripe' ? (bred ? { topp: synligTopp + 8, venstre: 180 } : { bunn: tomt + STRIPE_HØYDE + stripeKant + 4, venstre: 12 })
            : { bunn: overFormat, høyre: 12 }}
          maksHøyde={visMeny.fra === 'topp' ? høyde - synligTopp - Math.max(løft, inn.bottom) - 16
            : visMeny.fra === 'bunn' ? høyde - synligTopp - bunnHøyde - 24
            : visMeny.fra === 'stripe' ? høyde - synligTopp - stripeUnder - 24
            : høyde - synligTopp - overFormat - 16}
          hode={visMeny.id === 'mer' ? { navn: visningsnavn(navn, slag), undertittel: undertittel(slag, Number(p.storrelse) || null), miniatyr, onDel: id ? del : undefined } : undefined}
          onValg={valg}
          onZoom={(retning) => tilMotor({ type: 'bro', handling: 'zoom', verdier: { retning } })}
          lukker={menyUt}
          onLukk={() => setMeny(null)}
        />
      ) : null}
      {visArk ? (
        <Ark
          key={visArk}
          id={visArk}
          slag={slag}
          deler={r.deler}
          tilstander={r.tilstander}
          evne={{ bro: r.bro, mobil: r.mobil }}
          bunn={arkBunn}
          maksHøyde={Math.min(høyde * 0.62, høyde - synligTopp - arkBunn - 24)}
          onHandling={(h) => utfør(h)}
          onFlere={() => { setArk(null); tilMotor({ type: 'bro', handling: 'format' }); }}
          lukker={arkUt}
          onLukk={() => setArk(null)}
        />
      ) : null}
      {r.lastet && !feil && søk === null && !meny ? (
        <Lagremerke status={lagrestatus({ støtte, autolagre, midlertidig, ulagret, lagrer })} topp={synligTopp + 6}
          onTrykk={() => (midlertidig ? setDialog('enhet') : lagre())} />
      ) : null}
      <Beskjed tekst={beskjed.tekst} nøkkel={beskjed.n} topp={synligTopp + 6} />
      {telefon ? (
        <FilArk åpen={filArk} slag={slag} navn={navn} onLukk={() => setFilArk(false)}
          valg={{
            autolagre: støtte && !midlertidig ? autolagre : null,
            onAutolagre: byttAutolagre,
            midlertidig,
            bro: r.bro,
            drive: Boolean(id),
            onLagreKopi: () => fraFilArk(lagreKopiIDrive),
            onEksport: (format) => fraFilArk(() => lagreKopi(undefined, format)),
            onSkrivUt: () => fraFilArk(() => utfør({ type: 'bro', handling: 'last-ned', verdier: { type: 'print' } })),
            onNyttNavn: giNyttNavn,
            onEgenskaper: () => fraFilArk(() => tilMotor(EGENSKAPER)),
            onFlere: () => fraFilArk(() => setMeny({ id: 'mer', fra: 'topp', knapp: 'mer' })),
          }} />
      ) : null}
      {visDialog === 'lagre' ? (
        <Valgdialog lukker={dialogUt} tittel="Lagre endringene?" opptatt={opptatt}
          tekst={`«Lagre i Skjold Drive» er av, og du har endringer i ${visningsnavn(navn, slag)} som ikke er lagret.`}
          onAvbryt={() => setDialog(null)}
          valg={[
            { tittel: 'Lagre', hoved: true, onPress: () => { setOpptatt(true); lagre((ok) => { setOpptatt(false); if (ok) { setDialog(null); lukk(); } else vis1('Kunne ikke lagre. Prøv igjen.'); }); } },
            { tittel: 'Ikke lagre', fare: true, onPress: () => { setDialog(null); lukk(); } },
          ]} />
      ) : null}
      {visDialog === 'enhet' ? (
        <Valgdialog lukker={dialogUt} tittel="Lagre på enheten?" opptatt={opptatt}
          tekst={'Filen ligger bare midlertidig på serveren mens du redigerer. Lagre den på enheten, så slettes den der. Lagrer du ikke, slettes den om sju dager.'}
          onAvbryt={() => setDialog(null)}
          valg={[
            { tittel: 'Lagre på enheten', hoved: true, onPress: lagreMidlertidigPåEnheten },
            { tittel: 'Behold i Skjold Drive', onPress: () => { setOpptatt(true); void beholdIDrive(id).then(() => { setMidlertidig(false); setDialog(null); lagreOgLukk(); }).catch(() => vis1('Kunne ikke flytte filen.')).finally(() => setOpptatt(false)); } },
            { tittel: 'Slett uten å lagre', fare: true, onPress: () => { setDialog(null); lukk(); void slettMidlertidig(id).catch(() => undefined); } },
          ]} />
      ) : null}
    </View>
  );
}
