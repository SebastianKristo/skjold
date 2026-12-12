# Tastaturet på iPad og iPhone

Slik skal appene oppføre seg når tastaturet kommer opp. Det gjelder både skjermtastaturet og den lille
snarveislinja iPadOS viser med maskinvaretastatur (forslag, mikrofon, B/I/U og piler).

## Regelen

- **Appen krymper aldri.** Hele appen og bakgrunnen går helt ned til kanten. Tastaturet og snarveislinja flyter over.
- **Bare det du skriver i, får plass.** Editoren eller lista får ekstra plass nederst og ruller så markøren synes.
- **Det som står fast nederst, flyttes over tastaturet.** For eksempel skrivelinja i en chat eller i kommentarer.
- **Bakgrunnen bak appen har appens farge.** Vinduet, webvisningen og roten. Da blinker det aldri svart, heller ikke
  i delt visning, Slide Over eller Stage Manager.
- Snarveislinja er bare ca. 55–70 pt høy. Innholdet skal ikke hoppe.

Feilen vi rettet: appen krympet hele vinduet med høyden til snarveislinja. Sidestolpen og innholdet sluttet i en
hard kant, og under var det et mørkt bånd.

## Capacitor (Notat, Skriv)

- `capacitor.config.json`: `"Keyboard": { "resize": "none" }`. Med `"native"` krymper WKWebView, og det er feilen.
  `ios.scrollEnabled: false` gjør at tastaturtillegget holder selve webvisningen i ro.
- `tastatur.js` (`notat/src/tastatur.js`, `skriv/apps/web/src/mobile/tastatur.js`):
  - måler hvor mye tastaturet dekker med `visualViewport` (riktig også i mindre vinduer), og i Notat i tillegg
    `keyboardWillShow` fra `@capacitor/keyboard`;
  - setter `--tastatur` på `<html>`;
  - gir rullefeltet med markøren like mye ekstra plass nederst (bare hvis det går ned bak tastaturet).
- Felt som står fast nederst, bruker `calc(12px + max(env(safe-area-inset-bottom), var(--tastatur, 0px)))`.
- Markøren rulles fram: Notat i `App.jsx` (nå også på iPad), Skriv i `tastatur.js`.
- Bakgrunnsfarge på vindu og WKWebView: Notat setter den i `scripts/native-app.py` og `Utskrift.bakgrunn`.

## Expo / React Native (Kontor, Drive, Bilder, Musikk)

- Ikke legg `KeyboardAvoidingView` eller marg for tastaturet på roten av en skjerm med sidestolpe. Bruk
  `automaticallyAdjustKeyboardInsets` på `ScrollView` (iOS), eller flytt bare linja som står fast nederst.
- Regn ut hvor mye tastaturet dekker vinduet, ikke bare høyden på rammen. Med maskinvaretastatur kan rammen være like
  høy som hele tastaturet, men ligge nesten helt under skjermen:

  ```ts
  const { height, screenY } = e.endCoordinates;
  const dekket = screenY > 0 ? Math.min(height, Math.max(0, Dimensions.get('window').height - screenY)) : height;
  ```

  Se `musikk/app/app/login.tsx` og `kontor/app/app/rediger.tsx`.
- Roten har `backgroundColor: colors.bg`, og en `KeyboardAvoidingView` ligger inne i den, så bakgrunnen går helt ned.

## SwiftUI (Skjold, Media)

- Bakgrunnen legges med `.background(Farge.ignoresSafeArea())` eller `Farge.ignoresSafeArea()` i en `ZStack`.
  Standard er alle områder, også tastaturet. Ikke bruk `.ignoresSafeArea(.container)` på bakgrunnen.
- Innhold i `ScrollView` og `List` flyttes av systemet. Bruk `.scrollDismissesKeyboard(.interactively)`.
- `.ignoresSafeArea(.keyboard, edges: .bottom)` bare der et oppsett ikke skal flytte seg (som søkesiden i Skjold).

## Teste

- Simuler i nettleseren med iPad-størrelse og en falsk `visualViewport` som krymper (Playwright).
- Det endelige resultatet må sjekkes på en ekte iPad: med maskinvaretastatur (snarveislinja), med skjermtastatur,
  i delt visning og Stage Manager, og på iPhone.
