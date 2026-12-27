import { Slot } from 'expo-router'
import { View } from 'react-native'
import App from '../App'
// Appen har sin egen navigasjon. Rutene under finnes bare for å ta imot lenker, så de er tomme.
export default function Rot() {
  return <View style={{ flex: 1 }}><View style={{ display: 'none' }}><Slot /></View><App /></View>
}
