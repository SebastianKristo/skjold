import { pageCss } from './lib/page-css.js';

export function sourceCards(facts, chatId, esc) {
  const hits = facts.flatMap(f => f.tool === 'web' && Array.isArray(f.values?.hits) ? f.values.hits : []);
  const seen = new Set();
  const cards = [];
  let count = 0;
  for (const hit of hits) {
    let url;
    try { url = new URL(hit.url); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password || seen.has(url.href)) continue;
    seen.add(url.href);
    const title = esc(hit.title || url.hostname);
    const src = chatId && /^[a-f0-9]{32}$/.test(hit.preview) && count++ < 3
      ? '/api/chat/chats/' + encodeURIComponent(chatId) + '/preview/' + hit.preview : '';
    cards.push(`<article class="gk-item">
      ${src ? `<button type="button" class="gk-photo" aria-label="Forstørr artikkelbildet fra ${esc(url.hostname)}"><img loading="lazy" decoding="async" src="${src}" alt="Artikkelbilde fra ${esc(url.hostname)}"></button>` : ''}
      <a target="_blank" rel="noopener noreferrer" href="${esc(url.href)}"><small>${esc(url.hostname.replace(/^www\./, ''))} ↗</small><span>${title}</span></a></article>`);
    if (cards.length === 5) break;
  }
  if (!cards.length) return '';
  pageCss('glimt-kilder');
  const heading = facts.some(f => f.tool === 'web' && f.when === 'forrige svar') ? 'Kilder fra forrige svar' : 'Nettkilder';
  return `<section class="gk" aria-label="${heading}" data-no-i18n><strong>${heading} · ${cards.length}</strong><div>${cards.join('')}</div></section>`;
}

if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('error', e => {
    if (e.target.matches?.('.gk-photo img')) e.target.parentElement.remove();
  }, true);
  document.addEventListener('click', e => {
    const button = e.target.closest?.('.gk-photo');
    if (!button) return;
    const modal = document.createElement('dialog');
    modal.className = 'gk-modal';
    modal.addEventListener('keydown', event => { if (event.key === 'Escape') event.stopPropagation(); });
    modal.setAttribute('aria-label', 'Artikkelbilde');
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Lukk ×';
    close.onclick = () => modal.close();
    const image = button.querySelector('img').cloneNode();
    image.loading = 'eager';
    modal.append(close, image, button.nextElementSibling.cloneNode(true));
    modal.onclose = () => modal.remove();
    document.body.append(modal);
    modal.showModal();
  });
}
