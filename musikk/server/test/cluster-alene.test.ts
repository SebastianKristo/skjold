import { describe, expect, it } from 'vitest';
import { aleneMs, loadClusterConfig } from '../src/cluster/config.js';

const KEY = 'k'.repeat(32);

describe('klyngen: ventetid før et sted tar over alene', () => {
  it('60 s med to steder, 180 s med tre', () => {
    const to = loadClusterConfig({ KLANG_CLUSTER_NODE: 'hjem', KLANG_CLUSTER_PEERS: 'hjem=http://100.64.0.1:4748,stromstad=http://100.64.0.2:4748', KLANG_CLUSTER_KEY: KEY })!;
    expect(to.aloneMs).toBe(60_000);
    const tre = loadClusterConfig({ KLANG_CLUSTER_NODE: 'hjem', KLANG_CLUSTER_PEERS: 'hjem=http://100.64.0.1:4748,toten=http://100.64.0.3:4748,stromstad=http://100.64.0.2:4748', KLANG_CLUSTER_KEY: KEY })!;
    expect(tre.aloneMs).toBe(180_000);
  });

  it('KLANG_CLUSTER_ALENE_SEK overstyrer, men aldri under 20 s', () => {
    expect(aleneMs('90', 2)).toBe(90_000);
    expect(aleneMs('5', 3)).toBe(20_000);
    expect(aleneMs('', 3)).toBe(180_000);
    expect(aleneMs('tull', 2)).toBe(60_000);
  });
});
