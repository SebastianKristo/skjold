// Inngangen til appen: Android-widgetene trenger en bakgrunnsoppgave som er registrert før appen starter.
import { Platform } from 'react-native';

if (Platform.OS === 'android') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { registerWidgetTaskHandler } = require('react-native-android-widget');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  registerWidgetTaskHandler(require('./src/androidWidget').widgetTaskHandler);
}

import './src/bakgrunn';
import 'expo-router/entry';
