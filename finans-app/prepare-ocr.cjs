const fs = require("node:fs");
fs.mkdirSync("public/ocr", { recursive: true });
for (const path of [
  "tesseract.js/dist/tesseract.min.js",
  "tesseract.js/dist/worker.min.js",
  "tesseract.js/dist/worker.min.js.LICENSE.txt",
  "tesseract.js/dist/tesseract.min.js.LICENSE.txt",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "@tesseract.js-data/nor/4.0.0_best_int/nor.traineddata.gz",
]) {
  fs.copyFileSync(
    "node_modules/" + path,
    "public/ocr/" + path.split("/").pop(),
  );
}
