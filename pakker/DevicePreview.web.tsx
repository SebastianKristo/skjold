import Galaxy from "./Galaxy.web";
import React from "react";
import { useWindowDimensions } from "react-native";
const sizes = {
  android: [393, 852],

  ipad: [1194, 834],
} as const;
export function DevicePreview({ model }: { model: string }) {
  const [w, h] = sizes[model as keyof typeof sizes] ?? sizes.android;
  const { width, height } = useWindowDimensions();
  if (model === "fold") return <Galaxy />;
  const scale = Math.min(
    (width - 32) / (w + 26),
    (height - 32) / (h + 26),
    1.25,
  );
  return (
    <main
      style={{
        position: "fixed",
        inset: 0,
        background: "#c3ceef",
        display: "grid",
        placeItems: "center",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%,-50%) scale(" + scale + ")",
          borderRadius: 38,
          border: "13px solid #121318",
          boxShadow: "0 18px 70px #29355840, 0 0 0 2px #747780",
          overflow: "hidden",
          width: w,
          height: h,
        }}
      >
        <iframe
          title={"Pakker på " + model}
          src={
            model === "android"
              ? "/?screen=adaptive&android=1"
              : "/?screen=adaptive"
          }
          style={{ border: 0, display: "block", width: w, height: h }}
        />
      </div>
    </main>
  );
}
