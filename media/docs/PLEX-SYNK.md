# Plex-synk

Skjold Media kan holde visningsstatusen lik i Plex og Skjold – begge veier. Det som synkes per film og episode:

- **sett / ikke sett**
- **hvor langt du har kommet** (Plex `viewOffset` ↔ Jellyfin `PlaybackPositionTicks`)
- **sist sett** (Plex `lastViewedAt` ↔ Jellyfin `LastPlayedDate`)
- **antall visninger** (Jellyfin får antallet; Plex får én ny avspilling når du har sett noe på nytt i Skjold)

Plex-synk fungerer med begge motorene. Skjolds egen motor lagrer historikk i Skjold. Med Jellyfin som motor brukes motorens interne bruker for hver Skjold-profil.

## Skjolds egen motor og separat Jellyfin-server

Åpne **Innstillinger › Server › Tillegg › Plex- og Jellyfin-synk** i nettklienten som administrator. Velg én eller begge tjenestene.

1. For Jellyfin oppretter du en egen API-nøkkel i Jellyfins kontrollpanel. Oppgi serveradressen og nøkkelen i Skjold og trykk **Hent brukere**. Bruk HTTPS over usikre nett.
2. Velg Skjold-profil og tilhørende Jellyfin-bruker. Kontroller begge navn før du velger **Koble til og synk**. Første kjøring skriver til begge bibliotekene og kan ta tid. API-nøkkelen lagres i serverdatabasen. Beskytt også sikkerhetskopiene.
3. For Plex følger du oppsettet under. Koble samme Skjold-profil og velg **Begge veier** og **Synk automatisk**.
4. Sjekk antallet koblede titler før du prøver en film eller episode. Start med en tittel du har på alle serverne. Sett på pause etter minst 30 sekunder og åpne Hjem. Skjolds rad følger også innstillingene for alder og antall titler.

Jellyfin synker separat ved tilkobling, etter oppstart, hvert tiende minutt og med **Synk nå**. Hjem sjekker inntil 30 nylige stoppunkter fra Jellyfin og 30 lokale. Pause, stopp og endret settstatus utløser oppdatering for matchede titler. En endring som kommer fra én server, kan sendes videre til den andre via Skjold. Ingen mediefiler kopieres. Begge tjenester bruker samme regler for matching og konflikter per par. Unngå samtidig avspilling av samme episode på flere servere.

**Koble fra** sletter kobling, lagret nøkkel og sammenligningsdata for profilen i Skjold. Allerede overført historikk beholdes. Tilbakekall nøkkelen i Jellyfin hvis den ikke lenger skal brukes. Bytte til Jellyfin som motor setter den eksterne Jellyfin-synken på pause. Ved motorbytte matches Plex-titlene på nytt.

## Fortsett fra en annen spiller

Koble riktig Plex-bruker til hver Skjold-profil, slå på **Synk automatisk** og velg **Begge veier**. Vent til første matching er ferdig. Sett en episode på pause i Plex og åpne **Hjem › Fortsett å se** i Skjold. Når webfanen med Hjem får fokus igjen, hentes raden på nytt.

Hjem sjekker opptil 20 titler fra Plex og 20 tidligere stoppunkter per profil, inkludert episoder som kan ha blitt ferdigspilt. Bare allerede koblede titler sjekkes. Hjem venter opptil 900 ms. Hvis Plex bruker lengre tid, åpne Hjem på nytt etter noen sekunder. Samtidige forespørsler deler sjekken. Det er minst fem sekunder mellom oppstarter og 30 sekunders ventetid ved tilkoblingsfeil.

Et nytt stoppunkt over ti sekunder kan gjelde en tidligere sett episode. Ved pause i en aktiv Skjold-økt sendes en endring etter bekreftet fremdrift i Jellyfin hvis tittelen fortsatt er underveis og retningen tillater eksport. Gjentatte meldinger om samme pause sender ingen ny hendelse. Vanlig periodisk synk og webhooks fortsetter som før.

## Koble til

1. Gå til **Innstillinger › Server › Tillegg › Plex-synk**.
2. Skriv inn adressen til Plex-serveren, f.eks. `http://192.168.1.20:32400`, og trykk **Lagre**.
3. Trykk **Logg inn med Plex**. Plex åpnes i en ny fane; logg inn der. Skjold henter tokenet selv (PIN-innlogging mot
   plex.tv) og lagrer det på serveren. Det sendes aldri tilbake til nettleseren.
   - Reserve: **Lim inn token manuelt** (X-Plex-Token).
   - **Finn servere** viser serverne på kontoen, med lokale adresser først.
4. **Test tilkobling** sjekker adressen og tokenet.

Første synk starter av seg selv og matcher hele biblioteket. Fremdriften står under **Synk**:
«Matchet 1 234 av 1 300 · 12 endret i Plex · 40 endret i Skjold».

## Brukere

Hver Skjold-bruker eller profil kan kobles til én Plex-bruker. Standard er den første administratoren ↔ Plex-hovedkontoen.
Plex Home-brukere kan også velges; har de PIN-kode, spør Skjold om den én gang for å hente brukerens token (PIN-en lagres ikke).
Hver Plex Home-bruker får sin egen klient-ID mot plex.tv (Plex har én aktiv bruker per enhet, så et felles ID ville gjort
at bare den sist koblede brukeren virket). Avviser Plex-serveren tokenet til en Home-bruker, henter Skjold et nytt fra
ressurslisten (eller bytter til brukeren på nytt når den ikke har PIN) og prøver igjen. Går ikke det, står det i loggen
hvilken bruker som må velges på nytt, og de andre brukerne synkes som vanlig.
Profiler som ikke er koblet, synkes ikke. En Plex Home-bruker bruker aldri hovedkontoens token: mangler profilen sitt eget
(f.eks. etter at Plex-serveren fikk ny maskin-ID), hentes et nytt, ellers står det i loggen at brukeren må velges på nytt.

## Når synkes det?

- Full synk første gang en bruker kobles til, og hver 6. time (fanger «ikke sett» i Plex, som ikke gir nytt tidsstempel).
- Ellers hvert 10. minutt, bare det som er endret siden sist: i Plex det som er sett siden sist (`lastViewedAt>>=` for
  filmer, `episode.lastViewedAt>>=` for episoder) pluss alt i Plex' egen «Fortsett å se» (påbegynte kommer da med selv
  uten ny dato), og i Skjold det som er sett eller spilt siden sist (sortert på «sist sett»).
- En profil som kobles mens en synk pågår, synkes rett etter (full synk), ikke først ved neste faste kjøring.
- Med en gang når en avspilling stopper i Skjold, eller noen markerer noe som sett / ikke sett.
- **Synk nå**-knappen.
- Valgfritt med Plex Pass: legg **webhook-adressen** fra siden inn under Webhooks i Plex. Da kommer «sett», «stopp» og
  «pause» i Plex til Skjold med en gang.

## Matching

Filmer: IMDb → TMDB → TVDB → fil-sti. Episoder: episodens egne ID-er → serie-ID + sesong og episode → fil-sti.
Plex' `Guid`-liste (`includeGuids=1`) og gamle agenter (`com.plexapp.agents.thetvdb://<serie>/<s>/<e>`) leses begge.
Fil-stien sammenlignes først helt, så på de to siste leddene (mappe/fil), fordi Plex og Jellyfin ofte ser filene under
ulike mapper i hver sin container. Koblingene lagres i tabellen `plex_links`. Det som bare finnes i Plex, hoppes over.
Har Jellyfin både en episode med fil og en «manglende» episode uten fil (fra metadata) med samme ID eller SxE, får
episoden med fil visningsstatusen – den uten fil kan ikke spilles og står aldri i «Fortsett å se».

## Konflikter og retning

Skjold husker siste synkede tilstand for hvert element, per bruker og side (`plex_state`). Bare det som faktisk har endret
seg siden sist, sendes – så det Skjold selv skrev, sendes aldri tilbake (ingen ping-pong). Har noe endret seg begge steder,
vinner det nyeste tidsstempelet. Fremdrift innenfor 10 sekunder regnes som lik.

Er sidene like (sett / fremdrift), men Skjold mangler «sist sett» eller har en eldre dato enn Plex, får Skjold datoen fra
Plex. Jellyfin tar bare med serier der en episode har «sist sett» i «Neste episode», og sorterer «Fortsett å se» etter den.

Det som skrives til Skjold, leses tilbake før tilstanden huskes. Tok Jellyfin ikke imot endringen, står det som en feil i
loggen, og elementet prøves igjen ved neste synk (før ble det husket som synket og aldri prøvd igjen).

**Retning:** «Begge veier» (standard), «Bare fra Plex» eller «Bare til Plex». En endring som retningen stopper, blir liggende
og sendes hvis retningen senere tillater det.

## Logg og feil

Siden viser siste kjøring, de siste 20 endringene («Breaking Bad S01E03 – sett (fra Plex)») og siste feil med norsk
forklaring, f.eks. «Plex-serveren avviste tokenet – logg inn med Plex på nytt» eller «Fikk ikke kontakt med Plex-serveren
på http://192.168.1.20:32400 – ingen svarer på den porten».

## Feilsøking: «Sammenlign med Plex»

Seksjonen **Sammenlign med Plex** på siden viser det Plex selv har i «Fortsett å se» for Plex-brukeren til en profil
(velg profilen i listen): påbegynte filmer og episoder og neste episode, de 30 nyeste. For hvert element:

- **Plex:** sett / fremdrift (mm:ss av lengden) / sist sett.
- **Match:** hvordan det er koblet (IMDb, TMDB, TVDB, serie + SxE eller fil-sti), eller **hvorfor ikke**: hvilke ID-er og
  hvilken fil-sti som ble prøvd uten treff i Skjold-biblioteket, eller at Plex mangler ID-er («Fiks match» i Plex).
- **Skjold:** tilstanden for profilen, «sist sett», og om elementet står i «Fortsett å se» / «Neste episode» i Skjold.
  Hvis ikke, står det hvorfor (f.eks. eldre enn ukene i «Fortsett å se»-regelen, eller at forrige episode mangler «sist sett»).
- **Status:** «Likt», «Venter på synk» (Plex vinner ved neste synk), «Ikke matchet» eller «Plex vinner ikke fordi …»
  (retningen, Skjold er nyere, bare Skjold er endret, eller ingen av sidene er endret siden forrige synk).

**Synk dette** synker ett element med en gang (og glemmer det som er husket når det sitter fast). **Synk alt på nytt
(full)** glemmer alt som er husket for profilen og sammenligner hele biblioteket som første gang: nyeste «sist sett» vinner.

## Personvern

Tokenet og webhook-nøkkelen ligger i serverens database (som de andre hemmelighetene) og sendes aldri ut av `GET`-kall.
Tokenet sendes til Plex som `X-Plex-Token`-overskrift, aldri i adressen. **Koble fra** glemmer alt dette.

API: se «Plex-synk» i [API.md](API.md). Kode: `server/src/plex/` (diagnosen i `compare.ts`), `server/src/routes/plex.ts`,
`web/src/pages/settings/PlexSyncPage.tsx`. Tester: `server/test/plex-sync.test.ts` (falsk Plex og falsk Jellyfin).
