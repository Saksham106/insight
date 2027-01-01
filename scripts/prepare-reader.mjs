import { cpSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = "node_modules/pdfjs-dist";
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const dest = `public/pdfjs/${version}`;
mkdirSync(dest, { recursive: true });
for (const file of ["cmaps", "standard_fonts", "wasm", "LICENSE"]) {
  cpSync(join(root, file), join(dest, file), { recursive: true });
}
cpSync(join(root, "legacy/build/pdf.worker.min.mjs"), join(dest, "worker.mjs"));
