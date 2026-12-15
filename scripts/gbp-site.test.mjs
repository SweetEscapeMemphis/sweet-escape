import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const origin = "https://www.sweetescapememphis.com";
test("landmark directions lead to the single shop and the current scoop and yogurt lists", () => {
  const block = read("visit.html").split('id="directions"')[1].split("</section>")[0];
  const links = [...block.matchAll(/href="([^"]+)"/g)].map(m => new URL(m[1].replaceAll("&amp;", "&"), origin));
  const routes = links.filter(link => link.pathname === "/maps/dir/");
  assert.equal(routes.length, 4);
  assert.ok(routes.every(link => link.searchParams.get("destination_place_id") === "ChIJBRpy6fudf4gRADWgBnrQIoU"));
  assert.ok(routes.some(link => link.searchParams.get("origin").startsWith("6903 Great View Dr N")));
  assert.deepEqual(links.filter(link => link.origin === origin && link.pathname === "/stock.html" &&
    link.hash === "#stock-list").map(link => link.searchParams.get("type")).sort(), ["scoops", "yogurt"]);
  assert.match(read("stock.html"), /id="stock-list"/);
});
const read = (route) => fs.readFileSync(new URL(`../${route}`, import.meta.url), "utf8");
const entities = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .flatMap((match) => {
    const payload = JSON.parse(match[1]);
    return payload["@graph"] ?? [payload];
  });

test("the live menu and the seven catalog items refer to the same storefront", () => {
  const home = entities(read("index.html")).find((node) => node["@type"] === "IceCreamShop");
  assert.equal(home["@id"], `${origin}/#business`);
  assert.equal(home.address.streetAddress, "1674 Whitten Rd, Suite 106");
  const stock = read("stock.html");
  const menu = entities(stock).find((node) => node["@type"] === "Menu");
  assert.equal(menu["@id"], home.hasMenu["@id"]);
  const refs = menu.hasMenuSection.flatMap((section) => section.hasMenuItem || []);
  assert.equal(new Set(refs.map((ref) => ref["@id"])).size, 7);
  for (const ref of refs) {
    const href = new URL(ref["@id"]);
    assert.equal(href.origin, origin);
    const details = read(`${href.pathname.slice(1)}index.html`);
    const page = entities(details).find((node) => node["@type"] === "WebPage");
    assert.equal(page.about["@id"], home["@id"]);
    assert.equal(page.mainEntity["@id"], ref["@id"]);
    assert.equal(page.mainEntity.url, page.url);
    assert.match(details, /<a href="\/visit\.html#directions">Get directions to the shop<\/a>/);
  }
  assert.match(stock, /href="\/specialties\/dubai-dream\//);
  assert.match(stock, /href="\/specialties\/ice-cream-nachos\//);
});

test("the Google review invitation is public and the campaign destinations have clean canonicals", () => {
  assert.match(read("visit.html"), /href="https:\/\/g\.page\/r\/CQA1oAZ60CKFEBM\/review"[^>]*>Write a Google review/);
  for (const [file, route] of [["index.html", "/"], ["stock.html", "/stock.html"]]) {
    const html = read(file);
    const canonical = html.match(/rel="canonical" href="([^"]+)"/)?.[1];
    assert.equal(canonical, `${origin}${route}`);
  }
});
