import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const folders = ["", "account", "stock-alert", "stock-alert-dashboard", "data", "scripts"];
let count = 0;
for (const folder of folders) {
  const directory = path.join(root, folder);
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:js|mjs)$/.test(entry.name)) continue;
    execFileSync(process.execPath, ["--check", path.join(directory, entry.name)], { stdio: "inherit" });
    count++;
  }
}
console.log(`Syntax checked ${count} frontend, data, and script modules.`);
