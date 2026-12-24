const fs = require("node:fs"),
  ts = require("typescript"),
  path = require("node:path");
process.chdir(path.join(__dirname, ".."));
const dir = "dist/pakker/";
fs.mkdirSync(dir, { recursive: true });
for (const name of [
  "index.html",
  "deling.html",
  "deling.js",
  "deling.css",
  "style.css",
  "app.js",
  "map.js",
  "sky.svg",
  "variants.css",
  "studio.css",
  "views.js",
  "reports.js",
  "reports.css",
])
  fs.copyFileSync("desktop/" + name, dir + name);
for (const name of [
  "poststeder-LICENSE.txt",
  "parcel.svg",
  "door.png",
  "road.png",
  "fjord.jpg",
  "dusk.png",
  "truck.png",
  "status.png",
  "carrier-icons",
])
  fs.cpSync("assets/" + name, dir + name, { recursive: true });
for (const weight of ["500Medium", "600SemiBold", "700Bold", "800ExtraBold"])
  fs.copyFileSync(
    "node_modules/@expo-google-fonts/manrope/" +
      weight +
      "/Manrope_" +
      weight +
      ".ttf",
    dir + weight.slice(0, 3) + ".ttf",
  );
fs.copyFileSync(
  "node_modules/@expo-google-fonts/manrope/LICENSE_FONT",
  dir + "Manrope-LICENSE",
);
fs.copyFileSync(
  "node_modules/lucide-react-native/LICENSE",
  dir + "Lucide-LICENSE",
);
const icons = {};
for (const n of "weight list play pause star download layers navigation calendar-days scan-line sliders-horizontal panel-left activity circle-dot keyboard notebook-pen bookmark send compass maximize-2 layout-grid chart-no-axes-column map archive bell moon sun search plus arrow-up-right chevron-right chevron-left chevron-down truck package package-check house check map-pin plane warehouse store stamp copy ellipsis expand x arrow-down-up share-2 external-link rotate-ccw-clock settings pencil trash archive-arrow-up image minus locate-fixed clock-3 circle-check box package-open arrow-right route menu mail".split(
  " ",
)) {
  const mod = fs.readFileSync(
    "node_modules/lucide-react-native/dist/esm/icons/" + n + ".mjs",
    "utf8",
  );
  if (!mod.includes("const __iconData")) throw Error("Missing icon " + n);
  icons[n] = require("node:vm").runInNewContext(
    "(" + mod.split("const __iconData = ")[1].split(";")[0] + ")",
  ).node;
}
const compile = (file) =>
  ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2021,
    },
  }).outputText;
const carrier = compile("carrierIcons.ts").replaceAll(
  'require("./assets/carrier-icons/',
  '("./carrier-icons/',
);
const tracking = compile("tracking.ts").replace(
  'import directory from "./assets/carriers.json";',
  "const directory=" + fs.readFileSync("assets/carriers.json", "utf8") + ";",
);
fs.writeFileSync(
  dir + "shared.js",
  "export const shapes=" +
    JSON.stringify(icons) +
    ";\n" +
    carrier +
    "\n" +
    compile("parcelScale.ts") +
    "\n" +
    tracking +
    ";\nexport const postcodes=" +
    fs.readFileSync("assets/poststeder.json", "utf8") +
    ";",
);
// One script and stylesheet for the static preview, including the offline carrier catalogue.
const scripts = ["views", "map", "reports", "shared", "app"].map((name) => {
  const source = fs.readFileSync(dir + name + ".js", "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
    },
  }).outputText;
  return (
    JSON.stringify("./" + name + ".js") +
    ":(exports,require)=>{\n" +
    code +
    "\n}"
  );
});
fs.writeFileSync(
  dir + "pakker.js",
  "(()=>{const modules={" +
    scripts.join(",") +
    '},cache={};function load(name){if(!cache[name])modules[name](cache[name]={},load);return cache[name]}load("./app.js")})();',
);
const html = fs.readFileSync("desktop/index.html", "utf8"),
  css = [];
const output = html
  .replace(/<link rel="stylesheet" href="\.\/(\w+\.css)" \/>/g, (_, file) => {
    css.push(fs.readFileSync("desktop/" + file, "utf8"));
    return css.length === 1
      ? '<link rel="stylesheet" href="./pakker.css" />'
      : "";
  })
  .replace("./app.js", "./pakker.js");
fs.writeFileSync(dir + "index.html", output);
fs.writeFileSync(dir + "pakker.css", css.join("\n"));
