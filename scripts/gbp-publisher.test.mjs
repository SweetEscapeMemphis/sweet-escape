import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { composeDraft, featuredPhoto, photoDimensions, privateState, publishApproved, verifyPublications } from "./gbp-publisher.mjs";
import { rootDir, readArticles } from "./local-seo.mjs";
import { locations, origin } from "./local-seo-config.mjs";

const location = "whitten-road";
const parent = "accounts/111/locations/222"; // synthetic, never sent to Google
const article = readArticles().get("calvary-waffle-shop-peppermint-ice-cream-memphis");
const photo = featuredPhoto(article);
const draft = composeDraft(article, location, photo, parent);
const testToken = "test-token-not-a-credential";
const ok = (obj) => Response.json(obj);

function mocked({ pages = [[]], rejected = null, failAfterSend = false, wrongPlaceId = false, indexHasArticle = true, noindex = false } = {}) {
  const calls = [];
  return { calls, fetcher: async (target, options) => {
    const url = new URL(target);
    calls.push([options.method ?? "GET", url.href]);
    if (url.origin === origin) {
      assert.equal(options.headers?.Authorization, undefined);
      if (url.href === photo.url) return new Response(fs.readFileSync(photo.file), { headers: { "Content-Type": "image/jpeg" } });
      if (url.href === article.canonical) return new Response(article.html, { headers: noindex ? { "X-Robots-Tag": "googlebot: noindex" } : {} });
      if (url.pathname === "/blog/") return new Response(`<link rel="canonical" href="${origin}/blog/">${indexHasArticle ? `<a href="${article.route}">Story</a>` : ""}`);
    }
    assert.equal(options.headers.Authorization, `Bearer ${testToken}`);
    if (url.hostname === "mybusinessbusinessinformation.googleapis.com") return ok({
      title: locations[location].name, metadata: { placeId: wrongPlaceId ? "wrong" : locations[location].placeId },
    });
    if (url.hostname === "mybusiness.googleapis.com") {
      assert.equal(url.pathname, `/v4/${parent}/localPosts`);
      if (options.method === "POST") {
        assert.deepEqual(JSON.parse(options.body), draft.payload);
        if (failAfterSend) throw new Error("connection closed");
        if (rejected) return new Response(null, { status: rejected });
        return ok({ name: `${parent}/localPosts/333`, state: "PROCESSING" });
      }
      const page = Number(url.searchParams.get("pageToken") || 0);
      return ok({ localPosts: pages[page], ...(page + 1 < pages.length ? { nextPageToken: String(page + 1) } : {}) });
    }
    throw new Error(`Unexpected request: ${url.origin}`);
  } };
}
function options(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "sweet-gbp-test-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return { entry: article, photo, location, parent, token: testToken, directory, enabled: true, approval: draft.approval };
}

test("the approved payload includes a valid featured-image derivative and a tracked article CTA", () => {
  assert.match(photo.url, /\/assets\/gbp\/[a-f0-9]+\.jpg$/);
  const dim = photoDimensions(fs.readFileSync(photo.file));
  assert.ok(dim.width >= 250 && dim.height >= 250);
  const url = new URL(draft.payload.callToAction.url);
  assert.equal(url.pathname, article.route);
  assert.equal(url.searchParams.get("utm_source"), "google");
  assert.equal(url.searchParams.get("utm_content"), location);
  assert.equal(draft.payload.media[0].sourceUrl, photo.url);
  assert.equal(draft.payload.callToAction.actionType, "LEARN_MORE");
  assert.match(draft.payload.summary, /20 cents in 1956/);
  assert.equal(composeDraft(article, location, photo).approval, null);
  assert.notEqual(composeDraft(article, location, photo, "accounts/111/locations/444").approval, draft.approval);
  assert.notEqual(composeDraft(article, location, { ...photo, digest: "different-bytes" }, parent).approval, draft.approval);
  assert.throws(() => composeDraft(article, "not-our-shop", photo, parent), /not opted in/);
});

test("blocks disabled state, missing approval, stale approval and storage in the repository", async (t) => {
  const opts = options(t);
  const transport = mocked();
  for (const fields of [{ enabled: false }, { approval: undefined }, { approval: "f".repeat(64) }]) {
    await assert.rejects(publishApproved({ ...opts, ...transport, ...fields }), /disabled|Approval/);
  }
  assert.deepEqual(transport.calls, []);
  assert.throws(() => privateState(path.join(rootDir, "publish-state")), /outside any Git checkout/);
});

test("production verification rejects a missing index link, a robots block, or altered image bytes", async () => {
  await verifyPublications(article, photo, mocked().fetcher);
  await assert.rejects(verifyPublications(article, photo, mocked({ indexHasArticle: false }).fetcher), /index link/);
  await assert.rejects(verifyPublications(article, photo, mocked({ noindex: true }).fetcher), /crawlable/);
  await assert.rejects(verifyPublications(article, { ...photo, digest: "altered" }, mocked().fetcher), /reviewed asset/);
});

test("checks the live Google Place ID and scans paginated posts before any write", async (t) => {
  const opts = options(t);
  const wrong = mocked({ wrongPlaceId: true });
  await assert.rejects(publishApproved({ ...opts, ...wrong }), /Place ID/);
  assert.ok(wrong.calls.every(([method]) => method === "GET"));
  const duplicate = mocked({ pages: [[], [{ callToAction: { url: `${article.canonical}?utm_source=other` }, state: "LIVE" }]] });
  assert.equal((await publishApproved({ ...opts, ...duplicate })).status, "existing-google-post");
  assert.ok(duplicate.calls.some(([, href]) => href.endsWith("pageToken=1")));
  assert.ok(duplicate.calls.every(([method]) => method === "GET"));
});

test("submits once, distinguishes processing from live, and does not log credentials", async (t) => {
  const opts = options(t);
  const transport = mocked();
  const result = await publishApproved({ ...opts, ...transport });
  assert.equal(result.status, "submitted");
  assert.equal(result.googleState, "PROCESSING");
  assert.equal((await publishApproved({ ...opts, ...transport })).status, "already-recorded");
  assert.equal(transport.calls.filter(([method]) => method === "POST").length, 1);
  const log = fs.readFileSync(path.join(opts.directory, "publish.jsonl"), "utf8");
  assert.match(log, /"status":"attempted"/);
  assert.match(log, /"status":"submitted"/);
  assert.doesNotMatch(log, new RegExp(testToken));
});

test("does not retry an uncertain write; read-only reconciliation handles a post found later", async (t) => {
  const opts = options(t);
  const flaky = mocked({ failAfterSend: true });
  await assert.rejects(publishApproved({ ...opts, ...flaky }), /connection closed/);
  const scan = mocked();
  await assert.rejects(publishApproved({ ...opts, ...scan }), /Outcome is uncertain/);
  assert.ok(scan.calls.every(([method]) => method === "GET"));
  const found = mocked({ pages: [[{ callToAction: draft.payload.callToAction, state: "LIVE" }]] });
  assert.equal((await publishApproved({ ...opts, ...found, reconcile: true, approval: undefined })).googleState, "LIVE");
  assert.ok(found.calls.every(([method]) => method === "GET"));
});
