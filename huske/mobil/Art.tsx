import React from 'react'
import Svg, { Path, Circle, Defs, LinearGradient, RadialGradient, Rect, Stop, G } from 'react-native-svg'

const paths: Record<string, string> = {
  today: 'M4 20h16 M2 16h20 M6 16a6 6 0 0 1 12 0 M12 3v3 M3 7l2 2 M21 7l-2 2',
  calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2 M3 10h18 M8 3v4 M16 3v4 M8 15h2 M14 15h2',
  lists: 'M9 6h12 M9 12h12 M9 18h12 M3 6h1 M3 12h1 M3 18h1',
  plus: 'M12 4v16 M4 12h16',
  close: 'M5 5l14 14 M19 5L5 19',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0 M16 16l5 5',
  flag: 'M5 21V4q4-3 8 0t7 0v10q-3 3-7 0t-8 0',
  check: 'M4 12l5 5L20 6',
  case: 'M4 7h16q1 0 1 2v9q0 2-2 2H5q-2 0-2-2V9q0-2 1-2 M8 7V5q0-2 2-2h4q2 0 2 2v2 M3 11q9 5 18 0 M12 13v2',
  home: 'M3 11l9-8 9 8v9H15v-6H9v6H3Z',
  bag: 'M5 8h14l2 13H3Z M9 10V6a3 3 0 0 1 6 0v4',
  heart: 'M12 21C9 18 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-7 10-10 13Z',
  bell: 'M4 17h16l-2-4V9a6 6 0 0 0-12 0v4Z M10 20q2 3 4 0',
  gear: 'M4 7h10 M18 7h2 M4 17h2 M10 17h10 M16 5v4 M8 15v4',
  clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18 M12 7v5l3 2',
  arrow: 'M8 16l8-8 M9 8h7v7',
  sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M5 19l1.5-1.5 M17.5 6.5L19 5',
  inbox: 'M4 13l2-7h12l2 7v5H4Z M4 13h5q0 3 3 3t3-3h5',
  star: 'M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8Z',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  trash: 'M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13',
  people: 'M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6 M3 20q0-6 6-6t6 6 M16 5a3 3 0 0 1 0 6 M17 14q4 0 4 6',
  sort: 'M7 4v16 M4 17l3 3 3-3 M17 20V4 M14 7l3-3 3 3',
  eye: 'M2 12q5-7 10-7t10 7q-5 7-10 7T2 12 M12 9a3 3 0 1 0 0 6a3 3 0 0 0 0-6',
  info: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18 M12 11v6 M12 7.5h.01',
  logout: 'M10 4H5v16h5 M9 12h11 M16 8l4 4-4 4',
  pulse: 'M8 4h8v16H8Z M4 9v6 M20 9v6',
  sync: 'M4 12a8 8 0 0 1 14-5l2 2 M20 4v5h-5 M20 12a8 8 0 0 1-14 5l-2-2 M4 20v-5h5',
  repeat: 'M4 10V8q0-2 2-2h12l-3-3 M20 14v2q0 2-2 2H6l3 3',
  down: 'M5 9l7 7 7-7',
  key: 'M8 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8 M12 12h9v4 M17 12v3',
  qr: 'M4 4h6v6H4Z M14 4h6v6h-6Z M4 14h6v6H4Z M14 14h2v2 M20 14v2 M14 20h2 M19 20h1',
  lock: 'M6 11h12v9H6Z M8.5 11V8a3.5 3.5 0 0 1 7 0v3 M12 15v1.5',
  globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18 M3 12h18 M12 3q-7 9 0 18 M12 3q7 9 0 18',
  steps: 'M4 5v9q0 3 3 3h13 M16 13l4 4-4 4',
}
export function Icon({
  name,
  size = 21,
  color = '#F9F5ED',
}: {
  name: string
  size?: number
  color?: string
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={paths[name]}
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}
export function Fjord() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 400 210" preserveAspectRatio="xMaxYMid slice">
      <Defs>
        <RadialGradient id="warm" cx="73%" cy="59%" rx="62%" ry="62%">
          <Stop stopColor="#F4B458" />
          <Stop offset=".39" stopColor="#9F633C" />
          <Stop offset=".76" stopColor="#392A2B" />
          <Stop offset="1" stopColor="#111115" />
        </RadialGradient>
        <LinearGradient id="fade" x1="0" x2="1" y1="0" y2="0">
          <Stop stopColor="#0B0B0C" />
          <Stop offset=".31" stopColor="#0B0B0C" stopOpacity=".9" />
          <Stop offset=".7" stopColor="#0B0B0C" stopOpacity="0" />
        </LinearGradient>
        <LinearGradient id="water" x1="0" x2="0" y1="0" y2="1">
          <Stop stopColor="#C48450" />
          <Stop offset="1" stopColor="#17141A" />
        </LinearGradient>
        <LinearGradient id="foot" x1="0" x2="0" y1="0" y2="1">
          <Stop stopColor="#0B0B0C" stopOpacity="0" />
          <Stop offset="1" stopColor="#0B0B0C" />
        </LinearGradient>
      </Defs>
      <Rect width="400" height="210" fill="url(#warm)" />
      <Circle cx="291" cy="111" r="31" fill="#FFDA88" />
      <Path
        fill="#B77449"
        d="M70 125L176 76 212 105 232 98 277 129 306 119 326 108 374 76 400 90V155H70Z"
      />
      <Path
        fill="#734839"
        d="M30 90L154 81 192 108 210 106 258 131 293 139 328 118 360 110 400 76V155H30Z"
      />
      <Path
        fill="#492F2B"
        d="M70 100L150 113 180 106 216 131 249 138 275 148 322 136 356 120 400 114V155H70Z"
      />
      <Rect y="150" width="400" height="60" fill="url(#water)" />
      {Array.from({ length: 15 }, (_, i) => (
        <Path
          key={i}
          d={
            'M' +
            (279 + Math.sin(i * 8) * 10) +
            ' ' +
            (151 + i * 2.7) +
            'h' +
            (8 + Math.cos(i) * 8 + i * 1.6)
          }
          stroke="#FFD98C"
          opacity={0.88 - i * 0.05}
          strokeWidth="1.1"
        />
      ))}
      <Path
        fill="#231D20"
        d="M0 94L163 129 202 147 255 156 156 162 0 183ZM400 110L370 134 350 148 302 159 400 164Z"
      />
      <G fill="#131214">
        {Array.from({ length: 27 }, (_, i) => {
          const x = 329 + i * 3,
            h = 9 + Math.abs(Math.sin(i * 32)) * 22 + i * 0.9
          return (
            <Path
              key={i}
              d="M0 0l-4 12 2-1-4 9 3-1-5 11H8l-5-11 3 1-4-9 2 1Z"
              transform={
                'translate(' + x + ' ' + (176 - i * 0.9 - h) + ') scale(' + h / 40 + ' ' + h / 29 + ')'
              }
            />
          )
        })}
      </G>
      <Path fill="#131214" d="M400 146L359 163 328 174 269 188 400 186ZM0 126L258 177 297 210H0Z" />
      <Path
        d="M220 73q5-1 8 4 1-6 7-7 M237 84q4-1 6 2 2-4 5-4"
        stroke="#382522"
        strokeWidth="1.4"
        fill="none"
      />
      <Rect width="400" height="210" fill="url(#fade)" />
      <Rect y="155" width="400" height="55" fill="url(#foot)" />
    </Svg>
  )
}

export function Bear() {
  return (
    <Svg width={92} height={86} viewBox="0 0 100 94" accessible={false}>
      <Defs>
        <LinearGradient id="fur" x1="0" y1="0" x2="0.35" y2="1">
          <Stop offset="0" stopColor="#DB9162" />
          <Stop offset="1" stopColor="#7E432B" />
        </LinearGradient>
      </Defs>
      {[20, 80].map((x) => (
        <G key={x}>
          <Circle cx={x} cy={25} r={17} fill="#955034" />
          <Circle cx={x} cy={25} r={11} fill="#FFDCAA" />
        </G>
      ))}
      <Path d="M11 49C11 -9 89 -9 89 49C94 101 6 101 11 49Z" fill="url(#fur)" />
      <Path d="M26 56C26 22 74 22 74 56C90 89 10 89 26 56" fill="#FFE5BD" />
      {[40, 60].map((x) => (
        <G key={x}>
          <Circle cx={x} cy={46} r={3.8} fill="#261714" />
          <Circle cx={x - 1} cy={45} r={1} fill="white" />
        </G>
      ))}
      <Path d="M40 58C40 50 60 50 60 58Q50 72 40 58" fill="#562D20" />
      <Path
        d="M50 63v3 M37 64Q41 74 50 66Q59 74 63 64"
        stroke="#562D20"
        strokeWidth={2}
        fill="none"
        strokeLinecap="round"
      />
    </Svg>
  )
}
