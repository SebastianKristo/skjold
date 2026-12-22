type Engine = typeof import("tesseract.js");
let loading: Promise<Engine> | undefined;
function load() {
  if (!loading)
    loading = new Promise<Engine>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/ocr/tesseract.min.js";
      script.onload = () =>
        resolve((window as unknown as { Tesseract: Engine }).Tesseract);
      script.onerror = () => {
        loading = undefined;
        reject(new Error("OCR"));
      };
      document.head.appendChild(script);
    });
  return loading;
}
export async function recognize(uri: string) {
  const engine = await load(),
    root = location.origin + "/ocr";
  const worker = await engine.createWorker("nor", 1, {
    workerPath: root + "/worker.min.js",
    corePath: root,
    langPath: root,
    workerBlobURL: false,
    errorHandler: () => {},
  });
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: engine.PSM.SINGLE_BLOCK,
    });
    const { data } = await worker.recognize(uri);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
async function pictures(
  id: string,
  op: "get" | "put" | "delete",
  uri?: string,
) {
  return new Promise<string | undefined>((resolve, reject) => {
    const req = indexedDB.open("glimt-images", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("receipts");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(
        "receipts",
        op === "get" ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("receipts");
      const result =
        op === "put"
          ? store.put(uri, id)
          : op === "get"
            ? store.get(id)
            : store.delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve(result.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export async function storeImage(id: string, uri: string) {
  if (!uri.startsWith("data:")) {
    const blob = await (await fetch(uri)).blob();
    uri = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
  await pictures(id, "put", uri);
}
export const getImage = (id: string) => pictures(id, "get");
export const deleteImage = (id: string) => pictures(id, "delete");
