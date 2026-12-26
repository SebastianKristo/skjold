// WKWebView kan utelate appnavnet i dokumentets egen nettleser-ID.
// Kjør Drive-broen kun i hovedvinduet. Den direkte dokumentrammen får
// bare et signal om visning, uten tilgang til broen eller brukerdata.
export function skriptForRammer(hovedskript: string): string {
  return `(function () {
    if (window === window.top) {
      ${hovedskript}
    } else if (window.parent === window.top && window.name === 'kontor-ramme') {
      window.__skjoldDokumentflate = true;
    }
  })();true;`;
}
