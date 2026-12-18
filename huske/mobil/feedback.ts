import { Platform } from 'react-native'
import * as H from 'expo-haptics'

let last = 0
export function feedback(kind: 'choice' | 'complete' | 'action' = 'choice') {
  const now = Date.now()
  if (Platform.OS === 'web' || now - last < 75) return
  last = now
  const pulse =
    Platform.OS === 'android'
      ? H.performAndroidHapticsAsync(
          kind === 'complete'
            ? H.AndroidHaptics.Confirm
            : kind === 'action'
            ? H.AndroidHaptics.Context_Click
            : H.AndroidHaptics.Segment_Tick
        )
      : kind === 'complete'
      ? H.notificationAsync(H.NotificationFeedbackType.Success)
      : kind === 'action'
      ? H.impactAsync(H.ImpactFeedbackStyle.Light)
      : H.selectionAsync()
  void pulse.catch(() => {})
}
