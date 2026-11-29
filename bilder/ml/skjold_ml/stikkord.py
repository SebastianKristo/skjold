"""Norske stikkord for automatisk merking med CLIP (zero-shot).

Hvert stikkord er (navn som vises, setning som sendes til tekstmodellen).
Setningen gir bedre treff enn ett ord alene. Listen kan utvides fritt;
innebyggingene for tekstene regnes ut én gang og holdes i minnet.
"""

STIKKORD: list[tuple[str, str]] = [
    # Natur og landskap
    ("strand", "et bilde av en strand"),
    ("hav", "et bilde av havet"),
    ("innsjø", "et bilde av en innsjø"),
    ("fjord", "et bilde av en fjord"),
    ("elv", "et bilde av en elv"),
    ("foss", "et bilde av en foss"),
    ("fjell", "et bilde av fjell"),
    ("skog", "et bilde av en skog"),
    ("snø", "et bilde av snø og vinter"),
    ("solnedgang", "et bilde av en solnedgang"),
    ("soloppgang", "et bilde av en soloppgang"),
    ("nordlys", "et bilde av nordlys på himmelen"),
    ("stjernehimmel", "et bilde av stjernehimmelen om natten"),
    ("blomster", "et bilde av blomster"),
    ("hage", "et bilde av en hage"),
    ("åker", "et bilde av en åker"),
    ("ørken", "et bilde av en ørken"),
    # By og bygninger
    ("by", "et bilde av en by med bygninger"),
    ("gate", "et bilde av en gate"),
    ("bro", "et bilde av en bro"),
    ("kirke", "et bilde av en kirke"),
    ("hus", "et bilde av et hus"),
    ("hytte", "et bilde av en hytte"),
    # Innendørs
    ("kontor", "et bilde av et kontor"),
    ("kjøkken", "et bilde av et kjøkken"),
    ("stue", "et bilde av en stue"),
    ("soverom", "et bilde av et soverom"),
    ("restaurant", "et bilde av en restaurant"),
    ("museum", "et bilde av et museum"),
    # Dyr
    ("hund", "et bilde av en hund"),
    ("katt", "et bilde av en katt"),
    ("hest", "et bilde av en hest"),
    ("fugl", "et bilde av en fugl"),
    ("fisk", "et bilde av en fisk"),
    ("ku", "et bilde av en ku"),
    ("sau", "et bilde av en sau"),
    # Mat og drikke
    ("mat", "et bilde av mat"),
    ("kake", "et bilde av en kake"),
    ("pizza", "et bilde av pizza"),
    ("kaffe", "et bilde av en kopp kaffe"),
    ("frukt", "et bilde av frukt"),
    ("drikke", "et bilde av drikke i et glass"),
    # Hendelser og aktiviteter
    ("bursdag", "et bilde fra en bursdagsfeiring"),
    ("bryllup", "et bilde fra et bryllup"),
    ("jul", "et bilde av jul og juletre"),
    ("konsert", "et bilde fra en konsert"),
    ("fest", "et bilde fra en fest"),
    ("sport", "et bilde av sport"),
    ("fotball", "et bilde av fotball"),
    ("ski", "et bilde av skiløping"),
    ("tur", "et bilde fra en fottur i naturen"),
    ("bading", "et bilde av folk som bader"),
    ("camping", "et bilde av telt og camping"),
    # Folk
    ("selfie", "en selfie"),
    ("portrett", "et portrett av en person"),
    ("gruppebilde", "et gruppebilde av mange mennesker"),
    ("baby", "et bilde av en baby"),
    ("barn", "et bilde av barn"),
    # Transport
    ("bil", "et bilde av en bil"),
    ("båt", "et bilde av en båt"),
    ("fly", "et bilde av et fly"),
    ("tog", "et bilde av et tog"),
    ("sykkel", "et bilde av en sykkel"),
    # Annet
    ("dokument", "et bilde av et dokument med tekst"),
    ("skjermbilde", "et skjermbilde fra en mobil eller datamaskin"),
    ("kvittering", "et bilde av en kvittering"),
    ("kunst", "et bilde av et maleri eller kunst"),
]

NAVN = [n for n, _ in STIKKORD]
SETNINGER = [s for _, s in STIKKORD]
