import React, { useEffect, useRef, useState } from "react";
import { useWindowDimensions } from "react-native";
import { UnfoldHorizontal, FoldHorizontal } from "lucide-react-native";

// Dimensions in logical pixels, matching the aspect ratios of both Z Fold7 displays.
export default function Galaxy() {
  const { width, height } = useWindowDimensions();
  const [initial] = useState(
    () => new URLSearchParams(location.search).get("meny") || "",
  );
  const [mode, choose] = useState(initial);
  const screen = useRef<HTMLIFrameElement>(null);
  const [open, setOpen] = useState(true);
  const [moving, setMoving] = useState(false);
  const [inner, setInner] = useState(true);
  useEffect(() => {
    if (!mode) return;
    const send = () =>
      screen.current?.contentWindow?.postMessage(
        { foldMenu: mode },
        location.origin,
      );
    const id = setTimeout(send, 120);
    return () => clearTimeout(id);
  }, [inner, mode]);
  const timer = useRef<number[]>([]);
  useEffect(() => () => timer.current.forEach((t) => clearTimeout(t)), []);
  function flip() {
    if (moving) return;
    const next = !open;
    setOpen(next);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setInner(next);
      return;
    }
    setMoving(true);
    timer.current = [
      window.setTimeout(() => setInner(next), 350),
      window.setTimeout(() => setMoving(false), 760),
    ];
  }
  const w = inner ? 784 : 372,
    h = inner ? 870 : 868;
  const scale = Math.min(
    (width - 34) / (open ? 806 : 397),
    (height - 106) / 894,
    1.28,
  );
  const Icon = open ? FoldHorizontal : UnfoldHorizontal;
  return (
    <main className="galaxy">
      <style>{`
 .galaxy{position:fixed;inset:0;background:radial-gradient(ellipse at 45% 24%,#eff2fd,#c3cfeb 72%,#b2c1e0);overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,Arial,sans-serif}
 .fold-stage{position:absolute;left:50%;top:calc(50% - 37px);width:0;height:0;perspective:2200px;transition:transform .74s cubic-bezier(.45,0,.25,1)}
 .fold-shell{position:absolute;top:-446px;height:892px;left:0;transform:translateX(-50%);border-radius:34px;background:linear-gradient(118deg,#263248,#bfcae0 18%,#344462 38%,#8391ad 58%,#1b2437 80%,#8d99b5);box-shadow:0 0 0 1px #2e3748,0 20px 42px -10px #1b2a5066,inset 0 0 0 1px #ffffff85;transition:width .7s cubic-bezier(.65,0,.25,1)}
 .fold-shell:before{content:"";position:absolute;inset:3px;border-radius:31px;background:#080a0f;box-shadow:0 0 0 1px #151c29}
 .fold-shell:after{content:"";position:absolute;right:-4px;top:205px;width:4px;height:88px;border-radius:0 4px 4px 0;background:linear-gradient(90deg,#19263c,#8795ac);box-shadow:0 116px 0 -1px #374966}
 .fold-display{position:absolute;inset:10px 11px;border-radius:24px;overflow:hidden;background:#090a0c}
 .fold-display iframe{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border:0;display:block}
 .fold-shell.closed{border-radius:17px 34px 34px 17px;box-shadow:-6px 0 0 -1px #40516d,-9px 0 0 -2px #8b9ab3,0 22px 45px -9px #1b2a5070}
 .fold-shell.closed:before{border-radius:14px 31px 31px 14px}
 .fold-shell.closed .fold-display{border-radius:10px 24px 24px 10px}
 .fold-crease{position:absolute;inset:0 auto 0 50%;width:26px;transform:translateX(-50%);background:linear-gradient(90deg,transparent,#060b1812 42%,#ffffff0b 65%,transparent);pointer-events:none}
 .fold-leaf{pointer-events:none;position:absolute;z-index:3;width:403px;height:892px;left:-403px;top:-446px;transform-origin:100% 50%;border-radius:33px 0 0 33px;background:linear-gradient(100deg,#15233b,#455a7b 44%,#263655 90%,#151c2c);box-shadow:inset 2px 0 2px #b9cce2,0 2px 13px #0b102755;animation:turn .74s cubic-bezier(.52,.01,.38,1) both}
 @keyframes turn{0%{opacity:0;transform:translateX(0) rotateY(0deg)}22%{opacity:.8}50%{opacity:1}78%{opacity:.85}100%{opacity:0;transform:translateX(-198px) rotateY(180deg) scaleX(.98)}}
 .fold-controls{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);display:flex;align-items:center;justify-content:space-between;gap:24px;background:#f7f9ffdd;border:1px solid #fff;border-radius:36px;padding:7px 7px 7px 21px;box-shadow:0 6px 24px #1e34521c;white-space:nowrap;font-size:14px;color:#19243b;font-weight:650;letter-spacing:-.3px}
 .fold-controls button{cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;background:#151f34;color:white;font:inherit;border:0;height:44px;min-width:122px;border-radius:26px;transition:background .18s,transform .18s}
 .fold-controls button:hover{background:#254689}
 .fold-controls button:active{transform:scale(.95)}
 @media(max-width:380px){.fold-controls{gap:10px;padding-left:12px;font-size:12px}.fold-controls button{min-width:98px}}
 @media(prefers-reduced-motion:reduce){.galaxy *{transition:none!important;animation:none!important}}
 `}</style>
      <div className="fold-stage" style={{ transform: "scale(" + scale + ")" }}>
        <div
          className={"fold-shell " + (open ? "open" : "closed")}
          style={{ width: open ? 806 : 394 }}
        >
          <div className="fold-display">
            <iframe
              title="Pakker på Galaxy Z Fold7"
              ref={screen}
              src={
                "/?screen=adaptive&galaxy=1&meny=" + encodeURIComponent(initial)
              }
              width={w}
              height={h}
            />
            {inner && <div className="fold-crease" />}
          </div>
        </div>
        {moving && (
          <div
            className="fold-leaf"
            style={{ animationDirection: open ? "reverse" : "normal" }}
          />
        )}
      </div>
      <div className="fold-controls">
        {mode ? (
          ["A", "B", "C"].map((k) => (
            <button
              key={k}
              aria-pressed={mode === k}
              style={{
                minWidth: 40,
                width: 40,
                height: 40,
                background: mode === k ? "#172039" : "transparent",
                color: mode === k ? "white" : "#172039",
              }}
              onClick={() => {
                choose(k);
                screen.current?.contentWindow?.postMessage(
                  { foldMenu: k },
                  location.origin,
                );
                history.replaceState(null, "", "?device=fold&meny=" + k);
              }}
            >
              {k}
            </button>
          ))
        ) : (
          <span>Galaxy Z Fold7</span>
        )}
        <button
          type="button"
          onClick={flip}
          aria-expanded={open}
          aria-disabled={moving}
        >
          <Icon size={19} />
          {open ? "Brett inn" : "Brett ut"}
        </button>
      </div>
    </main>
  );
}
export function GalaxyBars() {
  return (
    <div
      aria-hidden
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        pointerEvents: "none",
        color: "var(--galaxy-ink)",
        font: "600 13px Arial,sans-serif",
      }}
    >
      <style>{`body{--galaxy-ink:#11151b}html[style*="color-scheme: dark"] body,body:has([data-testid="welcome"],[data-testid="lockPreview"]){--galaxy-ink:white}.punch{position:absolute;left:50%;top:7px;width:13px;height:13px;border-radius:50%;background:#05070c;box-shadow:inset 1px 1px 2px #69728a77;transform:translateX(-50%)}@media(min-width:720px){.punch{left:75%}}body:has([data-testid="lockPreview"]) .clock{display:none}`}</style>
      <span
        className="clock"
        style={{ position: "absolute", top: 8, left: 23 }}
      >
        14:17
      </span>
      <div className="punch" />
      <svg
        width="59"
        height="16"
        viewBox="0 0 59 16"
        fill="currentColor"
        style={{ position: "absolute", top: 8, right: 21 }}
      >
        <path d="M1 4Q8-1 15 4L8 13ZM18 13L29 2V13Z" />
        <rect x={34} y={2} width={24} height={12} rx={6} />
        <text
          x={46}
          y={11}
          fontSize={9}
          fill="var(--galaxy-battery,#8c96a9)"
          textAnchor="middle"
        >
          84
        </text>
      </svg>
      <div
        style={{
          position: "absolute",
          bottom: 6,
          left: "50%",
          width: 112,
          height: 4,
          background: "currentColor",
          opacity: 0.64,
          borderRadius: 5,
          transform: "translateX(-50%)",
        }}
      />
    </div>
  );
}
