import React from "react";
import { SvgXml } from "react-native-svg";
import { FamilyLaunch, Layer, type MarkProps } from "./FamilyLaunch";
import { VARIANT } from "./src/variant";
import { STUDIO, lagXml } from "./src/logikk/studio";

// Lagene, fargen og tidene kommer fra Studio (Skjold-OS/Studio/Oppstart.html), se src/logikk/studio.ts.
const design = STUDIO[VARIANT.id];

function Mark(props: MarkProps) {
  return (
    <>
      {design.lag.map((lag, index) => (
        <Layer key={index} {...props} index={index} y={lag.y} turn={lag.r}>
          <SvgXml xml={lagXml(lag)} width={136} height={136} />
        </Layer>
      ))}
    </>
  );
}
export function OfficeLaunch() {
  return <FamilyLaunch name={design.navn} accent={design.farge} Mark={Mark} />;
}
