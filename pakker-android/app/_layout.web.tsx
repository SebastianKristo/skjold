import { android } from "../androidLayout";
import { GalaxyBars } from "../Galaxy.web";
import { DevicePreview } from "../DevicePreview.web";
import { SimulatedScreen } from "../Keyboard";
import React from "react";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import App from "../store";
import { useWindowDimensions } from "react-native";

const insets = { top: 62, bottom: 34, left: 0, right: 0 };
function Device() {
  const { width, height } = useWindowDimensions();
  const scale = Math.min((width - 24) / 426, (height - 22) / 898, 1.35);
  return (
    <main
      aria-label="Forhåndsvisning på iPhone 17"
      style={{
        position: "fixed",
        inset: 0,
        background: "linear-gradient(145deg,#cbd4f2,#b6c2e9)",
        overflow: "hidden",
        display: "grid",
        placeItems: "center",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: 426,
          height: 898,
          boxSizing: "border-box",
          transform: "translate(-50%,-50%) scale(" + scale + ")",
          borderRadius: 72,
          background:
            "linear-gradient(112deg,#9a9da5,#545760 32%,#878990 60%,#464950 80%,#a6a7ad)",
          boxShadow: "0 16px 38px #19223f33, inset 0 0 1px 1px #ffffff75",
        }}
      >
        {[
          [89, 32],
          [159, 64],
          [237, 64],
          [225, 100],
        ].map(([top, height], i) => (
          <div
            key={top}
            style={{
              position: "absolute",
              top,
              height,
              width: 4,
              borderRadius: 3,
              background: "linear-gradient(90deg,#46474d,#888990,#54565b)",
              ...(i === 3 ? { right: -2 } : { left: -2 }),
            }}
          />
        ))}
        <div
          style={{
            position: "absolute",
            inset: 2,
            borderRadius: 70,
            background: "#101012",
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 12,
            borderRadius: 60,
            overflow: "hidden",
            background: "#101219",
            isolation: "isolate",
          }}
        >
          <iframe
            title="Pakker på iPhone 17"
            src={
              "/?screen=iphone17" +
              (new URLSearchParams(location.search).has("lock")
                ? "&lock=photo"
                : new URLSearchParams(location.search).has("start")
                  ? "&start=1"
                  : "")
            }
            style={{ display: "block", border: 0, width: 402, height: 874 }}
          />
        </div>
      </div>
    </main>
  );
}

function SystemBars() {
  return (
    <>
      <style>{`
 body{--status:#101116;--paper:#fff}
 html[style*="color-scheme: dark"] body{--status:#fff;--paper:#101219}
 body:has([data-testid="lockPreview"]) .ios-clock{display:none}
 html body:has([data-testid="lockPreview"],[data-testid="welcome"]){--status:white;--paper:transparent}
 html body:has([data-testid="fullmap"]){--paper:transparent}
 .ios-bars{position:fixed;inset:0;z-index:99999;pointer-events:none;color:var(--status);font:700 17px -apple-system,BlinkMacSystemFont,Arial,sans-serif}
 .ios-clock{position:absolute;left:49px;top:20px}
 .ios-island{position:absolute;width:126px;height:36px;left:138px;top:12px;background:black;border-radius:24px}
 .ios-bars:before{content:"";position:absolute;left:0;right:0;top:0;height:61px;background:linear-gradient(var(--paper) 68%,transparent)}
 body:has([data-testid="welcome"],[data-testid="fullmap"],[data-testid="parcel-map"]) .ios-bars:before{display:none}
 .ios-bars:after{content:"";position:absolute;bottom:8px;left:134px;width:134px;height:5px;border-radius:9px;background:currentColor}
 *{scrollbar-width:none}::-webkit-scrollbar{display:none}
 `}</style>
      <div aria-hidden="true" className="ios-bars">
        <span className="ios-clock">9:41</span>
        <span className="ios-island" />
        <svg
          width="77"
          height="18"
          viewBox="0 0 77 18"
          fill="currentColor"
          style={{ position: "absolute", top: 21, right: 33 }}
        >
          {[0, 1, 2, 3].map((i) => (
            <rect
              key={i}
              x={i * 5}
              y={12 - i * 3}
              width="3.6"
              height={4 + i * 3}
              rx=".8"
            />
          ))}
          <path d="M24 6 Q33  -2 42 6 L40 8 Q33 2 26 8Z M27.5 9.5Q33 4.6 38.5 9.5L36.4 11.6Q33 8.7 29.6 11.6Z M31 13Q33 11 35 13L33 15.5Z" />
          <rect
            x="49"
            y="3"
            width="24"
            height="12"
            rx="3.5"
            stroke="currentColor"
            fill="none"
            strokeOpacity=".55"
          />
          <rect x="51" y="5" width="20" height="8" rx="2" />
          <path d="M75 7q3 2 0 4Z" />
        </svg>
      </div>
    </>
  );
}
export default function Preview() {
  const [mode] = React.useState(() => {
    if (typeof window === "undefined") return "app";
    const q = new URLSearchParams(location.search);
    if (q.has("device")) return "device";
    if (q.get("screen") === "adaptive") return "adaptive";
    if (q.get("screen") === "iphone17") return "screen";
    if (
      q.get("iphone") === "17" ||
      (window.innerWidth >= 560 && window.self === window.top)
    )
      return "frame";
    return "app";
  });
  if (mode === "device")
    return (
      <DevicePreview
        model={new URLSearchParams(location.search).get("device")!}
      />
    );
  if (mode === "adaptive")
    return (
      <SafeAreaInsetsContext.Provider
        value={{ top: 28, bottom: 20, left: 0, right: 0 }}
      >
        <App />
        {android && <GalaxyBars />}
      </SafeAreaInsetsContext.Provider>
    );
  if (mode === "frame") return <Device />;
  if (mode === "screen")
    return (
      <SafeAreaInsetsContext.Provider value={insets}>
        <SimulatedScreen.Provider value={true}>
          <App />
        </SimulatedScreen.Provider>
        <SystemBars />
      </SafeAreaInsetsContext.Provider>
    );
  return <App />;
}
