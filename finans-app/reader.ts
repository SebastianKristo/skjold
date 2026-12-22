import { requireOptionalNativeModule } from "expo-modules-core";
const scanner = requireOptionalNativeModule<{
  scanRows?: (uri: string) => Promise<string>;
}>("FinansControls");
import { File, Paths } from "expo-file-system";
export async function recognize(uri: string) {
  if (scanner?.scanRows) {
    const rows = await scanner.scanRows(uri).catch(() => "");
    if (rows.trim()) return rows;
  }
  const { extractTextFromImage } =
    require("expo-text-extractor") as typeof import("expo-text-extractor");
  return (await extractTextFromImage(uri)).join("\n");
}
const imageFile = (id: string) =>
  new File(Paths.document, "receipt-" + encodeURIComponent(id) + ".jpg");
export async function storeImage(id: string, uri: string) {
  const file = imageFile(id);
  if (uri !== file.uri) new File(uri).copy(file);
}
export async function getImage(id: string) {
  const file = imageFile(id);
  return file.exists ? file.uri : undefined;
}
export async function deleteImage(id: string) {
  const file = imageFile(id);
  if (file.exists) file.delete();
}
