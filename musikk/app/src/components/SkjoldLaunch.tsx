import React, { type ReactNode } from "react";
import * as SplashScreen from "expo-splash-screen";
import { FamilyLaunch, Layer, type MarkProps } from "./FamilyLaunch";
export type LaunchLayer = { art: ReactNode; x: number; y: number };
type Props = {
  name: string;
  accent: string;
  layers: readonly LaunchLayer[];
  size: number;
};

export function SkjoldLaunch({ name, accent, layers }: Props) {
  const Mark = React.useMemo(
    () =>
      function MusicMark(props: MarkProps) {
        if (layers.length === 1) return <>{layers[0].art}</>;
        return (
          <>
            {layers.map(({ art, x, y }, index) => (
              <Layer {...props} index={Math.max(0,index-1)} fadeIn={index>0} zoom={[0,-.65,-.42,-.48][index]} turn={index===1?-6:0} key={index} x={x} y={y}>
                {art}
              </Layer>
            ))}
          </>
        );
      },
    [layers],
  );
  return (
    <FamilyLaunch
      name={name}
      accent={accent}
      Mark={Mark}
      onReady={() => SplashScreen.hide()}
    />
  );
}
