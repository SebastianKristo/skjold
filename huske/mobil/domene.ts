// Skjold Huske · Skjold-domenet, den rene delen. Kontrakt 0.4, punkt 5.
// Domenet er det brukeren skrev. Adressene som regnes ut fra det, står i innloggingPlassholder.ts.

/** Nøkkelen i det delte lageret mellom Skjold-appene. */
export const NOKKEL = 'skjold.installasjon.v1'
const VERT = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/

/** Domenet slik brukeren skrev det. «https://» og avsluttende skråstrek tåles. Ugyldig gir null. */
export function tolkDomene(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const navn = input.trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/$/, '')
  return navn.length <= 248 && VERT.test(navn) ? navn : null
}
