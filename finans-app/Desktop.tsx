import React from "react";
import {
  LayoutDashboard,
  ArrowLeftRight,
  ReceiptText,
  ChartColumn,
  Repeat,
  House,
  ShoppingBag,
  Wallet,
  Settings,
  Bell,
  Search,
  ArrowUpRight,
  Plus,
  ScanLine,
  Download,
} from "lucide-react-native";
import { FinanceIcon, Logo, usePalette } from "./ui";
import {
  Entry,
  day,
  month,
  local,
  money,
  sum,
  total,
  categories,
  accounts,
} from "./ledger";
import { annual, next } from "./schedule";
import type { Plan } from "./Subscriptions";
const links = [
  ["Oversikt", "Oversikt", LayoutDashboard],
  ["Poster", "Transaksjoner", ArrowLeftRight],
  ["Kvitteringer", "Kvitteringer", ReceiptText],
  ["Glimt", "Spør Glimt", Search],
  ["Abonnementer", "Abonnement", Repeat],
  ["Innsikt", "Innsikt", ChartColumn],
  ["Mapper", "Eiendommer", House],
  ["Finn", "Finn-handler", ShoppingBag],
  ["Kontoer", "Kontoer", Wallet],
  ["Profil", "Innstillinger", Settings],
] as const;
type Nav = (page: string) => void;
export function WebNav({
  screen,
  go,
  count,
  side,
}: {
  screen: string;
  go: Nav;
  count: number;
  side: number;
}) {
  const { ink, card, pale, gray, blue, coral, light } = usePalette();
  return (
    <nav className="fin rail" style={{ width: side, background: card }}>
      <style>{`
.fin{font:14px Medium,sans-serif;color:${ink};--muted:${gray};--line:${light ? "#e3e8f1" : "#343641"};--tile:${card};--pale:${pale};--blue:${blue}}
.fin *{box-sizing:border-box}.fin button,.fin select,.fin input{font:inherit;cursor:pointer;color:inherit;background:transparent;border:0;padding:0;min-width:0}.fin button,.fin .row,.fin.rail strong,.fin.bar{display:flex;align-items:center;gap:10px}.fin button:hover,.fin select:hover{filter:brightness(.93);background-color:var(--pale);color:var(--blue)}
.fin.rail{position:absolute;inset:0 auto 0 0;border-right:1px solid var(--line);display:flex;flex-direction:column;gap:5px;padding:24px 14px;box-sizing:border-box;overflow:auto}
.rail strong{font:20px Bold;letter-spacing:-.8px;padding:0 6px 26px}.rail button{border-radius:13px;min-height:46px;padding:0 12px;color:var(--muted)}
.fin .selected{background:var(--pale);color:var(--blue);font-family:Bold}
.fin .badge{margin-left:auto;background:#ffddd6;color:#9b2f1f;padding:2px 8px;border-radius:14px;font:12px Bold}
.fin.bar{padding:17px 3%;border-bottom:1px solid var(--line);justify-content:space-between}.fin .row{flex-wrap:wrap}.fin .spread{justify-content:space-between}
.fin .pill,.fin select,.fin input{background:var(--tile);border:1px solid var(--line);padding:10px 14px;border-radius:13px;font-size:13px}.fin select{color-scheme:${light ? "light" : "dark"}}.fin input{cursor:text;flex:1;min-width:160px}
.fin .primary{background:#275fe5;color:white;border:0;font-family:Bold}.fin .primary:hover{background:#174bc7;color:white}
.fin.body{padding:26px 3%}.fin .box{background:var(--tile);border:1px solid var(--line);border-radius:24px;padding:22px;min-width:0;overflow:hidden}
.fin h1,.fin h2,.fin h3{font-family:Bold;letter-spacing:-.04em;margin:0}.fin h1{font-size:clamp(26px,2.6vw,40px)}.fin h2{font-size:20px}.fin h3{font-size:28px}.fin small{display:block;color:var(--muted);font-size:13px}.fin .link{color:var(--blue);font:13px Bold;border-radius:8px;padding:5px}
.fin .grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(275px,1fr);gap:18px;margin:22px 0 18px}.fin .hero{display:flex;flex-direction:column;justify-content:space-between;background:linear-gradient(120deg,#0a1b44,#194da9 75%,#3266c0);color:white;border:0}
.fin .bars{display:flex;align-items:end;gap:5px;height:92px;margin:15px 0 8px}.fin .bars i{background:#9dc1ff;flex:1;border-radius:7px;min-height:4px}.fin .bars i:hover{background:white}
.fin .entry{width:100%;text-align:left;padding:13px 4px;border-top:1px solid var(--line);gap:12px;border-radius:0}.fin .entry span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fin .entry b{font:14px Bold}.fin .entry small{overflow:hidden;text-overflow:ellipsis}.fin .entry .date{width:78px}.fin .entry .amount{width:107px;text-align:right}.fin .entry .tag{width:110px}.fin .entry .receipt{width:82px}
@media(max-width:710px){.fin.bar>span{display:none}.fin.bar .row{width:100%;justify-content:flex-end}}@media(max-width:950px){.fin .grid{grid-template-columns:1fr}.fin .entry .receipt,.fin .entry .date{display:none}.fin .box{padding:16px}.fin .entry .tag{width:88px}.fin.bar{gap:4px}.fin .pill{padding:10px}}
`}</style>
      <strong>
        <FinanceIcon />
        {side > 100 && (
          <span>
            Skjold <span style={{ color: coral }}>Finans</span>
          </span>
        )}
      </strong>
      {links.map(([id, label, Icon]) => (
        <button
          title={label}
          aria-label={label}
          key={id}
          style={{
            marginTop:
              id === "Profil" ? "auto" : id === "Abonnementer" ? 20 : 0,
          }}
          className={screen === id ? "selected" : ""}
          onClick={() => go(id)}
        >
          {id === "Glimt" ? (
            <GlimtIcon />
          ) : (
            <Icon color={id === screen ? blue : gray} size={20} />
          )}
          {side > 100 && label}
          {side > 100 && id === "Kvitteringer" && count > 0 && (
            <span className="badge">{count}</span>
          )}
        </button>
      ))}
      {side > 100 && <small style={{ padding: 10 }}>Lokale demodata</small>}
    </nav>
  );
}
import { Image } from "react-native";
function GlimtIcon() {
  return (
    <Image
      source={require("./glimt-merke.png")}
      style={{ height: 20, width: 20 }}
    />
  );
}
export function WebBar({
  go,
  screen,
  profile,
  add,
}: {
  go: Nav;
  screen: string;
  profile: React.ReactNode;
  add: () => void;
}) {
  const { gray } = usePalette();
  return (
    <header className="fin bar">
      <span>{links.find((l) => l[0] === screen)?.[1] || screen}</span>
      <div className="row">
        <button className="pill" onClick={() => go("Søk")}>
          <Search color={gray} size={17} />
          Søk i kjøp
        </button>
        <button className="pill primary" onClick={add}>
          {screen === "Kvitteringer" ? (
            <ScanLine color="white" size={16} />
          ) : (
            <Plus color="white" size={17} />
          )}
          {screen === "Abonnementer"
            ? "Nytt abonnement"
            : screen === "Kvitteringer"
              ? "Legg til bilag"
              : "Ny transaksjon"}
        </button>
        <button
          className="pill"
          aria-label="Varsler"
          onClick={() => go("Varsler")}
        >
          <Bell color={gray} size={18} />
        </button>
        {profile}
      </div>
    </header>
  );
}
type Rows = { list: Entry[]; open: (e: Entry) => void };
function Table({ list, open }: Rows) {
  const { green, gray } = usePalette();
  return (
    <div style={{ marginTop: 16 }}>
      {!list.length && <small>Ingen kjøp i utvalget.</small>}
      {list.map((e) => (
        <button className="entry" key={e.id} onClick={() => open(e)}>
          <small className="date">{local(e.date)}</small>
          <Logo entry={e} />
          <span>
            <b>{e.merchant}</b>
            <small>
              {e.account} · {e.items.map((i) => i.name).join(", ")}
            </small>
          </span>
          <small className="tag">{e.category}</small>
          <small
            className="receipt"
            style={{ color: e.receipt ? green : gray }}
          >
            {e.receipt ? "Vedlagt" : "Uten bilag"}
          </small>
          <b className="amount">−{money(total(e))}</b>
        </button>
      ))}
    </div>
  );
}
function csv(rows: Entry[]) {
  const values = rows.map((e) => [
    e.date,
    e.merchant,
    e.account,
    e.category,
    e.folder,
    e.receipt ? "Ja" : "Nei",
    (-total(e) / 100).toFixed(2).replace(".", ","),
  ]);
  const data = values
    .map((row) =>
      row
        .map(
          (v, i) =>
            '"' +
            (i !== 6 && /^[\s=+@-]/.test(v) ? "'" : "") +
            v.replace(/"/g, '""') +
            '"',
        )
        .join(";"),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      ["\ufeffDato;Butikk;Konto;Kategori;Eiendom;Bilag;Beløp\r\n", data],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  a.download = "skjold-kjøp.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function WebLedger({
  list,
  open,
  query,
  search,
  category,
  filter,
  account,
  setAccount,
}: Rows & {
  query: string;
  category: string;
  account: string;
  search: Nav;
  filter: Nav;
  setAccount: Nav;
}) {
  return (
    <div className="fin body">
      <div className="row spread">
        <h1>Transaksjoner</h1>
        <button className="pill" onClick={() => csv(list)}>
          <Download size={16} color={usePalette().blue} />
          Eksporter CSV
        </button>
      </div>
      <div className="row" style={{ margin: "20px 0" }}>
        <input
          aria-label="Søk i transaksjoner"
          placeholder="Søk etter butikk, vare eller sted"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Konto"
          value={account}
          onChange={(e) => setAccount(e.target.value)}
        >
          {["Alle kontoer", ...accounts].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Filter"
          value={category}
          onChange={(e) => filter(e.target.value)}
        >
          {[
            "Alle",
            "Med bilag",
            "Uten bilag",
            "Til gjennomgang",
            ...categories,
          ].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      <section className="box">
        <div className="row spread">
          <small>{list.length} treff</small>
          <b>{money(sum(list))}</b>
        </div>
        <Table list={list} open={open} />
      </section>
    </div>
  );
}
export function Dashboard({
  list,
  open,
  greeting,
  go,
  checks,
  plans,
  folder,
  choose,
  names,
  account,
}: Rows & {
  greeting: string;
  go: Nav;
  checks: number;
  plans: Plan[];
  folder: string;
  choose: Nav;
  names: string[];
  account: string;
}) {
  const { blue, pale, green } = usePalette();
  const now = day(),
    entries = list.filter((e) => e.date.startsWith(now.slice(0, 7))),
    amount = sum(entries),
    active = plans.filter((p) => !p.paused);
  const bars = Array.from({ length: 30 }, (_, i) =>
    sum(list.filter((e) => e.date === day(29 - i))),
  );
  const top = Math.max(1, ...bars),
    group = categories
      .map((c) => ({ c, n: sum(entries.filter((e) => e.category === c)) }))
      .filter((v) => v.n)
      .sort((a, b) => b.n - a.n);
  return (
    <main className="fin body">
      <div className="row spread">
        <h1>{greeting}</h1>
        <select
          aria-label="Eiendom"
          value={folder}
          onChange={(e) => choose(e.target.value)}
        >
          {names.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </div>
      <div className="grid">
        <section className="box hero">
          <div className="row spread">
            <span>Kjøp i {month(now).toLowerCase()}</span>
            <button onClick={() => go("Kontoer")}>
              {account}
              <ArrowUpRight color="white" size={16} />
            </button>
          </div>
          <h1 style={{ fontSize: 38, marginTop: 7 }}>{money(amount)}</h1>
          <div className="bars">
            {bars.map((v, i) => (
              <i
                key={i}
                title={local(day(29 - i)) + " · " + money(v)}
                style={{
                  height: (100 * v) / top + "%",
                  background:
                    v === top ? "#d6fa88" : v ? undefined : "#ffffff50",
                }}
              />
            ))}
          </div>
          <div className="row spread" style={{ fontSize: 12 }}>
            <span>Siste 30 dager</span>
            <span>I dag</span>
          </div>
        </section>
        <section className="box">
          <div className="row spread">
            <h2>Fordeling</h2>
            <button className="link" onClick={() => go("Innsikt")}>
              Innsikt ↗
            </button>
          </div>
          {!group.length && <small>Ingen kjøp denne måneden.</small>}
          {group.slice(0, 4).map(({ c, n }, i) => (
            <div key={c} style={{ marginTop: 14 }}>
              <div className="row spread" style={{ fontSize: 13 }}>
                <span>{c}</span>
                <b>{money(n)}</b>
              </div>
              <div
                style={{
                  height: 6,
                  marginTop: 5,
                  borderRadius: 6,
                  background: pale,
                }}
              >
                <div
                  style={{
                    height: 6,
                    borderRadius: 6,
                    width: (100 * n) / amount + "%",
                    background: ["#528aff", "#22b78f", "#ed805b", "#a385ef"][i],
                  }}
                />
              </div>
            </div>
          ))}
        </section>
      </div>
      <div className="row spread" style={{ marginBottom: 18 }}>
        <button className="pill" onClick={() => go("Kvitteringer")}>
          <ReceiptText color={blue} size={19} />
          {checks} til gjennomgang
        </button>
        <button className="pill" onClick={() => go("Skann")}>
          <ScanLine color={green} size={19} />
          Legg til bilag
        </button>
        <button className="pill" onClick={() => go("Abonnementer")}>
          <Repeat color={blue} size={19} />
          {active.length} avtaler ·{" "}
          {money(Math.round(active.reduce((v, p) => v + annual(p), 0) / 12))}
          /md.
        </button>
      </div>
      <section className="box">
        <div className="row spread">
          <h2>Siste transaksjoner</h2>
          <button className="link" onClick={() => go("Poster")}>
            Vis alle →
          </button>
        </div>
        <Table list={list.slice(0, 6)} open={open} />
      </section>
    </main>
  );
}
