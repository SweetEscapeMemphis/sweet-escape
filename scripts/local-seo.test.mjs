import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { absolute, canonicalFrom, generateLocalSeo, readArticles, schemaFrom } from "./local-seo.mjs";
import { brand, locations, origin, services } from "./local-seo-config.mjs";

const read = (route) => readFileSync(new URL(`../${route}`, import.meta.url), "utf8");
const articles = readArticles();
const whitten = locations["whitten-road"];
const subset = (html, name) => html.match(new RegExp(`<!-- local-seo:${name}:start -->([\\s\\S]*?)<!-- local-seo:${name}:end -->`))?.[1] ?? "";

test("generated HTML is current: all articles use one publisher, stable page and breadcrumb IDs", () => {
  const state = generateLocalSeo();
  assert.deepEqual(state.changed, []);
  assert.ok(state.articleCount > 100, "should cover the archive, not just new items");
  for (const a of articles.values()) {
    const nodes = schemaFrom(a.html);
    const posting = nodes.find((x) => x["@type"] === "BlogPosting");
    const ids = nodes.map((n) => n["@id"]).filter(Boolean);
    const page = nodes.find((x) => x["@id"] === `${a.canonical}#page`);
    assert.equal(new Set(ids).size, ids.length, a.route);
    assert.equal(canonicalFrom(a.html), a.canonical);
    assert.equal(posting.publisher["@id"], brand.id);
    assert.equal(posting.mainEntityOfPage["@id"], page["@id"]);
    assert.equal(page.mainEntity["@id"], posting["@id"]);
    assert.ok(ids.includes(page.breadcrumb["@id"]));
    assert.ok(nodes.find((n) => n["@id"] === page.breadcrumb["@id"]).itemListElement.some((crumb) => crumb.item === a.canonical));
  }
});

test("brand and storefront identify separate real things, not extra Memphis-area branches", () => {
  assert.equal(Object.keys(locations).length, 1);
  const home = schemaFrom(read("index.html"));
  const visit = schemaFrom(read("visit.html"));
  const site = home.find((n) => n["@type"] === "WebSite");
  const org = home.find((n) => n["@type"] === "Organization");
  const store = home.find((n) => n["@type"] === "IceCreamShop");
  assert.equal(site.publisher["@id"], org["@id"]);
  assert.equal(store["@id"], `${origin}/#business`);
  assert.notEqual(store["@id"], org["@id"]);
  assert.equal(store.parentOrganization["@id"], org["@id"]);
  assert.equal(store.url, absolute(whitten.page));
  assert.equal(store.hasMap, whitten.mapUrl);
  assert.ok(store.sameAs.includes(whitten.profileUrl));
  assert.equal(store.areaServed, undefined, "do not imply a delivery service area");
  assert.deepEqual(store, visit.find((n) => n["@id"] === store["@id"]));
  assert.equal(visit.find((n) => n["@type"] === "ContactPage").mainEntity["@id"], store["@id"]);
});

test("local relationships have visible HTML links and unrelated science gets no storefront markup", () => {
  const entry = articles.get("calvary-waffle-shop-peppermint-ice-cream-memphis");
  const panel = subset(entry.html, "article");
  assert.match(panel, /1674 Whitten Rd, Suite 106/);
  assert.ok(panel.includes(whitten.profileUrl));
  assert.match(panel, /href="\/visit\.html"/);
  assert.match(panel, /href="\/flavors\.html"/);
  assert.match(panel, /href="tel:\+19017185812"/);
  assert.match(panel, /destination_place_id=ChIJBRpy6fudf4gRADWgBnrQIoU/);
  assert.ok(subset(read("visit.html"), "landing").includes(entry.route));
  const art = schemaFrom(entry.html).find((x) => x["@type"] === "BlogPosting");
  assert.equal(art.contentLocation.name, "Memphis, Tennessee");
  assert.equal(art.about, undefined, "Calvary is not Sweet Escape");
  assert.ok(art.mentions.some((r) => r["@id"] === whitten.entityId));
  const untagged = articles.get("navy-concrete-ice-cream-barge");
  assert.equal(subset(untagged.html, "article"), "");
  assert.equal(schemaFrom(untagged.html).find((x) => x["@type"] === "BlogPosting").contentLocation, undefined);
});

test("service pages link to real storefronts and only relevant article lists", () => {
  for (const service of Object.values(services)) {
    const html = read(service.page.slice(1));
    const nodes = schemaFrom(html);
    const serviceNode = nodes.find((n) => n["@type"] === "Service");
    assert.equal(serviceNode.provider["@id"], whitten.entityId);
    assert.equal(serviceNode.availableChannel[0].serviceLocation["@id"], whitten.entityId);
    assert.equal(serviceNode.areaServed[0].name, "Memphis, Tennessee");
    const landing = subset(html, "landing");
    assert.match(landing, /href="\/visit\.html"/);
    assert.ok((landing.match(/href="\/blog\//g) ?? []).length <= 3);
  }
  assert.match(subset(read("milkshakes.html"), "landing"), /malted-milk-sprouted-grain\.html/);
});
