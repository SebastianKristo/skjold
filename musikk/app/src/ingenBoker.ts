/** Hva admin gjør for å få inn de første bøkene. I Skjold OS velges mappa i oppsettet, ellers på serveren. */
export function ingenBoker(fane: 'lyd' | 'les', skjoldOs: boolean): string {
  const lyd = fane === 'lyd';
  const mappe = lyd ? 'lydbøkene' : 'e-bøkene';
  const filer = lyd ? 'Legg hver bok i sin egen mappe, med .m4b, .mp3, .m4a, .flac eller .ogg.' : 'Musikk leser .epub, .pdf og .cbz.';
  return skjoldOs
    ? `Velg mappa med ${mappe} i Skjold OS, i oppsettet av Musikk. ${filer}`
    : `Sett ${lyd ? 'KLANG_LYDBOK_DIR' : 'KLANG_EBOK_DIR'} til mappa med ${mappe} på serveren. ${filer}`;
}
