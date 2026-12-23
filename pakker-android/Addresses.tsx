import { resolveAddresses } from "./trackingAddresses";
import React, { useState } from "react";
import { TextInput, View, Switch, useWindowDimensions } from "react-native";
import { ChevronDown, ChevronUp, MapPin, Store } from "lucide-react-native";
import { type Parcel, type Addresses, type Address, kind } from "./data";
import { T, Tap } from "./ui";
import { useTheme } from "./theme";

const fields = {
  person: "Navn",
  street: "Gateadresse",
  zip: "Postnummer",
  town: "Poststed",
  country: "Land",
};
const roles = {
  sender: "Avsender",
  recipient: "Mottaker",
  delivery: "Leveringsadresse",
};
type Role = keyof typeof roles;
const keys = Object.keys(fields) as (keyof Address)[];
function lines(a?: Address) {
  return [a?.street, [a?.zip, a?.town].filter(Boolean).join(" "), a?.country]
    .filter(Boolean)
    .join("\n");
}
export function cleanAddresses(input: Addresses): Addresses | undefined {
  const result: Addresses = {};
  for (const role of Object.keys(roles) as Role[]) {
    const entry: Address = {};
    for (const key of keys) {
      const value = input[role]?.[key]?.trim();
      if (value) entry[key] = value;
    }
    if (Object.keys(entry).length) result[role] = entry;
  }
  return Object.keys(result).length ? result : undefined;
}

function example(p: Parcel, pickup: boolean): Addresses {
  const norway = p.step != null;
  return {
    sender: {
      person: p.name,
      street: norway ? "Eksempelveien 12" : "12 Example Street",
      town: p.origin,
      country: norway ? "Nederland" : "USA",
    },
    recipient: {
      person: "Sebastian",
      street: norway ? "Eksempelgata 8B" : "8B Example Avenue",
      town: norway ? "Bergen" : "Brooklyn, NY",
      zip: norway ? "5003" : "11201",
      country: norway ? "Norge" : "USA",
    },
    delivery: pickup
      ? {
          person: norway ? "Hentested · Sentrum" : "IKEA Brooklyn",
          street: norway ? "Demogata 4" : "4 Demo Street",
          zip: norway ? "5014" : "11231",
          town: norway ? "Bergen" : "Brooklyn, NY",
          country: norway ? "Norge" : "USA",
        }
      : undefined,
  };
}
export function AddressPanel({ p }: { p: Parcel }) {
  const { muted, soft, dark } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const pickup = p.pickup || kind(p) === "shop";
  const demo = !p.addresses && !p.posten && !p.local;
  const data = demo
    ? example(p, !!pickup)
    : resolveAddresses(p.posten?.addresses, p.addresses);
  const dest = data.delivery ?? (pickup ? undefined : p.addresses?.recipient);
  const Icon = pickup ? Store : MapPin;
  return (
    <View style={{ gap: 18 }}>
      <View
        style={{
          flexDirection: "row",
          padding: 18,
          gap: 12,
          backgroundColor: soft,
          borderRadius: 22,
        }}
      >
        <Icon size={21} color={dark ? "#ff915b" : "#b74d0d"} />
        <View style={{ flex: 1, gap: 7 }}>
          <T size={13} color={muted}>
            {pickup ? "Hentested" : "Leveringsadresse"}
            {demo ? " · Eksempel" : ""}
          </T>
          {data.delivery?.person && (
            <T font="extra" size={16}>
              {data.delivery.person}
            </T>
          )}
          <T font="bold" size={16}>
            {lines(dest) || "Ikke oppgitt"}
          </T>
        </View>
      </View>
      <View
        style={{
          flexDirection: width < 350 || fontScale > 1.25 ? "column" : "row",
          gap: 14,
        }}
      >
        {(["sender", "recipient"] as const).map((role) => (
          <View
            key={role}
            style={{
              flexGrow: 1,
              flexBasis: width < 350 || fontScale > 1.25 ? "auto" : 0,
              minWidth: 0,
              paddingLeft: 12,
              borderLeftWidth: 2,
              borderLeftColor: dark ? "#383c45" : "#dce0e7",
              gap: 5,
            }}
          >
            <T size={13} color={muted}>
              {roles[role]}
            </T>
            <T font="extra">{data[role]?.person || "Ikke oppgitt"}</T>
            {!!lines(data[role]) && (
              <T size={14} color={muted}>
                {lines(data[role])}
              </T>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

export function AddressEditor({
  automatic,
  value,
  onChange,
}: {
  automatic?: Addresses;
  value: Addresses;
  onChange: (a: Addresses) => void;
}) {
  const { s, muted, ink, soft } = useTheme();
  const [open, show] = useState(false);
  const [role, select] = useState<Role>("recipient");
  const Toggle = open ? ChevronUp : ChevronDown;
  return (
    <View style={{ gap: 12 }}>
      <Tap
        label="Avsender og mottaker"
        on={() => show(!open)}
        style={{
          ...s.row,
          backgroundColor: soft,
          borderRadius: 18,
          padding: 15,
        }}
      >
        <MapPin size={20} color={ink} />
        <View style={s.grow}>
          <T font="bold">Avsender og mottaker</T>
          <T size={13} color={muted}>
            Adresser · Valgfritt
          </T>
        </View>
        <Toggle size={19} color={muted} />
      </Tap>
      {open && (
        <>
          <View style={s.row}>
            <View style={s.grow}>
              <T>Annen leveringsadresse</T>
            </View>
            <Switch
              accessibilityLabel="Annen leveringsadresse"
              value={!!value.delivery}
              onValueChange={(enabled) => {
                onChange({ ...value, delivery: enabled ? {} : undefined });
                select(enabled ? "delivery" : "recipient");
              }}
            />
          </View>
          <View style={{ ...s.row, gap: 5 }}>
            {(["recipient", "sender", "delivery"] as const).map((r) =>
              r === "delivery" && !value.delivery ? null : (
                <Tap
                  key={r}
                  flex
                  selected={r === role}
                  on={() => select(r)}
                  style={{
                    backgroundColor: r === role ? ink : soft,
                    borderRadius: 22,
                    alignItems: "center",
                    justifyContent: "center",
                    minHeight: 44,
                  }}
                >
                  <T size={13} color={r === role ? soft : ink}>
                    {r === "delivery" ? "Levering" : roles[r]}
                  </T>
                </Tap>
              ),
            )}
          </View>
          {keys.map((key) => (
            <TextInput
              style={s.input}
              key={role + key}
              accessibilityLabel={roles[role] + " · " + fields[key]}
              placeholder={automatic?.[role]?.[key] || fields[key]}
              placeholderTextColor={muted}
              maxLength={key === "zip" ? 14 : 100}
              autoCorrect={false}
              value={value[role]?.[key] ?? ""}
              onChangeText={(text) =>
                onChange({ ...value, [role]: { ...value[role], [key]: text } })
              }
            />
          ))}
          <T size={13} color={muted}>
            {automatic
              ? "Tomme felt bruker opplysninger fra transportøren. "
              : ""}
            Adressene lagres lokalt og følger ikke med når du deler sporingen.
          </T>
        </>
      )}
    </View>
  );
}
