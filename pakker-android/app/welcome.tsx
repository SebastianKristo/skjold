import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import SkjoldEntry from "../SkjoldEntry";
const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));
export default function Replay() {
  return (
    <>
      <StatusBar style="light" />
      <SkjoldEntry local={leave} connected={leave} />
    </>
  );
}
