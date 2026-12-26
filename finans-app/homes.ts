import { all } from "./ledger";
import { plans } from "./Subscriptions";
import { trades } from "./Finn";
import { people } from "./profiler";
export { people };
export type LocalSettings = {
  user: string;
  receiptTopics?: Record<string, import("./topics").TopicState>;
  homePhotos?: Record<string,string>;
  hiddenHomes?: Record<string, string[]>;
  defaults: Record<string, string>;
  shared: { name: string; members: string[] }[];
  personal: Record<
    string,
    {
      plans: typeof plans;
      trades: typeof trades;
      planNote: string;
      read: boolean;
    }
  >;
};
export const settings: LocalSettings = {
  user: people[0],
  defaults: {},
  shared: [],
  personal: {},
};
export function members(data: LocalSettings, house: string) {
  return data.shared.find((h) => h.name === house)?.members ?? [people[0]];
}
export function initialHome(
  data: LocalSettings & { names: string[] },
  user: string,
) {
  const n = data.defaults[user];
  return data.names.includes(n) &&
    members(data, n).includes(user) &&
    !data.hiddenHomes?.[user]?.includes(n)
    ? n
    : all;
}

// Lokale demo-eiendommer lagrer oppretteren først i medlemslisten.
export function removeLocalHome<
  T extends LocalSettings & {
    names: string[];
    entries: import("./ledger").Entry[];
    queue: import("./ledger").Entry[];
  },
>(data: T, name: string): T {
  const group = members(data, name);
  if (!data.names.includes(name) || !group.includes(data.user)) return data;
  const owner = group[0] === data.user;
  const affected = (u: string) => owner || u === data.user;
  const detach = (e: import("./ledger").Entry) =>
    owner && e.folder === name
      ? { ...e, folder: "Uten eiendom", unassignedUser: data.user }
      : e;
  return {
    ...data,
    homePhotos: owner && data.homePhotos ? Object.fromEntries(Object.entries(data.homePhotos).filter(([n]) => n !== name)) : data.homePhotos,
    names: owner ? data.names.filter((n) => n !== name) : data.names,
    shared: owner
      ? data.shared.filter((h) => h.name !== name)
      : data.shared.map((h) =>
          h.name !== name
            ? h
            : {
                ...h,
                members: group.filter((u) => u !== data.user),
              },
        ),
    entries: data.entries.map(detach),
    queue: data.queue.map(detach),
    defaults: Object.fromEntries(
      Object.entries(data.defaults).map(([u, n]) => [
        u,
        affected(u) && n === name ? all : n,
      ]),
    ),
    hiddenHomes: Object.fromEntries(
      Object.entries(data.hiddenHomes ?? {}).map(([u, list]) => [
        u,
        affected(u) ? list.filter((n) => n !== name) : list,
      ]),
    ),
  };
}
