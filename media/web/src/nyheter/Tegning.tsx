// Tegningene i «Hva er nytt». Egne, enkle motiver i Skjold-stil: mørke flater, gull aksent, lys tekst.
// Samme motiver finnes i Apple-appen (NyheterArk.swift) og Android-appen (Nyheter.kt).
import type { ReactNode } from 'react';

const GULL = '#D9A441';
const GULL_LYS = '#F0C46A';
const LYS = '#F2F2EE';
const FLATE = '#1C1C1E';
const FLATE_2 = '#2A2A2C';
const DEMPET = '#8B8B86';

export function Tegning({ navn }: { navn: string }) {
  const svg = (barn: ReactNode) => (
    <svg viewBox="0 0 240 200" className="nyh__svg" aria-hidden="true">
      {barn}
    </svg>
  );
  switch (navn) {
    case 'bevegelse':
      // Et kort som trykkes ned (to omriss bak) og et ark som glir opp
      return svg(
        <g>
          <rect x="34" y="40" width="92" height="124" rx="14" fill="none" stroke={DEMPET} strokeOpacity=".35" strokeWidth="2" />
          <rect x="40" y="46" width="80" height="112" rx="12" fill="none" stroke={DEMPET} strokeOpacity=".6" strokeWidth="2" />
          <rect x="46" y="52" width="68" height="100" rx="10" fill={FLATE_2} />
          <rect x="46" y="52" width="68" height="64" rx="10" fill={GULL} />
          <path d="M72 74v20l17-10z" fill="#0B0B0C" />
          <rect x="54" y="126" width="44" height="6" rx="3" fill={LYS} />
          <rect x="54" y="138" width="30" height="5" rx="2.5" fill={DEMPET} />
          <rect x="140" y="78" width="72" height="104" rx="16" fill={FLATE_2} />
          <rect x="166" y="86" width="20" height="4" rx="2" fill={DEMPET} />
          <rect x="152" y="102" width="48" height="6" rx="3" fill={LYS} />
          <rect x="152" y="114" width="36" height="5" rx="2.5" fill={DEMPET} />
          <rect x="152" y="154" width="48" height="14" rx="7" fill={GULL_LYS} />
          <path d="M176 44v22M168 58l8 8 8-8" stroke={GULL_LYS} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" transform="rotate(180 176 55)" />
        </g>,
      );
    case 'innlogging':
      // Skjold-merket på en knapp, med et felt over
      return svg(
        <g>
          <rect x="40" y="36" width="160" height="128" rx="20" fill={FLATE_2} />
          <rect x="58" y="56" width="124" height="22" rx="8" fill={FLATE} stroke={DEMPET} strokeOpacity=".5" />
          <circle cx="72" cy="67" r="4" fill={DEMPET} />
          <rect x="82" y="64" width="54" height="6" rx="3" fill={DEMPET} />
          <rect x="58" y="96" width="124" height="28" rx="14" fill={LYS} />
          {[0, 1, 2, 3, 4].map((k) => (
            <rect key={k} x={76 + k * 6} y="103" width="4" height={[7, 11, 14, 11, 7][k]} rx="1" fill={k === 2 ? GULL : '#0B0B0C'} />
          ))}
          <rect x="112" y="107" width="54" height="6" rx="3" fill="#0B0B0C" />
          <rect x="86" y="138" width="68" height="5" rx="2.5" fill={DEMPET} />
        </g>,
      );
    case 'veiviser':
      // Steg med haker langs en linje
      return svg(
        <g>
          <rect x="30" y="98" width="180" height="4" rx="2" fill={FLATE_2} />
          <rect x="30" y="98" width="104" height="4" rx="2" fill={GULL} />
          {[44, 88, 132, 176].map((x, k) => (
            <g key={x}>
              <circle cx={x} cy="100" r="15" fill={k < 2 ? GULL : k === 2 ? FLATE : FLATE_2} stroke={k === 2 ? GULL_LYS : 'none'} strokeWidth="3" />
              {k < 2 && <path d={`M${x - 6} 100.5l4 4 8-9`} stroke="#0B0B0C" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />}
            </g>
          ))}
          <rect x="62" y="134" width="116" height="7" rx="3.5" fill={LYS} />
          <rect x="80" y="148" width="80" height="5" rx="2.5" fill={DEMPET} />
          <rect x="88" y="50" width="64" height="22" rx="11" fill={FLATE_2} />
          <rect x="100" y="58" width="40" height="6" rx="3" fill={GULL_LYS} />
        </g>,
      );
    case 'fanelinje':
      // Telefon der fanelinjen er krympet til én rund knapp
      return svg(
        <g>
          <rect x="70" y="14" width="100" height="186" rx="22" fill={FLATE} />
          <rect x="76" y="20" width="88" height="180" rx="17" fill={FLATE_2} />
          {[34, 74, 114].map((y) => (
            <g key={y}>
              <rect x="84" y={y} width="32" height="32" rx="6" fill={y === 34 ? GULL : '#3A3A3C'} />
              <rect x="122" y={y + 6} width="34" height="6" rx="3" fill={LYS} />
              <rect x="122" y={y + 17} width="24" height="5" rx="2.5" fill={DEMPET} />
            </g>
          ))}
          <circle cx="98" cy="172" r="13" fill="#3A3A3C" stroke={LYS} strokeOpacity=".25" />
          <path d="M92 172.5 98 167l6 5.5v6h-12z" fill={GULL_LYS} />
          <path d="M178 120v34M170 146l8 8 8-8" stroke={GULL_LYS} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>,
      );
    case 'tastatur':
      // Piltastene og ⌘K
      return svg(
        <g>
          {[
            [56, 110, '←'],
            [146, 110, '→'],
          ].map(([x, y, t]) => (
            <g key={String(t)}>
              <rect x={Number(x)} y={Number(y)} width="40" height="40" rx="9" fill={FLATE_2} stroke={LYS} strokeOpacity=".15" />
              <text x={Number(x) + 20} y={Number(y) + 27} textAnchor="middle" fontSize="20" fill={LYS} fontFamily="var(--font)">
                {t}
              </text>
            </g>
          ))}
          <rect x="101" y="110" width="40" height="40" rx="9" fill={FLATE_2} stroke={LYS} strokeOpacity=".15" />
          <text x="121" y="137" textAnchor="middle" fontSize="20" fill={DEMPET} fontFamily="var(--font)">↓</text>
          <rect x="62" y="44" width="54" height="44" rx="10" fill={GULL} />
          <text x="89" y="73" textAnchor="middle" fontSize="20" fontWeight="600" fill="#0B0B0C" fontFamily="var(--font)">⌘</text>
          <rect x="124" y="44" width="54" height="44" rx="10" fill={GULL_LYS} />
          <text x="151" y="73" textAnchor="middle" fontSize="20" fontWeight="600" fill="#0B0B0C" fontFamily="var(--font)">K</text>
          <text x="76" y="176" textAnchor="middle" fontSize="12" fill={DEMPET} fontFamily="var(--font-mono)">−10 s</text>
          <text x="166" y="176" textAnchor="middle" fontSize="12" fill={GULL_LYS} fontFamily="var(--font-mono)">+30 s</text>
        </g>,
      );
    case 'peker':
      // Et kort som løfter seg under en penn
      return svg(
        <g>
          <rect x="44" y="62" width="58" height="86" rx="9" fill={FLATE_2} />
          <rect x="140" y="62" width="58" height="86" rx="9" fill={FLATE_2} />
          <rect x="88" y="44" width="66" height="98" rx="10" fill={GULL} />
          <ellipse cx="121" cy="160" rx="30" ry="5" fill="#000" opacity=".35" />
          <path d="M112 84v22l18-11z" fill="#0B0B0C" />
          <path d="M150 22l26-12 6 12-26 12z" fill={LYS} />
          <path d="M150 22l6 12-12 4z" fill={GULL_LYS} />
          <circle cx="138" cy="42" r="3" fill={GULL_LYS} />
        </g>,
      );
    case 'brett':
      // Sammenleggbar telefon halvveis åpen: video øverst, kontroller nederst
      return svg(
        <g>
          <path d="M60 112 L88 30 H178 L150 112 Z" fill={FLATE} />
          <path d="M66 108 L91 36 H171 L146 108 Z" fill="#000" />
          <path d="M80 94 L98 44 H160 L142 94 Z" fill={GULL} opacity=".9" />
          <path d="M114 62v20l14-10z" fill="#0B0B0C" />
          <rect x="60" y="112" width="120" height="66" rx="8" fill={FLATE} />
          <rect x="66" y="118" width="108" height="54" rx="5" fill={FLATE_2} />
          <rect x="76" y="130" width="88" height="4" rx="2" fill="#3A3A3C" />
          <rect x="76" y="130" width="52" height="4" rx="2" fill={GULL_LYS} />
          <circle cx="120" cy="154" r="8" fill={LYS} />
          <rect x="117" y="150" width="2.4" height="8" rx="1" fill="#0B0B0C" />
          <rect x="121" y="150" width="2.4" height="8" rx="1" fill="#0B0B0C" />
          <circle cx="96" cy="154" r="4" fill={DEMPET} />
          <circle cx="144" cy="154" r="4" fill={DEMPET} />
        </g>,
      );
    default:
      return svg(
        <g>
          {[0, 1, 2, 3, 4].map((k) => (
            <rect key={k} x={78 + k * 18} y="60" width="12" height={[40, 60, 80, 60, 40][k]} rx="2" fill={k === 2 ? GULL : LYS} />
          ))}
        </g>,
      );
  }
}
