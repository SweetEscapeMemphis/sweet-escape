import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { rewards, eligibility, rewardsFaq } from "../data/rewards.mjs";

test("both public and account catalogs show the confirmed seven ascending Clover tiers", () => {
  assert.deepEqual(rewards.map(({ points, title }) => [points, title]), [
    [25, "10% off a future purchase"], [50, "15% off a future purchase"],
    [75, "Free Scoop"], [100, "20% off a future purchase"], [125, "Free Cookie Sandwich"],
    [150, "Free Signature Cup"], [175, "Free Milkshake"],
  ]);
  assert.equal(new Set(rewards.map(({ icon }) => icon)).size, 5);
  for (const path of ["../rewards.html", "../account/index.html"]) {
    const text = readFileSync(new URL(path, import.meta.url), "utf8");
    const catalog = text.split("<!-- BEGIN: rewards catalog -->")[1].split("<!-- END: rewards catalog -->")[0];
    assert.deepEqual([...catalog.matchAll(/>(\d+) points</g)].map(([, points]) => Number(points)), rewards.map(({ points }) => points));
    assert.ok(catalog.includes(eligibility));
    assert.equal([...catalog.matchAll(/class="reward-icon"/g)].length, 7);
  }
  const publicPage = readFileSync(new URL("../rewards.html", import.meta.url), "utf8");
  const [, schema] = publicPage.match(/<!-- BEGIN: rewards schema -->\s*<script type="application\/ld\+json">([\s\S]+?)<\/script>/);
  assert.deepEqual(JSON.parse(schema).mainEntity.map(({ name, acceptedAnswer }) => [name, acceptedAnswer.text]), rewardsFaq);
});

test("generated rewards pages match the central configuration", () => {
  execFileSync(process.execPath, [fileURLToPath(new URL("./generate-rewards.mjs", import.meta.url)), "--check"]);
});
