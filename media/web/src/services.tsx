import { useState, useEffect } from 'react';
import { request } from './api/client';
type Style = {
  wordmark: string;
  mark: string;
  favicon: string;
  background: string;
  accent: string;
  badges: boolean;
  badgeLeft: boolean;
  guideMinutes: number;
  liveRecent: boolean;
  descriptions: boolean;
  recaps: boolean;
};
let value: Partial<Style> = {};
const listeners = new Set<() => void>();
export function useStyle() {
  const [state, set] = useState(value);
  useEffect(() => {
    const update = () => set(value);
    listeners.add(update);
    update();
    return () => {
      listeners.delete(update);
    };
  }, []);
  return state;
}
export async function refreshStyle() {
  const data = await request<Style>('/api/media-style', { anonymous: true });
  const root = document.documentElement;
  if (data.accent)
    root.style.setProperty(
      '--accent-rgb',
      data.accent
        .slice(1)
        .match(/../g)!
        .map((n) => parseInt(n, 16))
        .join(',')
    );
  else root.style.removeProperty('--accent-rgb');
  root.classList.toggle('hide-quality', !data.badges);
  root.classList.toggle('right-quality', data.badgeLeft);
  root.style.setProperty('--media-login', data.background ? 'url("' + data.background + '")' : 'url(/fjord.jpg)');
  document.getElementById('media-icon')?.remove();
  if (data.favicon) {
    const icon = document.createElement('link');
    icon.id = 'media-icon';
    icon.rel = 'icon';
    icon.href = data.favicon;
    document.head.append(icon);
  }
  value = data;
  listeners.forEach((f) => f());
}
export function ServerBrand({ children }: { children: React.ReactNode }) {
  const s = useStyle();
  return s.mark || s.wordmark ? (
    <span
      style={{ display: 'flex', alignItems: 'center', gap: 10, maxWidth: 190, overflow: 'hidden', whiteSpace: 'nowrap' }}
    >
      {s.mark && <img width={28} height={28} alt="" src={s.mark} />}
      <b>{s.wordmark || 'SKJOLD'}</b>
    </span>
  ) : (
    children
  );
}
export function Translate({ text }: { text: string }) {
  const { descriptions } = useStyle();
  const [result, set] = useState(''),
    [busy, wait] = useState(false);
  if (!descriptions) return null;
  return (
    <div>
      <button
        className="btn"
        disabled={busy}
        onClick={async () => {
          if (result) {
            set('');
            return;
          }
          wait(true);
          try {
            set(
              (await request<{ text: string }>('/api/media-ai', { method: 'POST', body: { task: 'descriptions', text } }))
                .text
            );
          } catch (e) {
            set((e as Error).message);
          } finally {
            wait(false);
          }
        }}
      >
        {busy ? 'Oversetter …' : result ? 'Skjul' : 'Oversett med KI til norsk'}
      </button>
      {result && <p>{result}</p>}
    </div>
  );
}
