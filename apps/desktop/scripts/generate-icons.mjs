import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const png2icons = require("png2icons");

const buildDir = join(dirname(fileURLToPath(import.meta.url)), "..", "build");
const source = readFileSync(join(buildDir, "icon.png"));

const BICUBIC = png2icons.BICUBIC;
const icns = png2icons.createICNS(source, BICUBIC, 0);
const ico = png2icons.createICO(source, BICUBIC, 0, false, true);

if (!icns || !ico) {
  throw new Error(
    "No se pudieron generar icon.icns / icon.ico desde build/icon.png",
  );
}

writeFileSync(join(buildDir, "icon.icns"), icns);
writeFileSync(join(buildDir, "icon.ico"), ico);
console.log("Generados build/icon.icns y build/icon.ico");
