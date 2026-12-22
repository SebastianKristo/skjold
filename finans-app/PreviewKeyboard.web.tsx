import { usePalette } from "./ui";
import React, { useState } from "react";
import type { KeyboardProps } from "./PreviewKeyboard";
export const preview =
  typeof window !== "undefined" && location.search.includes("iphone-preview");
export function PreviewKeyboard({
  visible,
  input,
  value,
  change,
  submit,
}: KeyboardProps) {
  const { ink, green, light, bg, card } = usePalette();
  const [shift, upper] = useState(false),
    [numeric, numbers] = useState(false);
  if (!preview) return null;
  const rows = numeric
    ? ["1234567890", "-/:;()kr&@", ".,?!'+"]
    : ["qwertyuiopå", "asdfghjkløæ", "zxcvbnm"];
  function type(key: string) {
    const el = input.current as unknown as HTMLInputElement | null;
    if (!el) return;
    el.focus();
    const start = el.selectionStart ?? value.length,
      end = el.selectionEnd ?? value.length;
    const from = key === "⌫" && start === end ? Math.max(0, start - 1) : start;
    const insert = key === "⌫" ? "" : key;
    const updated = value.slice(0, from) + insert + value.slice(end);
    if (updated.length > 300) return;
    change(updated);
    upper(false);
    requestAnimationFrame(() =>
      el.setSelectionRange(from + insert.length, from + insert.length),
    );
  }
  return (
    <div
      className={"ioskeys" + (light ? " light" : "") + (visible ? " up" : "")}
      aria-hidden={!visible}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => e.preventDefault()}
    >
      <style>{`
input[aria-label="Søk i kjøp"],textarea[aria-label="Spør Glimt"]{outline:none}.ioskeys{height:90px;flex-shrink:0;overflow:hidden;transition:height .32s cubic-bezier(.2,.8,.2,1);user-select:none}
.ioskeys.up{height:286px}
.ioskeys section{background:#2c2c30;padding:10px 4px 40px;border-radius:19px 19px 0 0;transform:translateY(100%);transition:transform .32s cubic-bezier(.2,.8,.2,1);visibility:hidden}
.ioskeys.up section{transform:none;visibility:visible}
.ioskeys article{display:flex;gap:4px;margin-bottom:10px}
.ioskeys button{font:23px -apple-system,sans-serif;flex:1;height:43px;min-width:0;padding:0;background:#626267;color:white;border:0;border-radius:7px;box-shadow:0 1px 1px #101013;cursor:pointer;touch-action:manipulation}
.ioskeys button.wide{background:#434349;flex:1.5;margin:0 4px}
.ioskeys footer{display:flex;justify-content:space-between;align-items:center;padding:0 12px;color:#eee}
.ioskeys footer button{flex:none;background:none;box-shadow:none;font-size:16px;height:29px}
.ioskeys button:active{background:#96969d;transform:translateY(-2px)}
.ioskeys.up section button:focus-visible{outline:2px solid white}
.ioskeys.light section{background:#d6deea}.ioskeys.light article button{background:white;color:#101931}.ioskeys.light footer{color:#101931}
@media(prefers-reduced-motion:reduce){.ioskeys,.ioskeys section{transition:none}}
`}</style>
      <section>
        {rows.map((row, i) => (
          <article key={i}>
            {i === 2 && (
              <button
                className="wide"
                aria-label="Skift"
                onClick={() => upper(!shift)}
              >
                {shift ? "⬆" : "⇧"}
              </button>
            )}
            {[...(shift ? row.toUpperCase() : row)].map((k) => (
              <button key={k} aria-label={"Tast " + k} onClick={() => type(k)}>
                {k}
              </button>
            ))}
            {i === 2 && (
              <button
                className="wide"
                aria-label="Slett tegn"
                onClick={() => type("⌫")}
              >
                ⌫
              </button>
            )}
          </article>
        ))}
        <article>
          <button
            style={{ fontSize: 17, background: light ? "#afbdd3" : "#45454a" }}
            onClick={() => numbers(!numeric)}
          >
            {numeric ? "ABC" : "123"}
          </button>
          <button style={{ fontSize: 16, flex: 2.6 }} onClick={() => type(" ")}>
            mellomrom
          </button>
          <button
            aria-label="Søk med tastaturet"
            style={{ fontSize: 17, color: "white", background: "#1761c8" }}
            onClick={() => {
              input.current?.blur();
              submit();
            }}
          >
            Søk
          </button>
        </article>
        <footer>
          <span>Norsk</span>
          <button
            aria-label="Skjul tastatur"
            onClick={() => {
              input.current?.blur();
              document.activeElement instanceof HTMLElement &&
                document.activeElement.blur();
            }}
          >
            Ferdig
          </button>
        </footer>
      </section>
    </div>
  );
}
