# Til Claude

Gå gjennom den samlede Skjold Media-grenen og den separate lokale Skjold OS-grenen chatgpt/media-tjenester. Les først prosjektreglene og media/docs/MEDIA-TJENESTER.md. Sammenlign med hovedgrenen før eventuell integrering. Flere tidligere Media-grener inneholder delmengder av dette arbeidet. Unngå å legge inn samme endring to ganger.

Kontroller nye og eksisterende profiler med innebygd motor og Jellyfin. Test norsk lyd med tvungen tekst, engelsk lyd med norsk tekst, tre reservespråk, SDH og lagring etter omstart. Prøv også administrator og vanlig OS-bruker. Bekreft at profiler med begrenset tilgang respekteres, at testdata er isolert og at hemmeligheter ikke havner i nettleseren.

Test faktisk SMTP-levering, modellvalg, OpenSubtitles, direkte-TV og spoling etter fem minutter på en separat HTTPS-node i godkjent testmiljø. Ingen produksjonskontoer. Kontroller lisens og kildekodetilbud for tools/model-list. Verifiser Windows-pakken på Windows og Apple-klientene på reelle enheter før utgivelse.

Test OCR og automatisk oversettelse med reelle undertekstspor, og HLS med to HTTPS-noder og lokal reserve. Kontroller DVD-ISO og VIDEO_TS på web, mobil, Mac, Windows og TV med fjernkontroll. Test både språkvalg og retur til platemenyen på en ukryptert plate. Se docs/MEDIA-TJENESTER.md for oppsett. Ikke publiser, slå sammen eller start utgivelse som del av gjennomgangen.
