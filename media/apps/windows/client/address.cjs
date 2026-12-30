function address(value) {
  const text = value.trim()
  const url = new URL(text.includes('://') ? text : 'https://' + text)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash) throw Error('Bruk bare serveradresse og port.')
  return url.origin
}

function asset(request, origin) {
  const { pathname, origin: target } = new URL(request.url)
  if (target !== origin || request.method !== 'GET' || pathname.startsWith('/api/')) return
  if (/^\/(?:assets|fonts|oppsett)\/[\w./-]+$/.test(pathname) ||
      /^\/(?:icon-192.png|icon-512.png|apple-touch-icon.png|favicon.svg|fjord.jpg|manifest.webmanifest)$/.test(pathname)) return pathname.slice(1)
  if (request.headers.get('accept')?.includes('text/html')) return 'index.html'
}
module.exports = { address, asset }
