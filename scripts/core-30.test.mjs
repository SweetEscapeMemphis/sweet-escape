import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";

const read = (file) => fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(read("data/specialty-items.js"), context);
const specialties = context.window.SWEET_ESCAPE_SPECIALTIES.items;

test("one Memphis homepage heading leads to six accessible category sections", () => {
  const home = read("index.html");
  assert.equal(home.match(/<h1\b/g).length, 1);
  assert.match(home, /Ice cream shop <span>in Memphis, TN<\/span>/);
  for (const page of ["flavors", "yogurt", "gelato", "milkshakes", "specialties", "ice-cream-cakes"]) {
    assert.ok(home.includes('<h2><a href="/' + page + '.html">'), page);
  }
});

test("catalog actions lead to the correct menu filter and retain the full flavor list", () => {
  for (const group of ["yogurt", "gelato"]) {
    const page = read(group + ".html");
    assert.ok(page.includes('class="home-button primary" href="/stock.html?type=' + group + '#stock-list"'));
    assert.ok(page.includes('class="home-button secondary" href="#' + group + '-flavors"'));
    assert.ok(page.includes('data-menu-summary="' + group + '"'));
  }
  assert.match(read("yogurt.html"), /href="\/specialties\/self-serve-frozen-yogurt\/"/);
  assert.match(read("specialties/self-serve-frozen-yogurt/index.html"), /href="\/yogurt.html"/);
});

test("catalog summary counts valid IDs only, handles wildcard selections and fails safely", async () => {
  async function summary(group, values, updatedAt = "2026-02-04T02:00:00Z") {
    const el = { dataset: { menuSummary: group }, textContent: "" };
    const catalog = { flavors: [{ id: "vanilla" }, { id: "chocolate" }] };
    const window = { SWEET_ESCAPE_GELATO_FLAVORS: catalog, SWEET_ESCAPE_YOGURT_FLAVORS: catalog };
    const sandbox = vm.createContext({ window, document: { querySelector: () => el } });
    vm.runInContext(read("stock-store.js"), sandbox);
    window.SweetEscapeStock.load = async () => values === null ? null : { updatedAt, [group]: values };
    await vm.runInContext(read("catalog-menu.js"), sandbox);
    return el.textContent;
  }
  assert.match(await summary("yogurt", ["vanilla", "unknown"]), /^1 flavor listed on Feb 3, 2026, 8:00 PM CST/);
  assert.match(await summary("gelato", "*"), /^2 flavors listed/);
  assert.equal(await summary("gelato", null), "");
  assert.equal(await summary("yogurt", [], "invalid"), "");
});

test("every specialty has one directory entry, a menu status, distinct serving advice and a matching stock alert", () => {
  const catalog = read("specialties.html");
  const directory = read("item-directory.html");
  const restock = JSON.parse(read("data/restock-items.json"));
  const builder = read("build-a-sundae.html");
  assert.equal(new Set(specialties.map(item => item.serving)).size, specialties.length);
  for (const item of specialties) {
    const slug = "specialties/" + item.id;
    const page = read(slug + "/index.html");
    const link = 'href="/' + slug + '/"';
    assert.ok(catalog.includes(link));
    assert.equal(directory.split(link).length, 2);
    assert.equal(restock[slug], item.name);
    assert.ok(page.includes('data-group="specialties" data-item-id="' + item.id + '"'));
    assert.ok(page.includes(item.serving.replaceAll("&", "&amp;")));
    assert.notEqual(item.description, item.serving);
    if (item.builderBase) {
      assert.ok(builder.includes('data-base="' + item.builderBase + '" data-doordash-item="'));
      assert.ok(page.includes('href="/build-a-sundae.html?base=' + item.builderBase + '"'));
    }
  }
  assert.match(read("specialties/peanut-butter-cookie-dough-sundae/index.html"), /Contains peanuts\./);
});

test("cake inquiries go to the shop and milkshake guides point to the category page", () => {
  assert.match(read("ice-cream-cakes.html"), /class="home-button primary" href="tel:\+19017185812"/);
  assert.match(read("ice-cream-party-calculator/index.html"), /href="\/ice-cream-cakes.html" data-analytics-event="calculator_cake_click"/);
  for (const slug of ["first-timers-guide", "after-school-sweet-escape-dessert-ideas", "cookie-dough-vs-brownie-base"]) {
    assert.match(read("blog/" + slug + ".html"), /<a href="\/milkshakes.html">[Mm]ilkshakes?<\/a>/);
  }
});
