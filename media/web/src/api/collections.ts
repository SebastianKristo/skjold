// Samlinger (docs/API.md «Samlinger»): personlige og serverens.
import { request } from './client';
import type { CollectionDetail, CollectionsResponse } from './types';

const id = encodeURIComponent;

export const collections = {
  /** Alle samlinger brukeren ser; med `itemId` får hver samling `contains`. */
  list: (itemId?: string, signal?: AbortSignal) => request<CollectionsResponse>('/api/collections', { query: { itemId }, signal }),
  get: (collectionId: string, signal?: AbortSignal) => request<CollectionDetail>(`/api/collections/${id(collectionId)}`, { signal }),
  create: (body: { name: string; description?: string | null; kind?: 'personal' | 'server'; itemIds?: string[] }) =>
    request<CollectionDetail>('/api/collections', { method: 'POST', body }),
  update: (collectionId: string, body: { name?: string; description?: string | null }) =>
    request<CollectionDetail>(`/api/collections/${id(collectionId)}`, { method: 'PATCH', body }),
  remove: (collectionId: string) => request<{ ok: true }>(`/api/collections/${id(collectionId)}`, { method: 'DELETE' }),
  addItems: (collectionId: string, itemIds: string[]) =>
    request<CollectionDetail>(`/api/collections/${id(collectionId)}/items`, { method: 'POST', body: { itemIds } }),
  removeItems: (collectionId: string, itemIds: string[]) =>
    request<CollectionDetail>(`/api/collections/${id(collectionId)}/items`, { method: 'DELETE', query: { ids: itemIds } }),
};
