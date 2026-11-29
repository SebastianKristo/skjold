// Byggevalg.
//
// EXPO_PUBLIC_STORE_BUILD=1 lager en App Store-vennlig versjon uten Yubal/YouTube Music.
// Apple avviser apper som kan laste ned musikk fra tredjeparter som YouTube (App Review 5.2.3).
// Til eget bruk (TestFlight for deg selv, Android, web) beholder du alt ved å la den stå tom.

export const STORE_BUILD = process.env.EXPO_PUBLIC_STORE_BUILD === '1';
export const YUBAL_ENABLED = !STORE_BUILD;
