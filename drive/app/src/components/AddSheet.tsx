import { Pressable } from './Trykk';
import { T } from './ui';
import { Icon } from './Icon';
import { colors, radius } from '../theme';
import { Platform, View } from 'react-native';
import { router } from 'expo-router';
import { newFolder, newProject, scanDocument } from '../actions';
import { baseName } from '../core/paths';
import { toast } from '../store';
import { enqueue, pickFiles, pickPhotos, takePhoto } from '../uploads';
import { openSheet, RoundAction, SheetHead, SheetGroup, SheetLabel, SheetRow } from './Sheet';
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
        <Pressable onPress={items[0]!.on} accessibilityRole="button" accessibilityLabel="Last opp filer"
          style={{ marginHorizontal: 16, padding: 18, borderRadius: radius.lg, backgroundColor: '#ffbb8b', flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ flex: 1 }}>
            <T weight="bold" size={17} color="#351e17">Last opp filer</T>
            <T size={13} color="#5b3426" style={{ marginTop: 3 }}>Fra denne enheten</T>
          </View>
          <View style={{ padding: 12, backgroundColor: '#fff1d9', borderRadius: 16, transform: [{rotate: '-7deg'}] }}>
            <Icon name="upload" color="#703723" size={27} />
          </View>
        </Pressable>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginHorizontal: 16, marginTop: 10 }}>
          {items.slice(1,4).map(x => <RoundAction key={x.label} icon={x.icon} label={x.label} color={x.color} onPress={x.on} />)}
        </View>
        <SheetLabel>Opprett</SheetLabel>
        <SheetGroup>
          {items.slice(4).map(x => <SheetRow key={x.label} icon={x.icon} title={x.label} onPress={x.on}
            right={<Icon name="chevronRight" size={16} color={colors.dim} />} />)}
        </SheetGroup>
      </View>
    );
  });
}
