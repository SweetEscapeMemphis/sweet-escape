import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { absolute, canonicalFrom, decodeHtml, schemaFrom } from "./local-seo.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const xml = read("sitemap.xml");
const entries = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]).filter((s) => s.includes("<video:video>"));
const tag = (entry, key) => decodeHtml(entry.split("<" + key + ">")[1].split("</" + key + ">")[0]);

test("every published sundae clip has its own watch page and thumbnail", () => {
  assert.ok(xml.includes('xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"'));
  const media = ["media", "sundae-builder"].flatMap((dir) =>
    readdirSync(new URL("assets/" + dir + "/", root)).filter((name) => name.endsWith(".mp4")).map((name) => "/assets/" + dir + "/" + name));
  assert.deepEqual(entries.map((entry) => new URL(tag(entry, "video:content_loc")).pathname).sort(), media.sort());
  assert.equal(new Set(entries.map((entry) => tag(entry, "video:thumbnail_loc"))).size, entries.length);
  assert.equal(new Set(entries.map((entry) => tag(entry, "loc"))).size, entries.length);
});

for (const entry of entries) {
  const url = tag(entry, "loc");
  test("video sitemap, structured data and static player agree for " + url, () => {
    const page = read(new URL(url).pathname.slice(1) + "index.html");
    assert.equal(canonicalFrom(page), url);
    const players = page.match(/<video\b[^>]*>/g);
    assert.equal(players.length, 1);
    const [player] = players;
    assert.match(player, /\bcontrols\b/);
    assert.doesNotMatch(player, /\bhidden\b/);
    const nodes = schemaFrom(page);
    const video = nodes.find((node) => node["@type"] === "VideoObject");
    assert.equal(nodes.find((node) => node["@type"] === "WebPage").mainEntity["@id"], video["@id"]);
    assert.equal(video.name, tag(entry, "video:title"));
    assert.equal(video.description, tag(entry, "video:description"));
    assert.equal(video.uploadDate, tag(entry, "video:publication_date"));
    assert.equal(Math.round(Number(video.duration.match(/^PT([\d.]+)S$/)[1])), Number(tag(entry, "video:duration")));
    for (const [attr, key, prop] of [["src", "content_loc", "contentUrl"], ["poster", "thumbnail_loc", "thumbnailUrl"]]) {
      const resource = absolute(player.split(attr + '="')[1].split('"')[0]);
      assert.equal(resource, video[prop]);
      assert.equal(resource, tag(entry, "video:" + key));
      assert.ok(existsSync(new URL(new URL(resource).pathname.slice(1), root)));
    }
  });
}
