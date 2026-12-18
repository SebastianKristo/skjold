import React from 'react'
import { Image, View, Text } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import type { Connection } from './calendar'
import type { profile } from './cloud'

const ring = ['#F0C46A', '#E0705A', '#B04A9A', '#7A8CFF', '#5FB3A1']
export function Profile({
  identity,
  connection,
  size = 44,
}: {
  identity: ReturnType<typeof profile>
  connection: Connection | null
  size?: number
}) {
  const initials = identity?.name
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase()
  const [failed, fail] = React.useState('')
  const uri = identity?.avatar && connection ? connection.origin + identity.avatar : ''
  const diameter = size * 0.79
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 48 48" style={{ position: 'absolute' }}>
        <Circle cx="24" cy="24" r="20" fill="#262428" />
        {ring.map((color, i) => (
          <Circle
            key={color}
            cx="24"
            cy="24"
            r="22"
            stroke={color}
            strokeWidth="2.5"
            fill="none"
            strokeDasharray={[24.96, 114]}
            transform={'rotate(' + (72 * i - 122.5) + ' 24 24)'}
          />
        ))}
        {!initials && (
          <Path
            d="M30 19a6 6 0 1 1-12 0 6 6 0 1 1 12 0M13 34c2-10 20-10 22 0"
            fill="none"
            stroke="#FAF8F3"
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}
      </Svg>
      {initials && (
        <Text style={{ fontFamily: 'Sora_600SemiBold', fontSize: size * 0.31, color: '#FAF8F3' }}>
          {initials}
        </Text>
      )}
      {!!uri && connection && failed !== uri && (
        <Image
          key={uri}
          source={{ uri, headers: { Authorization: 'Bearer ' + connection.token }, cache: 'reload' }}
          onError={() => fail(uri)}
          style={{ position: 'absolute', width: diameter, height: diameter, borderRadius: diameter / 2 }}
        />
      )}
    </View>
  )
}
