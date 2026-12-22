export type Mode = "Bilag" | "Kalender" | "Offentlig";
export type PurchaseRef = { receiptId: string } | { txId: number };
export type Scope = {
  folders: { id: number; name: string }[];
  summary: string;
};
export function labQuery(
  mode: Mode,
  raw: string,
  options: {
    folder: string;
    account: string;
    info: Scope;
    model: string;
    web: boolean;
    chatId?: string;
    previous?: PurchaseRef;
    requestId: string;
  },
) {
  const q = raw.trim();
  if (!q || q.length > 300) throw Error("Skriv mellom 1 og 300 tegn.");
  if (mode === "Kalender") {
    if (
      !/^hva har jeg i kalenderen (i dag|i morgen|denne uka|neste uke)\??$/i.test(
        q,
      )
    )
      throw Error(
        "Velg et tidsrom under Kalender. Her kan du bare lese avtaler.",
      );
    return {
      action: "calendar",
      body: {
        text: q,
        module: "calendar",
        webSearch: false,
        requestId: options.requestId,
      },
    };
  }
  if (mode === "Bilag") {
    if (options.account !== "Alle kontoer")
      throw Error(
        "Lab støtter ikke bilagssøk for én konto. De lokale treffene beholder kontofilteret.",
      );
    const matches = options.info.folders.filter(
      (f) => f.name === options.folder,
    );
    const all = options.folder === "Alle eiendommer";
    if (
      !all &&
      (matches.length !== 1 ||
        !Number.isSafeInteger(matches[0].id) ||
        matches[0].id <= 0)
    )
      throw Error("Fant ingen entydig bolig i Lab. Søket ble stoppet.");
    return {
      action: "receipt",
      body: {
        q,
        ...(all &&
        options.previous &&
        /^(?:hva (?:kostet|kosta) (?:det|den)|hvilken dato var det|når var det|hvor mye betalte jeg da|hva kjøpte jeg da|hvor var det|.*\b(?:der og da|der da|den gangen|på den kvitteringen))\s*[?.!]*$/i.test(
          q,
        )
          ? { previous: options.previous }
          : {}),
        scope: all ? null : { module: "boliger", home_id: matches[0].id },
      },
    };
  }
  if (
    /kvitter|bilag|kjøpte|kjøpene|beløp|kalender|avtalene|konto|transaksjon|lønna|utgifter|brukte jeg|mine |mitt |min |passord|vedlegg|@|\d{8}/i.test(
      q,
    )
  )
    throw Error("Dette kan være privat. Velg Bilag eller Kalender.");
  return {
    action: "chat",
    body: {
      model: options.model,
      webSearch: options.web ? "auto" : false,
      myData: false,
      messages: [{ role: "user", content: q }],
      ...(options.chatId ? { chatId: options.chatId } : {}),
    },
  };
}
