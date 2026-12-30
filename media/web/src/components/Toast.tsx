import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

type Kind = 'info' | 'success' | 'error';
interface ToastItem {
  id: number;
  kind: Kind;
  text: string;
  /** Playing its exit animation (motion.css) before it is removed. */
  leaving?: boolean;
}
const EXIT_MS = 220; // --dur-2, som .toast.is-leaving i motion.css
type Notify = (text: string, kind?: Kind) => void;

const Ctx = createContext<Notify>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const notify = useCallback<Notify>((text, kind = 'info') => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs.slice(-3), { id, kind, text }]);
    const ttl = kind === 'error' ? 6000 : 3500;
    setTimeout(() => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, leaving: true } : x))), ttl);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), ttl + EXIT_MS);
  }, []);
  return (
    <Ctx.Provider value={notify}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast glass toast--${t.kind} ${t.leaving ? 'is-leaving' : ''}`}>
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): Notify {
  return useContext(Ctx);
}
