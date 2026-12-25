import { requireOptionalNativeModule } from "expo-modules-core";
import type { FinanceRequest } from "./finance";

export const api = {
  async useSkjoldDevice(origin: string, token: string, profile: { id?: unknown }) {
    const controls = requireOptionalNativeModule<{finance: FinanceRequest}>("FinansControls");
    if (!controls || typeof profile?.id !== "string" || !profile.id) throw Error("Mangler Finans-konto");
    const status = await controls.finance("studio", { origin, token, id: profile.id });
    if (status !== "connected") throw Error("Kunne ikke koble til Finans");
  },
};
