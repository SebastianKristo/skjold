import type { ReactNode } from 'react';

export type RammeProps = { children: ReactNode; demo?: () => void; opptatt: boolean };
export const skrivebord = false;
export function Kontoramme({ children }: RammeProps) {
  return <>{children}</>;
}
