import React from 'react'
import { Image, View, Text } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import type { Connection } from './calendar'
import { avatarSource, type profile } from './cloud'
import { harRing, ringBuer, ringMaal } from './ring'

/*
 * Profilmerket. Bildet hentes fra Skjold Cloud-kontoen gjennom serveren brukeren er koblet til.
 * Skjold-ringen vises bare når økten er startet med Skjold. Uten bilde vises forbokstavene.
 * Ringen står stille; den animeres ikke.
 */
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
  const source = avatarSource(identity?.avatar, connection)
  const uri = source?.uri
  React.useEffect(() => {
    if (!failed) return
    const timer = setTimeout(() => fail(''), 60000)
    return () => clearTimeout(timer)
  }, [failed])
  const ring = harRing(identity, connection)
  const diameter = ring ? ringMaal(size).inni : size
  const c = size / 2
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={ring ? 'Profilbilde for ' + identity!.name + ', logget inn med Skjold' : 'Profil, ikke logget inn'}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={c} cy={c} r={diameter / 2} fill="#262428" />
        {ring &&
          ringBuer(size).map((b) => (
            <Circle
              key={b.farge}
              cx={c}
              cy={c}
              r={b.r}
              stroke={b.farge}
              strokeWidth={ringMaal(size).tykk}
              strokeLinecap="butt"
              fill="none"
              strokeDasharray={b.strek}
              transform={'rotate(' + b.roter + ' ' + c + ' ' + c + ')'}
            />
          ))}
        {!initials && (
          <Path
            d="M30 19a6 6 0 1 1-12 0 6 6 0 1 1 12 0M13 34c2-10 20-10 22 0"
            fill="none"
            stroke="#FAF8F3"
            strokeWidth="2"
            strokeLinecap="round"
            transform={'scale(' + size / 48 + ')'}
          />
        )}
      </Svg>
      {initials && (
        <Text allowFontScaling={false} style={{ fontFamily: 'HankenGrotesk-SemiBold', fontSize: size * 0.31, color: '#FAF8F3' }}>
          {initials}
        </Text>
      )}
      {source && uri && failed !== uri && (
        <Image
          key={uri}
          source={source}
          onError={() => fail(uri)}
          accessibilityIgnoresInvertColors
          style={{
            position: 'absolute',
            width: diameter,
            height: diameter,
            borderRadius: diameter / 2,
          }}
        />
      )}
    </View>
  )
}
