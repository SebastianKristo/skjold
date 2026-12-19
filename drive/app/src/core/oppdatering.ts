import type { DriveClient } from './client';

export async function oppdateringsside(client: DriveClient, app: 'drive' | 'kontor') {
  const { apps } = await client.req<{ apps: { id: string; url?: string | null }[] }>('/api/apps');
  const lab = apps.find(a => a.id === 'lab')?.url;
  if (!lab?.startsWith('https://')) throw new Error('Skjoldlab mangler en sikker adresse i Skjold Cloud.');
  return new URL('/oppdater/' + app, lab).href;
}
