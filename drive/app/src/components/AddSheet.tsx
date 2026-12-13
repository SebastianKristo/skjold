import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import { newFolder, newProject, scanDocument } from '../actions';
import { baseName } from '../core/paths';
import { toast } from '../store';
import { enqueue, pickFiles, pickPhotos, takePhoto } from '../uploads';
import { openSheet, RoundAction, SheetHead } from './Sheet';
import { kontorNå, nyIKontor, SLAG } from '../kontor';
import { nyLåstMappe } from './Laast';

// «+»: last opp, bilder, ta bilde, skann, ny mappe og nytt prosjekt. Til mappen du står i (ellers Min Drive).

export function addMenu(dir: string) {
  openSheet((close) => {
    const run = (fn: () => Promise<unknown>) => () => {
      close();
      setTimeout(() => { fn().catch((x: Error) => toast(x.message)); }, Platform.OS === 'web' ? 0 : 300);
    };
    const items = [
      { icon: 'upload' as const, label: 'Last opp filer', color: '#e0705a', on: run(async () => enqueue(dir, await pickFiles())) },
      { icon: 'image' as const, label: 'Bilder og video', color: '#b04a9a', on: run(async () => enqueue(dir, await pickPhotos())) },
      { icon: 'camera' as const, label: 'Ta bilde', color: '#5fb3a1', on: run(async () => enqueue(dir, await takePhoto())) },
      { icon: 'scan' as const, label: 'Skann dokument', color: '#7a8cff', on: run(() => scanDocument(dir)) },
      { icon: 'folderPlus' as const, label: 'Ny mappe', color: '#f0c46a', on: run(() => newFolder(dir)) },
      { icon: 'lock' as const, label: 'Ny låst mappe', color: '#d9a441', on: run(async () => { await nyLåstMappe(dir); }) },
      { icon: 'project' as const, label: 'Nytt prosjekt', color: '#d9a441', on: run(async () => { const p = await newProject(); if (p) router.push({ pathname: '/prosjekt', params: { id: p.id } }); }) },
      // Skjold Kontor (bare når det er satt opp på serveren).
      ...kontorNå().ny.map((slag) => ({ icon: SLAG[slag].ikon, label: SLAG[slag].navn, color: SLAG[slag].farge, on: run(() => nyIKontor(slag, dir)) })),
    ];
    return (
      <View>
        <SheetHead title="Legg til" subtitle={dir === '/' ? 'I Min Drive' : `I ${baseName(dir)}`} onClose={close} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', rowGap: 18, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 14 }}>
          {items.map((x) => (
            <View key={x.label} style={{ width: '33%', alignItems: 'center' }}>
              <RoundAction icon={x.icon} label={x.label} color={x.color} onPress={x.on} size={60} />
            </View>
          ))}
        </View>
      </View>
    );
  });
}
