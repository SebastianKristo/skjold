import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, View } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";
import { Button, T } from "./ui";
import type { FinanceRequest } from "./finance";

export function AndroidOriginal({ receiptId }: { receiptId: string }) {
  const [page, change] = useState(0);
  const [file, set] = useState<{ uri: string; pages: number }>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    set(undefined);
    const api = requireOptionalNativeModule<{ finance: FinanceRequest }>(
      "FinansControls",
    );
    async function load() {
      const raw = await api?.finance("receiptFile", {
        receiptId,
        page: String(page),
      });
      const value = JSON.parse(raw || "");
      if (!value.uri?.startsWith("data:image/")) throw Error();
      if (active) set(value);
    }
    load().catch(() => {
      if (active) fail(true);
    });
    return () => {
      active = false;
    };
  }, [page, receiptId]);
  if (failed) return <T color="#fff">Kunne ikke vise originalkvitteringen.</T>;
  if (!file) return <ActivityIndicator color="#fff" />;
  return (
    <View style={{ flex: 1 }}>
      <Image
        source={{ uri: file.uri }}
        resizeMode="contain"
        style={{ flex: 1 }}
        accessibilityLabel="Originalkvittering"
      />
      {file.pages > 1 && (
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            padding: 22,
          }}
        >
          <Button disabled={!page} on={() => change(page - 1)}>
            <T color={page ? "#fff" : "#888"}>Forrige</T>
          </Button>
          <T color="#fff">
            {page + 1} av {file.pages}
          </T>
          <Button disabled={page + 1 >= file.pages} on={() => change(page + 1)}>
            <T color={page + 1 < file.pages ? "#fff" : "#888"}>Neste</T>
          </Button>
        </View>
      )}
    </View>
  );
}
