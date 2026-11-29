import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import QRCode from 'qrcode';

/** QR-kode tegnet som SVG (lyse moduler på mørk bakgrunn passer ikke alle lesere, så den er mørk på lys). */
export function Qr({ value, size = 200 }: { value: string; size?: number }) {
  const { d, n } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const m = qr.modules;
    let path = '';
    for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.get(x, y)) path += `M${x + 2} ${y + 2}h1v1h-1z`;
    return { d: path, n: m.size + 4 };
  }, [value]);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} accessibilityLabel="QR-kode">
      <Rect width={n} height={n} rx={1.5} fill="#f2f2ee" />
      <Path d={d} fill="#0b0b0c" />
    </Svg>
  );
}
