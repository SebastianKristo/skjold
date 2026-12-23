import { useWindowDimensions } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { useIsFocused } from "@react-navigation/native";
import { android, usesSplitView } from "../androidLayout";
import Shipment from "../Shipment";
export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const split = android && usesSplitView(useWindowDimensions().width);
  const focused = useIsFocused();
  useEffect(() => {
    if (focused && split && id)
      router.dismissTo({
        pathname: "/",
        params: { selected: id },
      });
  }, [focused, split, id]);
  return <Shipment id={id} />;
}
