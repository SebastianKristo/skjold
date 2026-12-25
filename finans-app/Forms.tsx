import { medFeil } from "./haptics";
import { GlimtMerke } from "./GlimtMerke";
import { LinearGradient } from "expo-linear-gradient";
import { Button, usePalette } from "./ui";
import { identify } from "./merchant";
import { Logo } from "./ui";
import { requireOptionalNativeModule } from "expo-modules-core";
import { getImage, recognize, storeImage, deleteImage } from "./reader";
import { mergeReceiptPages, receiptCategory } from "./receiptLines";
import { parseReceipt } from "./receipt";
import { useEffect, useRef } from "react";
import { ActivityIndicator } from "react-native";
import * as Docs from "expo-document-picker";
import {
  ChevronDown,
  FileText,
  Mail,
  Layers,
  LockKeyhole,
  FolderOpen,
  Files,
} from "lucide-react-native";
import { accounts, local } from "./ledger";
import React, { useState } from "react";
import { Image, View, TextInput, Platform, ScrollView } from "react-native";
import {
  Camera,
  ImagePlus,
  ReceiptText,
  Plus,
  X,
  Check,
} from "lucide-react-native";
import * as Picker from "expo-image-picker";
import { categories, Entry, money, day } from "./ledger";
import { Action, Field, gray, s, T, Options, Round } from "./ui";
const camera = requireOptionalNativeModule<{
  scanDocuments?: () => Promise<string[] | null>;
}>("FinansControls");
export async function pickImage(camera: boolean) {
  if (
    camera &&
    Platform.OS !== "web" &&
    !(await Picker.requestCameraPermissionsAsync()).granted
  )
    throw Error("Kamera");
  const result = await (
    camera ? Picker.launchCameraAsync : Picker.launchImageLibraryAsync
  )({ quality: 0.95, cameraType: Picker.CameraType.back });
  return result.canceled ? undefined : result.assets[0].uri;
}
export function Scan({
  cloudMail,
  review,
  batch,
  scope,
  processing,
}: {
  review: (source: string, uri?: string) => void;
  batch?: (rows: Entry[]) => void;
  scope: { folder: string; account: string };
  cloudMail?: { state: string };
  processing: (busy: boolean) => void;
}) {
  const { s, gray, coral, ink, light } = usePalette();
  const [error, showError] = useState("");
  const fail = medFeil(showError);
  const [photos, stage] = useState<string[]>([]);
  const [long, setLong] = useState(false);
  const [series, seriesMode] = useState(false);
  const [progress, report] = useState(0);
  const running = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function processImages() {
    if (!batch || running.current || !photos.length) return;
    running.current = true;
    processing(true);
    fail("");
    const ready: Entry[] = [];
    const stored: string[] = [];
    try {
      let index = 0;
      for (const group of long ? [photos] : photos.map((uri) => [uri])) {
        const pages: string[] = [],
          ids: string[] = [];
        for (const uri of group) {
          report(++index);
          pages.push(await recognize(uri).catch(() => ""));
          if (!alive.current) throw Error();
          const pageId = Date.now() + "-" + Math.random().toString(36).slice(2);
          await storeImage(pageId, uri);
          stored.push(pageId);
          ids.push(pageId);
        }
        const parsed = parseReceipt(mergeReceiptPages(pages));
        const id = ids[0];
        ready.push({
          ...scope,
          id,
          imageId: id,
          pageIds: ids.slice(1),
          merchant: parsed.merchant || "",
          location: parsed.location || "",
          project: "",
          date: parsed.date?.split(".").reverse().join("-") || day(),
          category: receiptCategory(parsed.merchant || "", parsed.items),
          items: parsed.items.length
            ? parsed.items
            : [{ name: "Kjøp", price: parsed.total || 0 }],
          receipt: false,
          source: "Serie",
          receiptTotal: parsed.total,
          missingDate: !parsed.date,
        });
        if (!alive.current) throw Error();
      }
      batch(ready);
    } catch {
      await Promise.all(stored.map((id) => deleteImage(id).catch(() => {})));
      if (alive.current)
        fail("Kunne ikke lagre serien. Sjekk lagringsplassen og prøv igjen.");
    } finally {
      running.current = false;
      if (alive.current) {
        processing(false);
        report(0);
      }
    }
  }
  async function pick(mode: string) {
    fail("");
    try {
      let images: string[] = [];
      if (mode === "Kamera") {
        const scans =
          batch && Platform.OS === "ios"
            ? await camera?.scanDocuments?.()
            : null;
        if (scans) {
          images = scans;
          if (!series) setLong(images.length > 1);
        } else {
          const uri = await pickImage(true);
          if (uri) images = [uri];
        }
      } else {
        const result =
          mode === "Filer"
            ? await Docs.getDocumentAsync({
                type: "image/*",
                multiple: !!batch,
              })
            : await Picker.launchImageLibraryAsync({
                quality: 0.95,
                allowsMultipleSelection: !!batch,
                selectionLimit: 0,
              });
        if (!result.canceled) images = result.assets.map((asset) => asset.uri);
      }
      if (!images.length) return;
      if (batch && (series || images.length > 1)) {
        seriesMode(true);
        stage((prev) => [...new Set([...prev, ...images])]);
      } else review(mode, images[0]);
    } catch {
      fail("Kunne ikke åpne kvitteringen. Prøv et annet bilde.");
    }
  }
  if (progress)
    return (
      <View style={s.block}>
        <ActivityIndicator />
        <T>
          Leser bilde {progress} av {photos.length} …
        </T>
      </View>
    );
  if (series)
    return (
      <View style={s.block}>
        <T bold>
          {long ? "Lang kvittering" : "Flere kvitteringer"} · {photos.length}{" "}
          bilder
        </T>
        <T color={gray} size={14}>
          {long
            ? "Ta bilder fra toppen og ned. La to varelinjer overlappe. Sjekk overgangen før du godkjenner."
            : "Ett bilag per bilde. Vi foreslår kategori og legger alle til gjennomgang."}
        </T>
        <Options
          values={["Én lang", "Flere bilag"]}
          current={long ? "Én lang" : "Flere bilag"}
          set={(v) => setLong(v === "Én lang")}
        />
        {!!photos.length && (
          <ScrollView horizontal contentContainerStyle={{ gap: 10 }}>
            {photos.map((uri, i) => (
              <View key={uri}>
                <Image
                  source={{ uri }}
                  style={{ width: 100, height: 135, borderRadius: 14 }}
                />
                <View style={{ position: "absolute", right: 2, top: 2 }}>
                  <Round
                    icon={X}
                    label={"Fjern bilde " + (i + 1)}
                    on={() => stage(photos.filter((p) => p !== uri))}
                  />
                </View>
              </View>
            ))}
          </ScrollView>
        )}
        <Action
          solid
          title={photos.length ? "Ta neste bilde" : "Ta første bilde"}
          icon={Camera}
          on={() => pick("Kamera")}
        />
        <View style={s.row}>
          <Action
            solid
            secondary
            icon={ImagePlus}
            title="Bilder"
            on={() => pick("Bilder")}
          />
          <Action
            solid
            secondary
            icon={FileText}
            title="Filer"
            on={() => pick("Filer")}
          />
        </View>
        {error && <T color={coral}>{error}</T>}
        {photos.length ? (
          <Action
            solid
            icon={Check}
            title={
              long
                ? "Les som én kvittering"
                : "Les og kategoriser (" + photos.length + ")"
            }
            on={processImages}
          />
        ) : (
          <Action
            solid
            secondary
            title="Tilbake"
            on={() => seriesMode(false)}
          />
        )}
      </View>
    );
  return (
    <View style={s.block}>
      <Button label="Skann med Glimt" on={() => pick("Kamera")}>
        <LinearGradient
          colors={["#f98a67", "#f2c14e", "#56c4ae", "#9780ed", "#ff9378"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ borderRadius: 28, padding: 1.5 }}
        >
          <View
            style={[
              s.row,
              s.center,
              {
                backgroundColor: light ? "#191921" : "#f9f8fc",
                minHeight: 51,
                borderRadius: 27,
              },
            ]}
          >
            <GlimtMerke size={28} />
            <T bold size={15} color={light ? "#fff" : "#15151a"}>
              Skann med Glimt
            </T>
          </View>
        </LinearGradient>
      </Button>
      {batch && (
        <View style={[s.row, { alignItems: "stretch" }]}>
          {[
            {
              title: "Lang kvittering",
              hint: "Flere bilder av samme kvittering",
              Icon: ReceiptText,
              color: "#b9ead9",
              single: true,
            },
            {
              title: "Skann flere",
              hint: "Ett bilag per kvittering",
              Icon: Layers,
              color: "#c3ceff",
              single: false,
            },
          ].map(({ title, hint, Icon, color, single }) => (
            <Button
              key={title}
              label={title + ". " + hint}
              style={[
                s.grow,
                s.center,
                {
                  backgroundColor: color,
                  borderRadius: 23,
                  paddingVertical: 15,
                  paddingHorizontal: 8,
                  minHeight: 126,
                },
              ]}
              on={() => {
                setLong(single);
                seriesMode(true);
              }}
            >
              <View style={[s.center, { gap: 5 }]}>
                <Icon size={26} color="#151b30" />
                <T
                  bold
                  size={14}
                  color="#151b30"
                  style={{ textAlign: "center" }}
                >
                  {title}
                </T>
                <T size={13} color="#303750" style={{ textAlign: "center" }}>
                  {hint}
                </T>
              </View>
            </Button>
          ))}
        </View>
      )}
      <T bold size={13} color={gray}>
        Hent fra
      </T>
      <View style={s.row}>
        <Action
          solid
          secondary
          icon={ImagePlus}
          title="Bilder"
          on={() => pick("Bilder")}
        />
        <Action
          solid
          secondary
          icon={FolderOpen}
          title="Filer"
          on={() => pick("Filer")}
        />
      </View>
      {cloudMail ? (
        <View style={{ gap: 6, paddingVertical: 8 }}>
          <View style={[s.row, { gap: 6 }]}>
            <Mail color={ink} size={17} />
            <T bold size={14}>
              E-post fra Skjold Cloud
            </T>
          </View>
          <T size={13} color={gray}>
            {cloudMail.state === "ready"
              ? "Lab henter bilag hvert tiende minutt. Se gjennom dem i Finans på nett."
              : cloudMail.state === "unsupported"
                ? "Serveren støtter ikke e-post fra Cloud ennå."
                : cloudMail.state === "disabled"
                  ? "Gi Finans tilgang til e-post på Skjold-kontoen din."
                  : cloudMail.state === "unlinked"
                    ? "Koble Lab til Skjold-kontoen din for å hente bilag."
                    : cloudMail.state === "error"
                      ? "Henting mislyktes. Sjekk import i Finans på nett."
                      : "Venter på neste sjekk i Lab."}
          </T>
        </View>
      ) : (
        <View style={[s.row, s.center, { flexWrap: "wrap" }]}>
          <T bold size={11} color={gray}>
            DEMO
          </T>
          <Button label="Prøv vedlegg fra e-post" on={() => review("E-post")}>
            <View style={[s.row, { minHeight: 44, gap: 5 }]}>
              <Mail color={ink} size={16} />
              <T size={13}>E-postvedlegg</T>
            </View>
          </Button>
          <Button label="Bruk eksempelkvittering" on={() => review("Eksempel")}>
            <View style={[s.row, { minHeight: 44, gap: 5 }]}>
              <Files color={ink} size={16} />
              <T size={13}>Eksempel</T>
            </View>
          </Button>
        </View>
      )}
      <View style={[s.row, s.center, { gap: 5 }]}>
        <LockKeyhole size={14} color={gray} />
        <T size={12} color={gray}>
          Bilder leses på telefonen
        </T>
      </View>
      {error && <T color={coral}>{error}</T>}
    </View>
  );
}
export function Editor({
  entry,
  canScan,
  names,
  photo,
  save,
  remove,
}: {
  entry: Entry;
  canScan: boolean;
  names: string[];
  photo?: string;
  save: (e: Entry) => void;
  remove?(): void;
}) {
  const { s, coral, ink, gray, green, light, bg, card } = usePalette();
  const [openChoice, chooseGroup] = useState<string>();
  const panel = {
    padding: 15,
    borderRadius: 24,
    backgroundColor: card,
    gap: 12,
  };
  const [draft, set] = useState({ ...entry, date: local(entry.date) }),
    [items, change] = useState(
      entry.items.map((i) => ({
        name: i.name,
        price: i.price ? (i.price / 100).toFixed(2).replace(".", ",") : "",
      })),
    ),
    [err, showErr] = useState(""),
    [del, confirm] = useState(false);
  const fail = medFeil(showErr);
  const lines = items.map((i) => ({
    name: i.name.trim(),
    price: Math.round(Number(i.price.replace(",", ".")) * 100),
  }));
  const amount = lines.reduce((a, b) => a + b.price, 0);
  const [uri, show] = useState<string>(),
    [busy, wait] = useState(false),
    [notice, note] = useState(""),
    [expected, expect] = useState<number>(),
    [expanded, expand] = useState(false);
  const version = useRef(0);
  async function read(path: string) {
    const run = ++version.current;
    show(path);
    wait(true);
    note("");
    fail("");
    expect(undefined);
    try {
      const pages = [await recognize(path)];
      if (path === photo)
        for (const id of entry.pageIds ?? []) {
          const page = await getImage(id);
          if (!page) throw Error();
          pages.push(await recognize(page));
        }
      const result = parseReceipt(mergeReceiptPages(pages));
      if (run !== version.current) return;
      set((prev) => ({
        ...prev,
        merchant: result.merchant || prev.merchant,
        category:
          prev.category === "Annet"
            ? receiptCategory(result.merchant || "", result.items)
            : prev.category,
        date: result.date || prev.date,
        location: result.location || prev.location,
      }));
      if (result.items.length)
        change(
          result.items.map((item) => ({
            name: item.name,
            price: (item.price / 100).toFixed(2).replace(".", ","),
          })),
        );
      else if (result.total)
        change([
          {
            name: "Kjøp",
            price: (result.total / 100).toFixed(2).replace(".", ","),
          },
        ]);
      expect(result.total);
      note(
        result.items.length
          ? "Kontroller varelinjene før du lagrer."
          : result.total
            ? "Fant bare totalbeløpet. Kontroller opplysningene."
            : "Fant ingen priser. Prøv et tydeligere bilde eller fyll ut selv.",
      );
    } catch {
      if (run === version.current)
        note("Kunne ikke lese bildet. Prøv igjen eller fyll ut selv.");
    } finally {
      if (run === version.current) wait(false);
    }
  }
  useEffect(() => {
    if (canScan && photo) read(photo);
    return () => {
      version.current++;
    };
  }, [photo, canScan]);
  async function choose(camera: boolean) {
    try {
      const path = await pickImage(camera);
      if (path) read(path);
    } catch {
      note("Kunne ikke åpne bildet. Sjekk tilgangen i Innstillinger.");
    }
  }
  async function submit() {
    if (busy) return;
    if (!draft.merchant.trim()) return fail("Fyll ut butikk eller betaler.");
    const date = draft.date.split(".").reverse().join("-");
    const d = new Date(date + "T12:00:00Z");
    if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== date)
      return fail("Skriv en gyldig dato som DD.MM.ÅÅÅÅ.");
    if (
      items.some((i) => !/^\d{1,9}([.,]\d{1,2})?$/.test(i.price)) ||
      lines.some((i) => !i.name || i.price <= 0)
    )
      return fail("Oppgi varenavn og positiv pris med inntil to desimaler.");
    const row = {
      ...draft,
      date,
      merchant: draft.merchant.trim(),
      bankTotal: undefined,
      items: lines,
    };
    if (uri && !(uri === photo && entry.pageIds?.length)) {
      row.pageIds = undefined;
      wait(true);
      const id = Date.now() + "-" + Math.random().toString(36).slice(2);
      try {
        await storeImage(id, uri);
      } catch {
        wait(false);
        fail(
          "Bildet kunne ikke lagres. Kontroller lagringsplassen og prøv igjen.",
        );
        return;
      }
      row.imageId = id;
      row.receipt = true;
      row.source = "Bilde";
    }
    save(row);
  }
  return (
    <View style={s.block}>
      {canScan && (
        <View style={panel}>
          <View style={s.row}>
            <Image
              source={require("./glimt-merke.png")}
              style={{ width: 28, height: 28 }}
            />
            <View style={s.grow}>
              <T bold>Skann kvittering</T>
              <T size={13} color={gray}>
                Glimt fyller ut kjøpet for deg.
              </T>
            </View>
          </View>
          {!busy && (
            <View style={s.row}>
              {[true, false].map((camera) => {
                const Icon = camera ? Camera : ImagePlus;
                const color = camera ? "#12372e" : ink;
                return (
                  <Button
                    key={String(camera)}
                    label={camera ? "Ta bilde av kvittering" : "Velg bilde"}
                    style={s.grow}
                    on={() => choose(camera)}
                  >
                    <View
                      style={[
                        s.row,
                        s.center,
                        {
                          backgroundColor: camera
                            ? "#aae9d3"
                            : s.field.backgroundColor,
                          borderRadius: 26,
                          minHeight: 50,
                          gap: 6,
                          paddingHorizontal: 6,
                        },
                      ]}
                    >
                      <Icon size={19} color={color} />
                      <T bold size={15} color={color} style={{ flexShrink: 1 }}>
                        {camera ? "Ta bilde" : "Velg bilde"}
                      </T>
                    </View>
                  </Button>
                );
              })}
            </View>
          )}
          {uri && (
            <View style={s.row}>
              <View style={s.grow}>
                <Image
                  source={{ uri }}
                  resizeMode="contain"
                  style={{
                    height: expanded ? 330 : 98,
                    borderRadius: 12,
                    backgroundColor: "#19191d",
                  }}
                />
              </View>
              {busy ? (
                <ActivityIndicator color="white" />
              ) : (
                <Action
                  secondary
                  title={expanded ? "Forminsk" : "Forstørr"}
                  on={() => expand(!expanded)}
                />
              )}
            </View>
          )}
          <T color={gray} size={13}>
            {busy
              ? "Leser varelinjer …"
              : notice || "Bildet leses på telefonen og lagres med kjøpet."}
          </T>
          {expected !== undefined && amount !== expected && (
            <T color={coral}>
              Kvitteringen viser {money(expected)}. Summen av varelinjene er{" "}
              {money(amount)}.
            </T>
          )}
        </View>
      )}
      {!canScan && entry.source === "Serie" && (
        <>
          {entry.missingDate && (
            <T color={coral}>
              Dato mangler. Kontroller datoen før godkjenning.
            </T>
          )}
          {entry.items.length === 1 && entry.items[0].name === "Kjøp" && (
            <T color={coral}>Fant ingen varelinjer. Legg til varene manuelt.</T>
          )}
          {entry.receiptTotal !== undefined &&
            amount !== entry.receiptTotal && (
              <T color={coral}>
                Kvitteringen viser {money(entry.receiptTotal)}. Varelinjene
                summerer til {money(amount)}.
              </T>
            )}
        </>
      )}
      {!!entry.pageIds?.length && (!uri || uri === photo) && (
        <>
          <T bold>
            {entry.pageIds.length + 1} bilder · Kontroller overlapp og totalsum
          </T>
          <ScrollView horizontal contentContainerStyle={{ gap: 10 }}>
            {photo && (
              <Image
                source={{ uri: photo }}
                resizeMode="contain"
                style={{ width: 230, height: 330 }}
              />
            )}
            {entry.pageIds.map((id) => (
              <ExtraImage key={id} id={id} />
            ))}
          </ScrollView>
        </>
      )}
      {!canScan && photo && !entry.pageIds?.length && (
        <Image
          source={{ uri: photo }}
          resizeMode="contain"
          style={{ height: 320, width: "100%" }}
        />
      )}
      <View style={panel}>
        <T bold>Kjøpsdetaljer</T>
        {identify(draft.merchant) && (
          <View style={s.row}>
            <Logo entry={{ ...entry, merchant: draft.merchant }} />
            <T bold>{identify(draft.merchant)?.navn}</T>
          </View>
        )}
        {(["merchant", "date", "location"] as const).map((k, i) => (
          <Field
            key={k}
            name={["Butikk eller betaler", "Dato", "Sted (valgfritt)"][i]}
            placeholder={
              ["F.eks. KIWI", "DD.MM.ÅÅÅÅ", "By eller butikkavdeling"][i]
            }
            value={draft[k]}
            onChangeText={(v) => set({ ...draft, [k]: v })}
          />
        ))}
      </View>
      <View style={panel}>
        <View style={s.between}>
          <T bold>Varer</T>
          <T size={13} color={gray}>
            Pris i kroner
          </T>
        </View>
        {items.map((line, i) => (
          <View key={i} style={s.row}>
            {(["name", "price"] as const).map((k) => (
              <TextInput
                accessibilityLabel={
                  (k === "price" ? "Pris" : "Vare") + " " + (i + 1)
                }
                key={k}
                style={[
                  s.field,
                  {
                    flex: k === "name" ? 1.6 : 1,
                    paddingHorizontal: 10,
                    textAlign: k === "price" ? "right" : "left",
                  },
                ]}
                keyboardType={k === "price" ? "decimal-pad" : "default"}
                placeholder={k === "name" ? "Vare" : "0,00"}
                placeholderTextColor={gray}
                value={line[k]}
                onChangeText={(v) =>
                  change(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
                }
              />
            ))}
            {items.length > 1 && (
              <Round
                label="Fjern vare"
                icon={X}
                on={() => change(items.filter((_, j) => i !== j))}
              />
            )}
          </View>
        ))}
        <Action
          solid
          secondary
          icon={Plus}
          title="Legg til vare"
          on={() => change([...items, { name: "", price: "" }])}
        />
        <View style={s.between}>
          <T bold>Totalt</T>
          <T bold size={22}>
            {Number.isFinite(amount) ? money(amount) : "—"}
          </T>
        </View>
      </View>
      <View style={panel}>
        <T bold>Hvor hører kjøpet til?</T>
        {(
          [
            ["folder", "Eiendom", names],
            ["account", "Konto", accounts],
            ["category", "Kategori", categories],
          ] as const
        ).map(([key, title, values]) => (
          <View key={key}>
            <Button
              label={title + ", " + (draft[key] || "Velg")}
              on={() => chooseGroup(openChoice === key ? undefined : key)}
            >
              <View style={[s.row, { minHeight: 48 }]}>
                <T size={14} color={gray}>
                  {title}
                </T>
                <T size={15} bold style={{ flex: 1, textAlign: "right" }}>
                  {draft[key] || "Velg"}
                </T>
                <ChevronDown
                  size={18}
                  color={gray}
                  style={{
                    transform: [
                      { rotate: openChoice === key ? "180deg" : "0deg" },
                    ],
                  }}
                />
              </View>
            </Button>
            {openChoice === key && (
              <Options
                current={draft[key]}
                values={values}
                set={(v) => {
                  set({ ...draft, [key]: v });
                  chooseGroup(undefined);
                }}
              />
            )}
          </View>
        ))}
        <Field
          name="Prosjekt eller undermappe (valgfritt)"
          value={draft.project}
          onChangeText={(project) => set({ ...draft, project })}
        />
      </View>
      {err && <T color={coral}>{err}</T>}
      <Action
        solid
        title={
          !canScan && !entry.receipt
            ? "Godkjenn kvittering"
            : remove
              ? "Lagre endringer"
              : "Lagre transaksjon"
        }
        icon={Check}
        on={submit}
      />
      {remove && (
        <Action
          solid
          secondary
          title={del ? "Bekreft sletting" : "Slett transaksjon"}
          on={() => (del ? remove() : confirm(true))}
        />
      )}
    </View>
  );
}

function ExtraImage({ id }: { id: string }) {
  const [uri, setUri] = useState<string>();
  useEffect(() => {
    getImage(id)
      .then(setUri)
      .catch(() => {});
  }, [id]);
  return uri ? (
    <Image
      source={{ uri }}
      resizeMode="contain"
      style={{ width: 230, height: 330 }}
    />
  ) : (
    <T>Bilde utilgjengelig</T>
  );
}
