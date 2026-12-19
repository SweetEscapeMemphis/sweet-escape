import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const origin = "https://www.sweetescapememphis.com";
test("landmark directions lead to the single shop and the current scoop and yogurt lists", () => {
  const block = read("visit.html").split('id="directions"')[1].split("</section>")[0];
  const links = [...block.matchAll(/href="([^"]+)"/g)].map(m => new URL(m[1].replaceAll("&amp;", "&"), origin));
  const routes = links.filter(link => link.pathname === "/maps/dir/");
  const fixed = routes.filter(link => link.searchParams.has("origin"));
  assert.equal(routes.length, 6);
  assert.equal(fixed.length, 5);
  assert.ok(fixed.every(link => link.searchParams.get("travelmode") === "driving"));
  assert.equal(new Set(fixed.map(link => link.searchParams.get("origin"))).size, 5);
  assert.equal(fixed.at(-1).searchParams.get("origin"), "SYCAMORE VIEW ROAD at I-40 HWY, Memphis, TN 38134");
  assert.ok(fixed.some(link => link.searchParams.get("origin") === "8457 Trinity Rd, Memphis, TN 38018"));
  assert.deepEqual([...block.matchAll(/data-route-start="([^"]+)"/g)].map(m => m[1]),
    ["shelby_farms", "cordova_library", "wolfchase", "bartlett", "sycamore_view"]);
  assert.ok(routes.every(link => link.searchParams.get("destination_place_id") === "ChIJBRpy6fudf4gRADWgBnrQIoU"));
  assert.ok(fixed.some(link => link.searchParams.get("origin") === "6903 Great View Dr N, Memphis, TN 38134"));
  assert.deepEqual(links.filter(link => link.origin === origin && link.pathname === "/stock.html" &&
    link.hash === "#stock-list").map(link => link.searchParams.get("type")).sort(), ["scoops", "yogurt"]);
  assert.match(read("stock.html"), /id="stock-list"/);
});
test("the Google menu destination exposes directions above the list and from filtered scoops", () => {
  const stock = read("stock.html");
  const [intro, browser] = stock.split('id="stock-list"');
  assert.match(intro, /href="#stock-list">Browse flavors/);
  assert.match(intro, /class="stock-visit-actions"[\s\S]+destination_place_id=ChIJBRpy6fudf4gRADWgBnrQIoU[^>]*>Get directions/);
  assert.match(intro, /href="\/visit.html#directions"/);
  assert.match(browser.split('id="stock-grid"')[0], /href="\/visit.html#directions"/);
  assert.match(read("milkshakes.html"), /href="\/stock.html\?type=scoops#stock-list"/);
});
const read = (route) => fs.readFileSync(new URL(`../${route}`, import.meta.url), "utf8");
const entities = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .flatMap((match) => {
    const payload = JSON.parse(match[1]);
    return payload["@graph"] ?? [payload];
  });

test("the live menu links nine catalog items and two shop-confirmed specialties to the same storefront", () => {
  const home = entities(read("index.html")).find((node) => node["@type"] === "IceCreamShop");
  assert.equal(home["@id"], `${origin}/#business`);
  assert.equal(home.address.streetAddress, "1674 Whitten Rd, Suite 106");
  const stock = read("stock.html");
  const menu = entities(stock).find((node) => node["@type"] === "Menu");
  assert.equal(menu["@id"], home.hasMenu["@id"]);
  const refs = menu.hasMenuSection.flatMap((section) => section.hasMenuItem || []);
  assert.equal(new Set(refs.map((ref) => ref["@id"])).size, 11);
  const inquiries = refs.filter(ref => ref["@type"] === "MenuItem");
  assert.deepEqual(inquiries.map(ref => ref.name), ["Ice Cream Cake", "Rose Cone"]);
  const specialties = read("specialties.html");
  for (const ref of inquiries) {
    const link = new URL(ref["@id"]);
    const destination = ref.name === "Ice Cream Cake" ? "/ice-cream-cakes.html" : "/specialties.html#rose-cone";
    assert.equal(ref.url, origin + destination);
    assert.equal(link.origin + link.pathname, origin + "/specialties.html");
    assert.ok(stock.includes('href="' + destination + '">' + ref.name + '</a>'));
    const article = specialties.split('<article id="' + link.hash.slice(1) + '">')[1].split('</article>')[0];
    assert.ok(article.includes('<h3>' + ref.name + '</h3>'));
    assert.equal(ref.offers, undefined);
  }
  const catalog = refs.filter(ref => !ref["@type"]);
  assert.equal(catalog.length, 9);
  for (const ref of catalog) {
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

test("the first screen and mobile press link open directions to the same Whitten Road shop", () => {
  for (const [file, marker] of [["index.html", 'class="hero-visit"'], ["press.html", 'class="mobile-action-bar"']]) {
    const link = new URL(read(file).split(marker)[1].match(/href="([^"]+)"/)[1].replaceAll("&amp;", "&"));
    assert.equal(link.origin + link.pathname, "https://www.google.com/maps/dir/");
    assert.equal(link.searchParams.get("destination_place_id"), "ChIJBRpy6fudf4gRADWgBnrQIoU");
    assert.equal(link.searchParams.get("destination"), "1674 Whitten Rd, Suite 106, Memphis, TN 38134");
    assert.equal(link.searchParams.has("origin"), false);
  }
  const html = read("press.html");
  const page = entities(html).find(node => node["@type"] === "WebPage");
  assert.equal(page.about["@id"], origin + "/#business");
  assert.ok(page.citation.includes("https://choose901.com/frozen-treats-in-memphis/#scoops"));
  for (const url of page.citation) assert.ok(html.includes('href="' + url + '"'));
});
