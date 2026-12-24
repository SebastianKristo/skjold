import { examples, serviceIndex } from "./ServiceCard";
import { answer } from "./data";
export type Turn = {
  id: string;
  q: string;
  reply?: string;
  failed?: boolean;
  stageText?: string;
  hits?: import("./Core").Hit[];
  greeting?: string;
  model: string;
  local?: boolean;
  elapsedMs?: number;
  generation?: { tokensPerSecond: number; demo: boolean };
  file?: string;
  sample: boolean;
  blocked?: string;
};
export type Chat = {
  id: string;
  title: string;
  turns: Turn[];
  pinned?: boolean;
  project?: string;
};
export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const snippets = [
  [
    "Sorter avtaler",
    "JavaScript",
    "const neste = avtaler\n  .filter(a => a.start > Date.now())\n  .sort((a,b) => a.start - b.start)\n  .slice(0, 3);",
    "Velger de tre neste avtalene i tidsrekkefølge.",
  ],
  [
    "Summer utgifter",
    "Python",
    "from decimal import Decimal\n\ntotal = sum(Decimal(k['beløp'])\n            for k in kjøp)\nprint(f'{total:.2f} kr')",
    "Legger sammen beløp fra en liste med kjøp.",
  ],
  [
    "Spor en pakke",
    "JSON",
    '{\n  "carrier": "Posten",\n  "status": "På vei",\n  "eta": "16.00–18.00"\n}',
    "Et eksempel på data som kan vises i pakkekortet.",
  ],
];
export function result(t: Turn) {
  const idx = serviceIndex(t.q),
    data = answer(t.q),
    template = examples[idx];
  const code = snippets.find((x) => t.q === "Forklar koden · " + x[0]);
  const graph = idx === 1 && data.chart;
  let text = code
    ? code[3]
    : t.blocked
      ? "Velg " + t.blocked + " i Skjold Cloud og prøv igjen."
      : graph
        ? data.title + "\n" + data.body
        : template
          ? template.slice(2).join("\n")
          : t.file
            ? "Vedlegget «" +
              t.file +
              "» vises som et eksempel. Ingen filer er lest."
            : /hei|hallo/i.test(t.q)
              ? (t.greeting ??
                "Hei! Jeg kan vise deg eksempler fra kalenderen, finne pakker og vise filer. Hva vil du se først?")
              : "I denne demoen kan du prøve «Hvordan blir været i Oslo?» eller velge et eksempel under Tjenester.";
  if (!code && idx === 1 && !graph)
    text = data.rows
      .map((p) => p.name + " · " + p.eta + "\n" + p.detail)
      .join("\n");
  if(t.reply!==undefined)return {idx,data,text:t.reply,code:undefined,graph:false,template:undefined};
  return { idx, data, text, code, graph, template };
}

export function completeTurn(chat: Chat, id: string, elapsedMs: number): Chat {
  if (!chat.turns.some((t) => t.id === id)) return chat;
  return {
    ...chat,
    turns: chat.turns.map((t) =>
      t.id !== id
        ? t
        : {
            ...t,
            elapsedMs,
            // Illustrative throughput only. Never infer token counts from rendered text.
            generation:
              t.local && !t.blocked
                ? { tokensPerSecond: 32.8, demo: true }
                : undefined,
          },
    ),
  };
}
