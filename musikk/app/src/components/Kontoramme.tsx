import type { ReactNode } from 'react';

export type RammeProps = {
  children: ReactNode;
  demo?: () => void;
  opptatt: boolean;
  server?: () => void;
  login?: () => void;
  meny?: () => void;
  lokal?: () => void;
  aktiv?: 'server' | 'login' | 'meny';
};
export const skrivebord = false;
export function Kontoramme({ children }: RammeProps) {
  return <>{children}</>;
}
