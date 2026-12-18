"""Innhold til den interaktive utstillingen. Ingen innlogging eller eksterne kall."""
from html import escape
import re
import form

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

def navigasjon(h):
    """Behold alle eksisterende sider under Mer og gjør hovedvalgene korte."""
    if 'class="hent-nav"' in h:
        return h
    en = '<html lang="en"' in h
    nav = re.search(r'<nav class="nav-lenker".*?</nav>', h, re.S)[0]
    start, rest = nav.split('</div></div>', 1)
    start = start.replace('Produkter<svg', 'Mer<svg').replace('Products<svg', 'More<svg')
    apper = '<a href="/apper/">Apps</a>' if en else '<a href="/apper/">Apper</a>'
    info = '<a href="/en/support/">Support</a>' if en else '<a href="/stotte/">Støtte</a>'
    last = 'Download' if en else 'Last ned'
    ut = re.sub(r'<a href="/(apper|last-ned|stotte|en/support)/"[^>]*>.*?</a>', '', rest[:-6])
    mark = start.index('<div class="nav-gruppe">')
    ny = start[:mark] + apper + start[mark:] + ut + '</div></div>' + info + '</nav>'
    knapp = f'<a class="hent-nav" href="/last-ned/">{last} <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg></a>'
    return h.replace(nav, ny + knapp).replace('>SKJOLD<span class="logo-lab">LAB', '>Skjold<span class="logo-lab">Lab')


def merker(links):
    return '<div class="hent">' + ''.join(
        f'<a href="{url}"><svg aria-hidden="true" viewBox="0 0 28 28" width="26" height="26" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="{path}"/></svg><span><small>{over}</small>{navn}</span></a>'
        for url, over, navn, path in links) + '</div>'


POSE = "M4 9h20l1 16H3ZM9 12V7a5 5 0 0 1 10 0v5"
MOBIL = "M9 2h10q3 0 3 3v18q0 3-3 3H9q-3 0-3-3V5q0-3 3-3ZM12 5h4m-4 18h4"
NETT = "M2 5h24v15H2ZM9 25h10M14 20v5"


def handlinger(p):
    slug = p["id"]
    links = []
    if slug in APP_STORE:
        links.append((APP_STORE[slug], "Hent i", "App Store", MOBIL))
    elif "iphone" in p["plattformer"]:
        links.append((TESTFLIGHT, "iOS-beta via", "TestFlight", MOBIL))
    if "android" in p["plattformer"]:
        links.append((TORGET, "Android · APK", "Skjold Torget", POSE))
    if slug == "cloud":
        links.append(("https://hjem.skjold-lab.com", "Åpne i nettleser", "Skjold Cloud", NETT))
    elif not links:
        links.append(("#installer", "På din server", "Installer", NETT))
    info = '<a href="/last-ned/#apple">Slik får du betatilgang</a>' if "iphone" in p["plattformer"] and slug not in APP_STORE else ""
    return merker(links) + f'<div class="valg">{info}<a href="#last-ned">Alle valg ↓</a></div>'


def topp(p):
    slug = p["id"]
    navn = escape(p["navn"]).removeprefix("Skjold ")
    return f"""<section class="studio" data-app="{slug}">
    <div class="scene">
    <div class="intro"><a class="signatur" href="/apper/">← Alle apper</a>
    <h1><img src="/assets/img/apper/ikon/{slug}.png" alt="">{navn}<span class="siste"> {form.LINJER[slug]}</span></h1>
    <p>{escape(p['ingress'])}</p>{handlinger(p)}</div>
    <div class="telefonramme"><div class="visning" id="demo"><noscript>Slå på JavaScript for å prøve demoen.</noscript></div></div>
    </div></section>"""


def forside(en):
    def t(no, eng):
        return eng if en else no
    apps = [("musikk","Musikk"),("bilder","Bilder"),("torden","Torden"),("media","Media"),("huske","Huske"),("kalender","Kalender")]
    rad = "".join(f'<a href="/apper/{slug}/" data-side="{slug}"><img src="/assets/img/apper/ikon/{slug}.png" width="40" height="40" alt="">{navn}</a>' for slug,navn in apps)
    demoer = "".join(f'<button type="button" data-valg="{slug}" aria-label="{t("Prøv", "Try")} {navn}">{navn}</button>' for slug,navn in apps)
    knapper = merker([("/last-ned/#apple", t("iOS-beta via","iOS beta via"), "TestFlight", MOBIL), (TORGET,"Android · APK","Skjold Torget",POSE)])
    return f"""<section class="studio start" data-app="musikk">
<div class="scene">
<div class="intro">
<h1>{t('Dine apper.','Your apps.')}<br><span>{t('Din egen sky.','Your own cloud.')}</span></h1>
<p>{t('Spill musikk i stua, del bilder med familien og ta med deg filene dine. Alt fra din egen server.', 'From favourite songs to family photos. Keep what you love on your own server and take it everywhere.')}</p>
{knapper}
<a class="proev" href="#demo"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10 7.5 17 12l-7 4.5Z" fill="currentColor"/></svg>{t('Prøv i nettleseren','Try in your browser')}</a>
</div>
<div class="telefonramme"><div class="visning" id="demo"><a href="/apper/musikk/"><img src="/assets/univers/k1.jpg" alt="Skjold Musikk"></a></div><div class="demobytte">{demoer}</div></div>
</div>
<nav class="velger" aria-label="{t('Åpne en appside','Open an app page')}">{rad}<a href="/apper/">{t('Alle apper','All apps')} ↗</a></nav>
</section>"""



def film(en=False):
    tittel = "Touch and Røst Rund" if en else "Touch og Røst Rund"
    tekst = ("See how the two speakers look side by side."
             if en else "Se de to modellene side om side.")
    filmnavn = "Touch and Røst Rund" if en else "Touch og Røst Rund"
    lenke = "Explore the Touch screens (Norwegian)" if en else "Utforsk skjermene på Touch"
    return f"""<section class="lydfilm" aria-labelledby="lydtittel">
  <div>
    <h2 id="lydtittel">{tittel}</h2>
    <p>{tekst}</p>
    <video muted playsinline controls loop preload="none" width="1280" height="720" aria-label="{filmnavn}" poster="/assets/img/lyd-rund.webp?v=2f02e73c" src="/assets/video/rund.mp4"></video>
    <a href="/touch/#touch-tittel">{lenke} <span aria-hidden="true">↗</span></a>
  </div>
</section>"""
