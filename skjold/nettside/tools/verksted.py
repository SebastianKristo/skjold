"""Samle menyen og sideoppsettet etter at de statiske sidene er generert."""
from pathlib import Path
import re
from utstilling import navigasjon

ROT = Path(__file__).resolve().parents[1]


def hjelp(h, en):
    if 'class="verksted"' in h:
        return h
    tittel, intro, manual, bygg, filer, sok, ingen = (
        ('What can we <em>help with?</em>', 'Find a guide, build your first player or download the files you need.',
         'Manuals', 'Build your own', 'Downloads', 'Search guides and downloads', 'No results. Try a model name.')
        if en else
        ('Hva trenger du <em>hjelp med?</em>', 'Finn en veiledning, bygg din første spiller eller hent filene til prosjektet ditt.',
         'Bruksanvisninger', 'Bygg selv', 'Nedlastinger', 'Søk i veiledninger og filer', 'Ingen treff. Prøv et modellnavn.'))
    topp = f"""<section class="verksted">
  <div class="innhold">
    <div><h1>{tittel}</h1><p>{intro}</p>
      <form role="search" hidden data-finn><input type="search" aria-label="{sok}" placeholder="{sok}"><button aria-label="{'Search' if en else 'Søk'}">→</button></form>
      <output data-tomt hidden>{ingen}</output>
      <nav><a href="#guider">{manual} ↓</a><a href="#bygg">{bygg} ↓</a><a href="#filer">{filer} ↓</a></nav>
    </div>
    <figure><img src="/assets/img/hjul-eksplodert-foto.webp" alt="{'Hjul remote, exploded view' if en else 'Delene i Skjold Hjul'}"><figcaption>Skjold Hjul</figcaption></figure>
  </div>
</section>
<section class="seksjon oppslag" id="guider"><div class="innhold"><h2 class="h2">{manual}</h2>"""
    h = re.sub(r'<section style="padding:100px 22px 110px">.*?</h1>', topp, h, count=1)
    for cls, navn in [('steg', 'bygg'), ('nedlast', 'filer')]:
        i = h.index(f'<div class="{cls}">')
        pos = h.rindex('<section ', 0, i)
        h = h[:pos]+h[pos:].replace('<section ', f'<section id="{navn}" ', 1)
    return h



def film(h, sti):
    navn = sti.split('/')[-2] if '/' in sti else ''
    if navn == 'wheel':
        navn = 'hjul'
    if navn in ('s1','rost','node','stav','spole','sensor','hjul','brage','bryter'):
        def erstatning(m):
            tekst = re.search(r'(?:alt|aria-label)="(.*?)"', m[0])[1]
            return f'<div class="lerret"><video class="hero-video" src="/assets/video/{navn}-lys.mp4" poster="/assets/video/{navn}-lys.jpg" width="1280" height="720" muted loop playsinline preload="none" aria-label="{tekst}"></video></div>'
        h = re.sub(r'<div class="lerret">[^\n]+</div>', erstatning, h, count=1)
    if sti == 'maskinvare/index.html' and 'class="samling"' not in h:
        h = h.replace('<section class="side-topp">', '''<section class="side-topp familiefilm">
<div class="samling"><video class="hero-video" src="/assets/video/familie-lys.mp4" poster="/assets/video/familie-lys.jpg" width="1280" height="720" muted loop playsinline preload="none" aria-label="Skjold-enhetene på en skjenk"></video></div>
<div class="familietekst">''', 1)
        h = h.replace('Maskinvare</h1>', 'Maskinvare</h1></div><div class="familieinfo">', 1).replace('</section>', '</div></section>', 1)
    if sti == 'maskinvare/index.html' and 'class="produktfoto"' not in h:
        for slug in ('s1', 'node', 'touch', 'rost', 'stav', 'hjul', 'spole', 'sensor', 'brage', 'bryter', 'core'):
            bilde = '/assets/img/web.webp' if slug == 'core' else f'/assets/video/{slug}-lys.jpg'
            h = re.sub(rf'<li>(?=<h3>[^<]+</h3><p>[^<]+</p><a [^>]+href="/{slug}/")',
                       f'<li><img class="produktfoto" src="{bilde}" loading="lazy" alt="">', h, count=1)
    return h


def bygg():
    for path in sorted(ROT.rglob('*.html')):
        h = path.read_text()
        if 'class="nav-lenker"' not in h:
            continue
        sti = path.relative_to(ROT).as_posix()
        en = sti.startswith('en/')
        h = film(navigasjon(h), sti)
        if sti in ('stotte/index.html','en/support/index.html'):
            side = '/en/support/' if en else '/stotte/'
            h = h.replace(f'<a href="{side}">', f'<a href="{side}" aria-current="page">', 1)
        if sti in ('stotte/index.html','en/support/index.html'):
            h = hjelp(h, en)
        if 'class="nav-under"' in h and '<b>Hjul</b>' not in h and '<b>Wheel</b>' not in h:
            link = ('<a href="/en/wheel/"><b>Hjul</b><span>Volume remote</span></a>' if en else
                    '<a href="/hjul/"><b>Hjul</b><span>Fjernkontroll for lyd</span></a>')
            h = h.replace('</div></div><a href="/en/support/"' if en else '</div></div><a href="/stotte/"',
                          link + ('</div></div><a href="/en/support/"' if en else '</div></div><a href="/stotte/"'), 1)
        h = re.sub(r'/assets/skjold.js\?v=\w+', '/assets/skjold.js?v=verksted1', h)
        h = re.sub(r'<link rel="stylesheet" href="/assets/verksted.css[^"]*">\n?', '', h)
        h = h.replace('</head>', '<link rel="stylesheet" href="/assets/verksted.css?v=1">\n</head>')
        if path.read_text() != h:
            path.write_text(h)


if __name__ == '__main__':
    bygg()
