import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import Welcome from "../Welcome";
export default function Replay() {
  return (
    <>
      <StatusBar style="light" />
      <Welcome
        finish={() =>
          router.canGoBack() ? router.back() : router.replace("/")
        }
      />
    </>
  );
}
