"""Innhold til den interaktive utstillingen. Ingen innlogging eller eksterne kall."""
from html import escape

TORGET = "https://github.com/SebastianKristo/skjold/releases/download/butikk-latest/SkjoldButikk.apk"
TESTFLIGHT = "https://apps.apple.com/no/app/testflight/id899247664"
# Legg inn den offentlige produktsiden når hver app blir publisert.
APP_STORE = {}

def flere():
    for slug, navn, gruppe, kort, tekst, docs, plattformer, funksjoner in [
        ("torden", "Torden", "hjem", "Når blir det opphold?", "Se nedbør de neste 90 minuttene og værmeldingen for de neste 21 dagene. Torden bruker data fra MET Norway (CC BY 4.0).", "docs/produkter/torden.md", "iphone ipad mac android web",
         [("Nå", "Følg regnet minutt for minutt."), ("Mine steder", "Sammenlign været hjemme og på hytta."), ("Langtidsvarsel", "Se hvor enige værmodellene er.")]),
        ("huske", "Huske", "hjem", "Skriv «tannlege fredag kl 10». Huske finner tidspunktet.", "Samle gjøremål og påminnelser i lister du kan dele med familien. Kjør Huske alene eller i Skjoldlab.", "docs/produkter/huske.md", "iphone ipad mac android web",
         [("Naturlig språk", "Skriv inn dato og tid i samme setning."), ("Gjenta", "Planlegg oppgaver som kommer igjen."), ("Varsler", "Få påminnelser i nettleseren eller via Home Assistant.")]),
        ("kalender", "Kalender", "hjem", "Timeplan, bursdager og avtaler på samme sted.", "Se når skoledagen slutter og hva som skjer i familien. Kalender henter avtalene fra Skjoldlab.", "lab/README.md", "iphone ipad mac android web",
         [("Timeplan", "Se fagene sammen med dagens avtaler."), ("Bursdager", "Hold styr på merkedagene."), ("Google Kalender", "Samle flere kalendere i én visning.")]),
        ("ikoner", "Ikoner", "konto", "Gi Skjold-appene et felles uttrykk på Android.", "Velg Skjold Ikoner i en Android-startskjerm som støtter ikonpakker.", "ikoner/README.md", "android",
         [("Ikonpakke", "Bytt uttrykk på flere apper samtidig."), ("Originaler", "Ikonene er tegnet i vektorformat."), ("Torget", "Hent nye versjoner fra Skjold Torget.")]),
        ("dokument", "Dokument", "kontor", "Fra første utkast til ferdig dokument.", "Skriv og formater tekst i Skjold Kontor. Filene ligger i Skjold Drive.", "docs/produkter/skjold-kontor.md", "iphone ipad android web",
         [("Tekst", "Skriv og rediger avsnitt."), ("Format", "Bygg opp dokumentet med overskrifter."), ("Filer", "Åpne Word-dokumenter fra Drive.")]),
        ("regneark", "Regneark", "kontor", "Sett opp budsjettet og se hva du har igjen.", "Jobb med tall og formler i Skjold Kontor. Åpne regnearket fra Skjold Drive.", "docs/produkter/skjold-kontor.md", "iphone ipad android web",
         [("Tabeller", "Samle tallene i rader og kolonner."), ("Formler", "Regn ut summene når verdiene endres."), ("Filer", "Arbeid med Excel-filer.")]),
        ("presentasjon", "Presentasjon", "kontor", "Fortell historien din, lysbilde for lysbilde.", "Lag presentasjoner i Skjold Kontor og finn dem igjen i Skjold Drive.", "docs/produkter/skjold-kontor.md", "iphone ipad android web",
         [("Lysbilder", "Velg rekkefølgen selv."), ("Innhold", "Sett sammen bilder og tekst."), ("Filer", "Åpne PowerPoint-presentasjoner.")]),
    ]:
        p = dict(id=slug, navn="Skjold "+navn, gruppe=gruppe, kort=kort, ingress=kort,
                 etikett=funksjoner[0][0], om=tekst, docs=docs, plattformer=plattformer,
                 funksjoner=funksjoner, last=[("Android", TORGET, "Skjold Torget (APK)")])
        if "iphone" in plattformer:
            p["last"].append(("Apple", "/last-ned/#apple", "Om betatilgang"))
        if gruppe == "kontor":
            p["last"].append(("Web", "/apper/kontor/", "Skjold Kontor"))
        if slug == "kalender":
            p["last"].append(("Server", "/apper/lab/#installer", "Skjoldlab"))
        if slug in ("torden", "huske"):
            p["server"] = (slug, 8282 if slug=="torden" else 8383, "egen container")
        yield p

def handlinger(p):
    slug = p["id"]
    links = []
    if "android" in p["plattformer"]:
        links.append((TORGET, "Android · APK", "Hent Torget ↓"))
    if slug in APP_STORE:
        links.append((APP_STORE[slug], "iPhone", "App Store ↗"))
    elif "iphone" in p["plattformer"]:
        links.append((TESTFLIGHT, "iOS-beta · App Store", "Hent TestFlight ↗"))
    if slug == "cloud":
        links.append(("https://hjem.skjold-lab.com", "Nettleser", "Åpne Skjold Cloud ↗"))
    elif not links:
        links.append(("#installer", "Nettleser", "Installer på server ↓"))
    buttons = "".join(f'<a href="{url}"><small>{system}</small>{navn}</a>' for url,system,navn in links)
    info = '<a href="/last-ned/#apple">iOS krever invitasjon til betaen ↗</a>' if "iphone" in p["plattformer"] and slug not in APP_STORE else ''
    return f'<div class="hent">{buttons}</div><div class="valg">{info}<a href="#last-ned">Alle valg ↓</a></div>'

def topp(p):
    slug = p["id"]
    navn = escape(p["navn"]).removeprefix("Skjold ")
    return f"""<section class="studio" data-app="{slug}">
    <canvas aria-hidden="true"></canvas><div class="scene">
    <div class="intro"><a class="signatur" href="/apper/">← Alle apper</a>
    <h1><img src="/assets/img/apper/ikon/{slug}.png" alt="">{navn}<span>.</span></h1>
    <p>{escape(p['ingress'])}</p>{handlinger(p)}</div>
    <div class="visning"><noscript>Slå på JavaScript for å prøve demoen.</noscript></div></div></section>"""

def forside(en):
    def t(no, eng):
        return eng if en else no
    apps = [("musikk","Musikk"),("bilder","Bilder"),("torden","Torden"),("media","Media"),("huske","Huske"),("kalender","Kalender")]
    rad = "".join(f'<a href="/apper/{slug}/" data-valg="{slug}"><img src="/assets/img/apper/ikon/{slug}.png" width="36" height="36" alt="">{navn}</a>' for slug,navn in apps)
    return f"""<section class="studio start" data-app="musikk">
<canvas aria-hidden="true"></canvas>
<div class="scene">
<div class="intro">
<div class="signatur">{t('Skjold Lab · Norge','Skjold Lab · Norway')}</div>
<h1>{t('Dine apper.','Your apps.')}<br><span>{t('Ditt hjem.','Your home.')}</span></h1>
<p>{t('Spill musikk i hele huset, samle bildene dine og del kalenderen med familien. Alt fra din egen server.', 'Play music in every room, keep your photos together and share a calendar with your family. All on your own server.')}</p>
<div class="startvalg"><a href="/apper/">{t('Utforsk appene','Explore apps')} <span>↗</span></a><a href="#familien">{t('Se enhetene','Meet the devices')} ↓</a></div>
</div>
<div class="visning"><a href="/apper/musikk/"><img src="/assets/univers/k1.jpg" alt="Skjold Musikk"></a></div>
</div>
<nav class="velger" aria-label="{t('Prøv en app','Try an app')}">{rad}<a href="/apper/">{t('Alle apper','All apps')} ↗</a></nav>
</section>"""
