import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = file => fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
const stockPage = read("stock-page.js");

async function render(updatedAt, { preview = false, failed = false } = {}) {
  const nodes = new Map();
  const element = () => ({
    children: [], append(node) { this.children.push(node); },
    addEventListener() {}, setAttribute() {},
  });
  const document = { createElement: element, querySelector(id) {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id);
  } };
  const window = {
    location: {search: preview ? "?preview=yogurt" : "?type=scoops"},
    SweetEscapeStock: {
      load: async () => failed ? null : { updatedAt },
      readYogurtPreview: () => ({ yogurt: [] }),
      availableItems: stock => stock && [{ id: "mint-chip", name: "Mint Chip", type: "Scoops",
        href: "/scoops/mint-chip/", image: "mint.webp", category: "Ice Cream" }],
    },
  };
  // December 16 at 6:30 pm in Memphis, already December 17 in UTC.
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : ["2026-12-17T00:30:00Z"])); }
  }
  await vm.runInNewContext(stockPage, { window, document, Date: Clock, Intl, URLSearchParams });
  return { message: nodes.get("#stock-updated").textContent,
    card: nodes.get("#stock-grid")?.children.find(n => n.className === "stock-card")?.innerHTML };
}

test("menu freshness uses the Memphis date across midnight UTC", async () => {
  const fresh = await render("2026-12-16T23:05:00Z");
  assert.match(fresh.message, /Updated today at 5:05\s*PM CST/);
  assert.match(fresh.card, /In stock/);
  const older = await render("2026-12-15T00:24:14.172Z");
  assert.match(older.message, /Dec 14, 2026 at 6:24\s*PM CST.*may differ/);
  assert.doesNotMatch(older.card, /In stock/);
  assert.match(older.card, /On latest menu/);
});

test("missing, invalid and future dates never claim current stock", async () => {
  for (const stamp of [null, "invalid", "2026-12-17T01:30:00Z"]) {
    const result = await render(stamp);
    assert.match(result.message, /time is unavailable/);
    assert.doesNotMatch(result.card, /In stock/);
  }
  const draft = await render(null, { preview: true });
  assert.match(draft.message, /preview/);
  assert.doesNotMatch(draft.card, /In stock|Notify me/);
  assert.match((await render(null, { failed: true })).message, /couldn’t load/);
});

test("Google menu visitors can call before traveling or leave an honest review after visiting", () => {
  const menu = read("stock.html");
  const beforeCards = menu.split('id="stock-list"')[1].split('id="stock-grid"')[0];
  assert.match(beforeCards, /id="stock-updated" role="status"/);
  assert.ok(beforeCards.includes('href="tel:+19017185812"'));
  const invitation = menu.split('class="stock-feedback"')[1].split("</div>")[0];
  assert.match(invitation, /honest feedback/i);
  assert.ok(invitation.includes('href="https://g.page/r/CQA1oAZ60CKFEBM/review"'));
  assert.doesNotMatch(invitation, /discount|reward|5.star|five.star|if you enjoyed/i);
});
