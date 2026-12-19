import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync } from "node:fs";
rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
await build({ entryPoints: ["src/app.js"], bundle: true, minify: true, format: "iife", target: ["chrome70"], outfile: "dist/app.js", legalComments: "eof" });
for (const f of ["index.html", "style.css", "icon.svg", "manifest.webmanifest", "sw.js", "fr-dict.tsv"]) cpSync(`src/${f}`, `dist/${f}`);
console.log("web/dist prêt");
