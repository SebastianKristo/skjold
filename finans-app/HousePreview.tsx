import React from "react";
import { Platform } from "react-native";
import { all, folders } from "./ledger";
import { Check, House, Plus, X } from "lucide-react-native";

const modes = ["A", "B", "C", "D", "H"];
const requested =
  Platform.OS === "web" && typeof window !== "undefined"
    ? new URLSearchParams(window.location.search)
    : null;
export const previewMode =
  requested?.has("iphone-preview") && modes.includes(requested.get("hus") || "")
    ? requested.get("hus")
    : null;
export function HousePreview({
  names,
  current,
  select,
  close,
  create,
  top,
  photo,
}: {
  names: string[];
  current: string;
  select: (n: string) => void;
  close: () => void;
  create: () => void;
  top: number;
  photo: (index: number) => React.ReactNode;
}) {
  const [mode, setMode] = React.useState(
    () => sessionStorage.getItem("house-design-" + previewMode) || previewMode,
  );
  const featured = names.includes(current) ? current : names[0];
  const ordered =
    mode === "B"
      ? names.filter((n) => n !== featured).concat(featured || [])
      : names;
  return (
    <section className={"homes " + mode} style={{ paddingTop: top }}>
      <style>{`
 .homes{position:absolute;inset:0;isolation:isolate;background:#0b1327;color:white;padding:0 17px 42px;font:16px Bold,sans-serif;display:flex;flex-direction:column;gap:10px;box-sizing:border-box}
 .homes button{cursor:pointer;background:#ffffff20;backdrop-filter:blur(18px);border:1px solid #ffffff38;display:flex;align-items:center;justify-content:center;color:inherit;border-radius:26px;font:inherit;gap:9px;height:44px;min-width:44px;padding:0;transition:transform .18s}
 .homes button:active{transform:scale(.96)}
 .homes header,.homes footer,.homes nav{display:flex;align-items:center;justify-content:space-between;gap:10px}
 .homes header{font-size:24px;letter-spacing:-1px}
 .homes nav button{flex:1;height:34px;font-size:14px}
 .homes nav [aria-pressed=true]{background:white;color:#12131b}
 .homes footer button:first-child{flex:1}
 .homes article{flex:1;min-height:0;display:flex;gap:8px;flex-direction:column;overflow:auto;scrollbar-width:thin}
 .homes article button{position:relative;isolation:isolate;overflow:hidden;flex:1 0 62px;align-items:end;justify-content:start;text-align:left;padding:13px 17px;border:0;font-size:19px;letter-spacing:-.6px;border-radius:21px;color:white}
 .homes .photo,.homes .photo:after{position:absolute;inset:0;z-index:-1;overflow:hidden}
 .homes .photo:after{content:"";z-index:1;background:linear-gradient(transparent 15%,#050919a8)}
 .homes .name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .homes .tick{margin-left:auto;display:grid;place-items:center;background:#d6fa80;border-radius:50%;width:25px;height:25px;flex:none;color:#151619}
 .homes.A article .selected{flex-grow:2.5;box-shadow:inset 0 0 0 2px #d6fa80}
 .homes.A .selected:after{position:absolute;inset:0;content:"";border-radius:inherit;border:2px solid #d6fa80}
 .homes.B,.homes.D{background:linear-gradient(#101726 0 45px,#f9f6ed 60px);color:#181711}
 .homes:is(.B,.D) :is(header,footer) button,.homes:is(.B,.D) nav [aria-pressed=true]{background:#171719;color:white}
 .homes:is(.B,.D) nav button{background:#e8e7e0}
 .homes.B article{gap:0}
 .homes.B article button{color:#141414;align-items:start;background:#ffaaa5;flex:0 0 65px;margin-bottom:-14px}
 .homes.B article button:nth-child(even){background:#83e0df}
 .homes.B article button:last-child{background:#ccfa75;flex:1 0 145px;margin-bottom:0}
 .homes.B article button:not(:last-child) .photo{display:none}
 .homes.B article .photo{inset:46px 7px 7px;border-radius:16px}
 .homes.B .tick,.homes.D .tick{background:#181818;color:white}
 .homes.C>.photo:after{background:linear-gradient(#081220b3,transparent 53%,#080e1dd9)}
 .homes.C article{flex-direction:row;flex:none;height:85px}
 .homes.C article button{font-size:13px;flex:1 0 98px;padding:9px;justify-content:center;border-radius:16px}
 .homes.C .tick,.homes.H .tick{position:absolute;top:8px;right:8px}
 .homes h2{margin:auto 0 0;font:34px Bold;letter-spacing:-1.6px;text-shadow:0 1px 8px #0008}
 .homes.D header{font:30px Georgia}
 .homes.D article{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows: minmax(130px,1.35fr) minmax(95px,1fr);grid-auto-rows:110px}
 .homes.D article button{height:auto;min-width:0}
 .homes.D article .big{order:-1;grid-column:span 2;font:30px Georgia}
 .homes.H{background:#111911}.homes.H article{flex-direction:row}
 .homes.H article button{flex:0 0 56px;height:100%;padding:15px 0;justify-content:center}
 .homes.H article button:not(.big) span{writing-mode:vertical-rl;transform:rotate(180deg)}
 .homes.H article button.big{flex:1 0 137px}
 .homes.H footer button:first-child{background:#d6fa80;color:#161815}
 `}</style>
      {mode === "C" && (
        <div className="photo">
          {photo(folders.indexOf(featured) < 0 ? 3 : folders.indexOf(featured))}
        </div>
      )}
      <header>
        Velg eiendom
        <button aria-label="Lukk eiendomsvalg" onClick={close}>
          <X />
        </button>
      </header>
      <nav aria-label="Design">
        {modes.map((m) => (
          <button
            key={m}
            aria-pressed={m === mode}
            onClick={() => {
              setMode(m);
              sessionStorage.setItem("house-design-" + previewMode, m);
            }}
          >
            {m}
          </button>
        ))}
      </nav>
      {mode === "C" && <h2>{current}</h2>}
      <article key={mode}>
        {ordered.map((n) => (
          <button
            key={n}
            className={
              (n === featured ? "big " : "") + (n === current ? "selected" : "")
            }
            aria-pressed={n === current}
            onClick={() => select(n)}
          >
            <div className="photo">
              {photo(folders.includes(n) ? folders.indexOf(n) : 3)}
            </div>
            <span className="name">{n}</span>
            {current === n && (
              <span className="tick">
                <Check size={16} />
              </span>
            )}
          </button>
        ))}
      </article>
      <footer>
        <button onClick={() => select(all)}>
          <House size={18} />
          {all}
          {current === all && <Check size={17} />}
        </button>
        <button aria-label="Ny eiendom" onClick={create}>
          <Plus />
        </button>
      </footer>
    </section>
  );
}
