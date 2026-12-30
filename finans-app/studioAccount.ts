import { requireOptionalNativeModule } from "expo-modules-core";
import type { FinanceRequest } from "./finance";
import type { Utsteder } from "./kjennemerke";

const controls = () =>
  requireOptionalNativeModule<{
    finance: FinanceRequest;
    // Bare iPhone og iPad.
    sharedDomain?: () => Promise<string>;
    saveSharedDomain?: (domain: string) => Promise<boolean>;
  }>("FinansControls");

export const api = {
  async lesFellesDomene() {
    const module = controls();
    if (!module?.sharedDomain) throw Error("Mangler delt lager");
    return module.sharedDomain();
  },
  async lagreFellesDomene(domene: string) {
    const module = controls();
    if (!module?.saveSharedDomain) throw Error("Mangler delt lager");
    return module.saveSharedDomain(domene);
  },
  // Ett kall til en lokal server, bare hvis sertifikatet kommer fra denne utstederen.
  async laast(fields: Record<string, string>) {
    const module = controls();
    if (!module) throw Error("Mangler innfødt modul");
    return module.finance("laast", fields);
  },
  async useSkjoldDevice(origin: string, token: string, profile: { id?: unknown }, utsteder: Utsteder | null) {
    const module = controls();
    if (!module || typeof profile?.id !== "string" || !profile.id) throw Error("Mangler Finans-konto");
    const status = await module.finance("studio", { origin, token, id: profile.id, ...utsteder });
    if (status === "issuer") throw Error(status);
    if (status !== "connected") throw Error("Kunne ikke koble til Finans");
  },
};
