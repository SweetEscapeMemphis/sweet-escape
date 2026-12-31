import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = file => fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
const stockPage = read("stock-page.js");

async function render(updatedAt, { preview = false, failed = false, fallbackFocused = false } = {}) {
  const nodes = new Map();
  const element = () => ({
    children: [], dataset: {}, listeners: new Map(), hidden: false,
    append(node) { this.children.push(node); },
    contains(node) { return node === this || this.children.some(child => child.contains(node)); },
    addEventListener(type, handler) { this.listeners.set(type, handler); },
    setAttribute() {},
  });
  const document = { createElement: element, querySelector(id) {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id);
  } };
  const fallback = document.querySelector("#stock-catalog-fallback");
  const fallbackLink = element();
  fallback.append(fallbackLink);
  document.activeElement = fallbackFocused ? fallbackLink : element();
  const events = [];
  const window = {
    gtag: (...args) => events.push(args),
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
  return { events, message: nodes.get("#stock-updated").textContent,
    card: nodes.get("#stock-grid")?.children.find(n => n.className === "stock-card")?.innerHTML,
    fallback, fallbackLink };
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

test("a public menu render counts once without search terms, preview or failure", async () => {
  const today = await render("2026-12-16T23:05:00Z");
  assert.equal(today.events.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(today.events[0])),
    ["event", "menu_display", { menu_section: "scoops", menu_freshness: "today" }]);
  assert.equal((await render(null)).events[0][2].menu_freshness, "unknown");
  assert.equal((await render("2026-12-14T14:00:00Z")).events[0][2].menu_freshness, "older");
  for (const options of [{ preview: true }, { failed: true }]) {
    assert.equal((await render(null, options)).events.length, 0);
  }
});

test("catalog fallback stays accessible on load failure or while focused", async () => {
  assert.equal((await render(null, { failed: true })).fallback.hidden, false);
  assert.equal((await render("2026-12-16T23:05:00Z")).fallback.hidden, true);
  const { fallback, fallbackLink } = await render("2026-12-16T23:05:00Z", { fallbackFocused: true });
  assert.equal(fallback.hidden, false);
  const focusout = fallback.listeners.get("focusout");
  assert.equal(typeof focusout, "function");
  focusout({ relatedTarget: fallbackLink });
  assert.equal(fallback.hidden, false);
  focusout({ relatedTarget: null });
  assert.equal(fallback.hidden, true);
});

test("the scoop catalog and drive planner lead to the dated menu without claiming daily stock", () => {
  for (const page of ["stock.html", "flavors.html", "visit.html"]) {
    const html = read(page);
    assert.match(html, /cup or (?:a )?waffle cone/i);
    assert.ok(html.includes('href="tel:+19017185812"'));
    assert.ok(html.includes("destination_place_id=ChIJBRpy6fudf4gRADWgBnrQIoU"));
    if (page !== "stock.html") assert.ok(html.includes('href="/stock.html?type=scoops#stock-list"'));
    assert.doesNotMatch(html, /in stock today|live in-stock menu/i);
  }
  assert.ok(read("stock.html").includes('id="stock-list"'));
  assert.match(read("visit.html"), /up to three flavors/);
});
