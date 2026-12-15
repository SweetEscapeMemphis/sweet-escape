import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, "dist");
const publicFolders = [
  "account", "assets", "blog", "data", "gelato", "ice-cream-party-calculator",
  "scoops", "specialties", "stock-alert", "stock-alert-dashboard", "videos", "yogurt",
];
const rootFiles = new Set([
  ".nojekyll", "CNAME", "BingSiteAuth.xml", "robots.txt", "sitemap.xml", "llms.txt",
  "bbd7b9061f3860f68248df85fba27063.txt", "c471a4f8e22b4dc7981a6f4d7b0e3912.txt",
]);
const keep = (source) => !path.basename(source).startsWith(".") && path.basename(source) !== "node_modules";

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output);
for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
  if (entry.isFile() && (/\.(?:html|css|js)$/.test(entry.name) || rootFiles.has(entry.name))) {
    fs.copyFileSync(path.join(root, entry.name), path.join(output, entry.name));
  }
}
for (const folder of publicFolders) {
  fs.cpSync(path.join(root, folder), path.join(output, folder), { recursive: true, filter: keep });
}
console.log("Staged validated public pages and assets in dist/.");
