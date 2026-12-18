"""Tekst og navigasjon for de enkelte appene."""
from html import escape

LINJER = {
    'lyd': 'i alle rom.', 'musikk': 'på din måte.', 'media': 'på storskjerm.',
    'bilder': 'fra livet ditt.', 'drive': 'for filene dine.', 'kontor': 'der du er.',
    'skriv': 'med presisjon.', 'notat': 'før du glemmer.', 'glimt': 'av en idé.',
    'stack': 'på ett sted.', 'cloud': 'for familien.', 'backup': 'før uhellet.',
    'bifrost': 'ut på nettet.', 'torget': 'for Android.', 'lab': 'på farten.',
    'torden': 'i sikte.', 'huske': 'til riktig tid.', 'kalender': 'for hverdagen.',
    'ikoner': 'med særpreg.', 'dokument': 'fra første ord.', 'regneark': 'med oversikt.',
    'presentasjon': 'bilde for bilde.'
}


def svar(tittel, par):
    rader = ''.join(f'<details><summary>{escape(q)}</summary><div>{a}</div></details>' for q, a in par)
    return f'<section class="sporsmal"><div class="innhold dobbel"><h2>{tittel}</h2><div>{rader}</div></div></section>'


def hjelp(p, plattformer):
    navn = escape(p['navn'])
    par = [(f'Hvor kan jeg bruke {navn}?', plattformer)]
    if p.get('server') or p.get('server_image'):
        par.append(('Hvordan setter jeg opp serveren?', 'Du finner Docker-imaget og veiledningen under <a href="#installer">Installer på serveren</a>.'))
    if 'android' in p['plattformer']:
        par.append(('Hvordan får jeg appen på Android?', 'Hent <a href="/apper/torget/">Skjold Torget</a> og velg appen der.'))
    if 'iphone' in p['plattformer']:
        par.append(('Kan jeg prøve på iPhone?', 'Se <a href="#last-ned">tilgjengelige versjoner</a> og <a href="/last-ned/#apple">slik får du betatilgang</a>.'))
    par.append(('Hvor kan jeg lese mer?', f'<a href="https://github.com/SebastianKristo/skjold/blob/main/{escape(p["docs"])}">Les dokumentasjonen for {navn}</a> eller se <a href="/personvern/">hvordan Skjold behandler data</a>.'))
    return svar('Greit å <em>vite.</em>', par)


def funksjoner(p):
    rader = ''.join(f'<li><span>{i:02}</span><div><h3>{escape(h)}</h3><p>{escape(t)}</p></div></li>'
                    for i,(h,t) in enumerate(p['funksjoner'], 1))
    return f"""<section class="egenskaper" aria-labelledby="funk-h"><div class="innhold dobbel">
    <div><img loading="lazy" width="88" height="88" src="/assets/img/apper/ikon/{p['id']}.png" alt="">
    <h2 id="funk-h">Dette kan <em>{escape(p['navn']).removeprefix('Skjold ')}.</em></h2>
    <a href="#demo">Prøv demoen ↑</a></div><ol>{rader}</ol>
</div></section>"""


def forsidehjelp(en):
    if en:
        return svar('Good to <em>know.</em>', [
            ('Where can I try an app?', 'The phone at the top of this page uses sample data. <a href="#demo">Try it here</a>.'),
            ('How do I install an app?', 'See the <a href="/last-ned/">download catalogue</a> for platforms and beta access.'),
            ('Can I build my own device?', 'See the <a href="/en/manual/">build guides</a> and <a href="/en/3d/">3D files</a>.')])
    return svar('Lurer du på <em>noe?</em>', [
        ('Kan jeg prøve uten å logge inn?', 'Ja. <a href="#demo">Telefonen øverst</a> viser en interaktiv demo med eksempeldata.'),
        ('Trenger jeg egen server?', 'Det kommer an på appen. På <a href="/installer/">installasjonssiden</a> ser du hvilke tjenester du kan kjøre selv.'),
        ('Hvor finner jeg appen til telefonen min?', 'Bruk <a href="/apper/torget/">Skjold Torget</a> på Android. Se <a href="/last-ned/#apple">betatilgang</a> på iPhone og iPad.'),
        ('Kan jeg bygge en enhet selv?', 'Ja. Start med <a href="/maskinvare/">maskinvareoversikten</a>. Der finner du byggeveiledninger og tilgjengelige 3D-filer.')])
