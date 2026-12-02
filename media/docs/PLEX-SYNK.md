# Plex-synk

Skjold Media kan holde visningsstatusen lik i Plex og Skjold – begge veier. Det som synkes per film og episode:

- **sett / ikke sett**
- **hvor langt du har kommet** (Plex `viewOffset` ↔ Jellyfin `PlaybackPositionTicks`)
- **sist sett** (Plex `lastViewedAt` ↔ Jellyfin `LastPlayedDate`)
- **antall visninger** (Jellyfin får antallet; Plex får én ny avspilling når du har sett noe på nytt i Skjold)

Synken krever Jellyfin-motoren, som eier visningsstatusen i Skjold. Plex-logoen og Plex' grafikk brukes ikke.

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
Profiler som ikke er koblet, synkes ikke.

## Når synkes det?

- Full synk første gang en bruker kobles til, og hver 6. time (fanger «ikke sett» i Plex, som ikke gir nytt tidsstempel).
- Ellers hvert 10. minutt, bare det som er endret siden sist (Plex `lastViewedAt>>=`, Jellyfin `minDateLastSavedForUser`).
- Med en gang når en avspilling stopper i Skjold, eller noen markerer noe som sett / ikke sett.
- **Synk nå**-knappen.
- Valgfritt med Plex Pass: legg **webhook-adressen** fra siden inn under Webhooks i Plex. Da kommer «sett», «stopp» og
  «pause» i Plex til Skjold med en gang.

## Matching

Filmer: IMDb → TMDB → TVDB → fil-sti. Episoder: episodens egne ID-er → serie-ID + sesong og episode → fil-sti.
Plex' `Guid`-liste (`includeGuids=1`) og gamle agenter (`com.plexapp.agents.thetvdb://<serie>/<s>/<e>`) leses begge.
Fil-stien sammenlignes først helt, så på de to siste leddene (mappe/fil), fordi Plex og Jellyfin ofte ser filene under
ulike mapper i hver sin container. Koblingene lagres i tabellen `plex_links`. Det som bare finnes i Plex, hoppes over.

## Konflikter og retning

Skjold husker siste synkede tilstand for hvert element, per bruker og side (`plex_state`). Bare det som faktisk har endret
seg siden sist, sendes – så det Skjold selv skrev, sendes aldri tilbake (ingen ping-pong). Har noe endret seg begge steder,
vinner det nyeste tidsstempelet. Fremdrift innenfor 10 sekunder regnes som lik.

**Retning:** «Begge veier» (standard), «Bare fra Plex» eller «Bare til Plex». En endring som retningen stopper, blir liggende
og sendes hvis retningen senere tillater det.

## Logg og feil

Siden viser siste kjøring, de siste 20 endringene («Breaking Bad S01E03 – sett (fra Plex)») og siste feil med norsk
forklaring, f.eks. «Plex-serveren avviste tokenet – logg inn med Plex på nytt» eller «Fikk ikke kontakt med Plex-serveren
på http://192.168.1.20:32400 – ingen svarer på den porten».

## Personvern

Tokenet og webhook-nøkkelen ligger i serverens database (som de andre hemmelighetene) og sendes aldri ut av `GET`-kall.
Tokenet sendes til Plex som `X-Plex-Token`-overskrift, aldri i adressen. **Koble fra** glemmer alt dette.

API: se «Plex-synk» i [API.md](API.md). Kode: `server/src/plex/`, `server/src/routes/plex.ts`,
`web/src/pages/settings/PlexSyncPage.tsx`. Tester: `server/test/plex-sync.test.ts` (falsk Plex og falsk Jellyfin).
