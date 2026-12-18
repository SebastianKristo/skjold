# Prøverom for Skjold Musikk

Her kan vi prøve romlisten, enhetsmenyene og oppsett av en ny spiller med fiktive rom. Visningen bruker React Native Web og de tre skjermene i Musikk. Navigasjon, systemmenyer og glasseffekter er forenklet. Kontroller det endelige utseendet på iOS.

Bruk Node 22 og installer avhengighetene i både `musikk/app` og `skjold/app` med npm ci. Kjør deretter fra `musikk/design`.

```sh
node --test demo.test.mjs
node bygg.cjs
```

Åpne Skjold-Musikk.html lokalt i nettleseren. Velg rom, prøv skjermbredder og skriv forslag ved siden av telefonen. Kopier forslagene før du laster inn på nytt. Bruk kun fiktive data i oppsettet.

Bygg på nytt etter endringer i skjermene. HTML-filen skal ikke sjekkes inn. Prøverom har ingen kobling til en Skjold-konto. Endringer i demoen blir borte når du laster inn på nytt.
