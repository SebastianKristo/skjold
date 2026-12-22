import { all } from "./ledger";
import { plans } from "./Subscriptions";
import { trades } from "./Finn";
export const people = ["Sebastian", "Nora", "Emil"];
export type LocalSettings = {
  user: string;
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
  return data.names.includes(n) && members(data, n).includes(user) ? n : all;
}
