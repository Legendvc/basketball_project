import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const webRoot = new URL("./", import.meta.url);
const template = await readFile(new URL("index.html", webRoot), "utf8");
const marker = "<!-- TRAINING_APP -->";
if (!template.includes(marker)) {
  throw new Error("Training page template is missing its script marker.");
}

const result = await build({
  absWorkingDir: fileURLToPath(webRoot),
  entryPoints: ["src/App.jsx"],
  bundle: true,
  format: "iife",
  jsx: "automatic",
  target: "es2020",
  minify: true,
  legalComments: "inline",
  write: false,
});

const script = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const page = template.replace(marker, () => "<script>" + script + "</script>");
const dist = new URL("dist/", webRoot);
await mkdir(dist, { recursive: true });
await writeFile(new URL("index.html", dist), page);
