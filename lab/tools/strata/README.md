# Strata på en separat Mac

Denne valgfrie adapteren lar Skjoldlab bruke en lokal Qwen3.8 Flash Next Q2_0 i Strata. Den hører hjemme på Macen. Skjoldlab-serveren kan kjøre på en annen maskin. Ingen endring av Docker-imaget er nødvendig.

## Forutsetninger

- Node 22 eller nyere og Strata på samme Mac. Start Strata med modellen `qwen3.8-flash-next-q2_0` og lokal API-adresse `http://127.0.0.1:8080`.
- Bruk et avgrenset, betrodd privat nett og faste adresser. Adapteren sjekker IPv4-adressen på tilkoblingen, ikke en klientnøkkel. Alle prosesser på den tillatte verten kan bruke den. Trafikken mellom vertene er HTTP uten kryptering. Ikke bruk portvideresending, offentlig proxy eller en delt gateway som avsender.
- Ta vare på den gamle konfigurasjonen og en verifisert sikkerhetskopi av Skjoldlab før bytte. Kontroller om andre lokale modeller behøves for bildefunksjoner eller dokumentsøk.

## Kjør

Eksempel med Mac på 192.168.1.20 og Skjoldlab på 192.168.1.30. Bytt ut begge adressene.

```sh
STRATA_BIND=192.168.1.20 SKJOLDLAB_HOST=192.168.1.30 node bridge.mjs
```

Fra Skjoldlab-verten kan du teste modellisten med `curl -fsS http://192.168.1.20:11435/v1/models`. Andre klienter avvises. Ved Docker med vanlig bridge er det vertsadressen etter NAT som må tillates.

Sett `STRATA_URL=http://192.168.1.20:11435` på Skjoldlab-containeren og opprett den på nytt for å bruke den innebygde Strata-ruten for tekst. Modellisten har én modell. Velg Auto i en ny samtale. Eldre samtaler kan ha et annet modellvalg.

## Kompatibilitet

For øvrige tekstoppgaver kan den samme adressen legges inn under Innstillinger → AI → Tjenester → Ollama. Dette er protokollnavnet i Skjoldlab. Adapteren oversetter chat og generering til Strata, også for gamle modellnavn. Velg Qwen fra den lokale modellisten for tekstoppgavene. Bruk én samtidig forespørsel. Treg innlesing kan kreve lengre tidsgrense for første token.

**Ved bytte av Ollama-adressen mister man tilgang til modeller på den gamle adressen.** Behold den gamle adressen hvis det er behov for eksisterende bildeanalyse eller embeddings. Adapteren støtter bare tekst, én modell og én aktiv generering. Den tilbyr ingen modellnedlasting, sletting, administrasjon, vilkårlige endepunkter eller automatisk overgang til skyen.

For å angre, tilbakestill oppgavevalgene og adressen, fjern eventuell STRATA_URL fra containeroppsettet og opprett containeren på nytt. Stopp deretter adapteren.

Kjør testene fra lab-mappen med `node --test test/strata.test.js`.
