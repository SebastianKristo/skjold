// Begrens lenker til HTTP(S), og escape både tekst og URL før HTML bygges.
export function chatInline(text, esc) {
  const parts = String(text ?? '').split(/(`[^`]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>\x60]+)/gi);
  return parts.map(part => {
    if (part.startsWith('`') && part.endsWith('`')) return '<code>' + esc(part.slice(1, -1)) + '</code>';
    const markdown = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/i);
    const raw = markdown?.[2] ?? (/^https?:\/\//i.test(part) ? part.replace(/[.,!?;:)]+$/, '') : '');
    if (raw) {
      try {
        const url = new URL(raw);
        if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) {
          const suffix = markdown ? '' : part.slice(raw.length);
          return '<a class="chat-inline-link" target="_blank" rel="noopener noreferrer" href="' + esc(url.href) + '">' + esc(markdown?.[1] ?? raw) + '</a>' + esc(suffix);
        }
      } catch { /* Vis ugyldig adresse som tekst. */ }
    }
    return esc(part).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  }).join('');
}
