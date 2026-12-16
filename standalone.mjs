// Pack the production bundle and its local assets for use from file://.
import { readFileSync, writeFileSync } from "node:fs";
const read = (path) => readFileSync(path, "utf8");
const inline = (path, type) =>
  "data:" + type + ";base64," + readFileSync("dist" + path).toString("base64");

const html = read("dist/index.html")
  .replace(
    'href="/favicon.svg"',
    () => 'href="' + inline("/favicon.svg", "image/svg+xml") + '"',
  )
  .replace(
    /<script type="module" crossorigin src="(\/assets\/[^"]+)"><\/script>/g,
    (_, path) =>
      '<script type="module">' +
      read("dist" + path).replace(/<\/script/gi, "<\\/script") +
      "</script>",
  )
  .replace(
    /<link rel="stylesheet" crossorigin href="(\/assets\/[^"]+)"\s*\/?>/g,
    (_, path) => {
      const css = read("dist" + path).replace(
        /url\(["']?(\/assets\/[^)"']+\.(woff2?))["']?\)/g,
        (_, file, type) => "url(" + inline(file, "font/" + type) + ")",
      );
      return "<style>" + css + "</style>";
    },
  );
if (
  /(?:href="|src="|url\(["']?)\/assets\//.test(html) ||
  !html.includes('<script type="module">')
) {
  throw new Error("Expected a single, self-contained production bundle.");
}

if (!html.includes("AGFzbQ"))
  throw new Error("Firmware engine was not inlined");
const notices = [
  "firmware/NOTICE",
  "firmware/palettes.tsv",
  "firmware/GPL-2.0.txt",
  "firmware/FDL-1.2.txt",
  "firmware/build.py",
  "THIRD_PARTY_NOTICES.md",
  "LICENSE",
  "public/FastLED-LICENSE.txt",
  ...[
    "react",
    "react-dom",
    "three",
    "lucide-react",
    "zod",
    "@fontsource-variable/inter",
    "@fontsource/ibm-plex-mono",
  ].map((name) => "node_modules/" + name + "/LICENSE"),
]
  .map((path) => path + "\n" + read(path))
  .join("\n\n");
writeFileSync(
  "dist/LED-Lodge.html",
  html + "\n<!--\n" + notices.replaceAll("--", "- -") + "\n-->\n",
);
