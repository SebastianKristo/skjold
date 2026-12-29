# Apple TV, runde 6

## S1. Top Shelf

Sebastian godkjente appgruppetilgang i prosjektet. Ingen endring i OS, Cloud, port eller innlogging. Før publisering må teamet kontrollere at hovedappens tvOS-ID og den nye utvidelsen med suffiks .app.topshelf begge har gruppen group.no.kristo.skjold.media.widgets på Apple-kontoen, og at profilene dekker dette. Ingen Apple-kontoendring utført her. Kjør xcodegen generate og kontroller begge mål i arkivet. Vent på godkjenning før publisering.

TVSystem.swift leser eksisterende GET /api/home (continueWatching og recentMovies) med brukerens økt. Ingen nytt OS-API. Offentlig visning er avslått som standard. ShelfSnapshot og ContentProvider leser bare titler og bildefiler i gruppens Library/Caches/SkjoldTopShelf. Kart fra tilfeldig nøkkel til medie-ID er privat i appen. Test fra øverste rad med eget bibliotek, start og åpne detaljer, bytt profil og logg ut. Ved manglende gruppe skal vanlig avspilling fortsatt fungere. Eldre servere mangler nye klipp, serievalg og styring. Standalone støttes.
