# Jevn bakgrunn på Hjem, runde 1

30.12.2026 · chatgpt/media-web-bakgrunn · PR #1098 · 9a252e20

Sebastian ba om å fjerne gløden på web. I media/web/src/pages/HomePage.tsx er fargeanalysen av første plakat, hurtigbufferen og bakgrunnslaget fjernet. media/web/src/styles/pages.css mister gradienten, og styles/browse.css har en oppdatert kommentar. Oppsett, galleri, hilsen, tall og gullmarkeringer er beholdt. media/CHANGELOG.md og media/docs/showcase/skjold-apper.html er oppdatert. Visningsmodellen er ikke publisert.

Kun web (type A). Native apper, API, server, data, innlogging og portfiler er uendret. Ingen oppgaver for OS eller Cloud. Angre ved å reversere 9a252e20.

## Kontroll

npm test i web ga 27/27. npm run build besto med Vites størrelsesvarsel. node --check på visningsmodellen og git diff --check besto. Bildene i bilder er fra Chrome på Mac med produksjonsbygget for 9a252e20, 30.12.2026, 1440 × 900 og 390 × 844. Fiktive titler bruker samme fjordbilde. Kontrollerte hilsen, Fortsett å se og fravær av glødelaget etter lasting. Ekte server, fysisk mobil og andre nettlesere er ikke prøvd. Kontroller Hjem etter bytte av første tittel ved innføring.

## Skjold OS

Resultat fra skjold-os-sjekk.py med uendret kjent 403 i Biblioteker.

```
OK    merket i server/src/index.ts finnes nøyaktig én gang
OK    token-linjen i web/src/api/client.ts finnes nøyaktig én gang
OK    typekontroll med tilpasningen
OK    /api/health svarer uten portens headere
OK    uten portens headere: 403
OK    feil nøkkel: 403
OK    ugyldig bruker: 403
OK    administrator er logget inn
OK    vanlig bruker er en egen bruker
OK    samme bruker neste gang
OK    rolle som ikke stemmer: 403
OK    Hjem
OK    innstillinger lagres
OK    vanlig bruker får ikke serverinnstillingene
OK    administrator får serverinnstillingene
OK    bibliotek fra SKJOLD_LIBRARIES
FEIL  Innstillinger › Biblioteker (kjent feil på main før Claudes rettelse er inne)  → (403, {'error': 'Skjold OS'})

1 feil.
```
