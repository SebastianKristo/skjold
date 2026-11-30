import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { FILTYPER } from './logikk/filtyper';

/** Velg en fil på telefonen (eller i iCloud, Google Disk …) og åpne den i Skjold Kontor. */
export async function velgFraTelefonen() {
  const r = await DocumentPicker.getDocumentAsync({ type: FILTYPER.map((t) => t.mime), copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.[0]) return;
  const a = r.assets[0];
  router.push({ pathname: '/mottatt', params: { fil: a.uri, navn: a.name, mime: a.mimeType ?? '' } });
}

