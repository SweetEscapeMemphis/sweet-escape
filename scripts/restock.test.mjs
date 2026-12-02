import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const backend = readFileSync(new URL("../restock/Code.gs", import.meta.url), "utf8");
const catalog = JSON.parse(readFileSync(new URL("../data/restock-items.json", import.meta.url), "utf8"));
const endpoint = "https://script.google.com/macros/s/test/exec";
const email = "customer@example.com";

function service() {
  const sent = [];
  const properties = {};
  const triggers = [];
  let stock = { updatedAt: "2026-12-02T12:00:00Z", scoops: [], yogurt: [], gelato: [] };
  let failDelivery = false;
  const context = vm.createContext({
    console: { warn() {} },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (key) => properties[key],
      getProperties: () => ({ ...properties }),
      setProperty: (key, value) => { properties[key] = value; },
      setProperties: (values) => Object.assign(properties, values),
      deleteProperty: (key) => { delete properties[key]; },
    }) },
    MailApp: { getRemainingDailyQuota: () => 100, sendEmail: (mail) => {
      if (failDelivery) throw new Error("Mail temporarily unavailable");
      sent.push(mail);
    } },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {} }) },
    UrlFetchApp: { fetch: (url) => ({ getContentText: () => {
      assert.equal(new URL(url).origin, "https://www.sweetescapememphis.com");
      return JSON.stringify(url.includes("/data/stock.json?") ? stock : catalog);
    } }) },
    ScriptApp: {
      getService: () => ({ getUrl: () => endpoint }),
      getProjectTriggers: () => triggers.map((name) => ({ getHandlerFunction: () => name })),
      newTrigger: (name) => ({ timeBased: () => ({ everyMinutes: (minutes) => ({ create: () => {
        assert.equal(minutes, 5);
        triggers.push(name);
      } }) }) }),
    },
    Utilities: {
      getUuid: randomUUID,
      DigestAlgorithm: { SHA_256: "sha256" },
      computeDigest: (algorithm, value) => createHash(algorithm).update(value).digest(),
      base64EncodeWebSafe: (bytes) => bytes.toString("base64url"),
    },
    HtmlService: { createHtmlOutput: (markup) => ({ markup, setTitle() { return this; }, addMetaTag() { return this; } }) },
  });
  vm.runInContext(backend, context);
  return {
    sent, properties, triggers,
    post: (parameter) => context.doPost({ parameter }).markup,
    get: (parameter) => context.doGet({ parameter }).markup,
    poll: () => context.checkPublishedStock(),
    install: () => context.installStockTrigger(),
    changeStock: (updates) => { stock = { ...stock, ...updates }; },
    failDelivery: () => { failDelivery = true; },
    restoreDelivery: () => { failDelivery = false; },
    token: () => new URL(sent[0].body.match(/https:\/\/script\.google\.com\/[^\s]+/)[0]).searchParams.get("token"),
  };
}

const signup = (api, item, address = email) => api.post({ action: "signup", item, email: address });
const confirm = (api) => api.post({ action: "confirm", token: api.token() });

test("publishing the selected flavor sends one alert to a confirmed address", () => {
  const api = service();
  assert.match(signup(api, "scoops/chocolate", " CUSTOMER@example.com "), /Check your inbox/);
  signup(api, "scoops/chocolate");
  assert.equal(api.sent.length, 1);
  assert.equal(api.sent[0].to, email);
  api.changeStock({ yogurt: ["chocolate"] });
  api.poll();
  api.changeStock({ scoops: ["chocolate"] });
  api.get({ action: "confirm", token: api.token() });
  api.poll();
  assert.equal(api.sent.length, 1);
  assert.match(confirm(api), /Your alert is confirmed/);
  api.poll();
  api.poll();
  assert.equal(api.sent.length, 2);
  assert.match(api.sent[1].subject, /Chocolate is back/);
  assert.match(api.sent[1].body, /https:\/\/www\.sweetescapememphis\.com\/stock\.html/);
  assert.equal(Object.keys(api.properties).filter((key) => key.startsWith("alert:")).length, 0);
});

test("an item already in stock must disappear before a later stock alert", () => {
  const api = service();
  api.changeStock({ gelato: "*" });
  signup(api, "gelato/alphonso-mango");
  confirm(api);
  api.poll();
  assert.equal(api.sent.length, 1);
  api.changeStock({ gelato: [] });
  api.poll();
  assert.equal(api.sent.length, 1);
  api.changeStock({ gelato: ["alphonso-mango"] });
  api.poll();
  assert.equal(api.sent.length, 2);
});

test("a specialty without an old stock field waits for a real listing and retries failed mail", () => {
  const api = service();
  signup(api, "specialties/dubai-dream");
  confirm(api);
  api.poll();
  api.changeStock({ specialties: ["brownie-base"] });
  api.poll();
  assert.equal(api.sent.length, 1);
  api.changeStock({ specialties: ["brownie-base", "dubai-dream"] });
  api.failDelivery();
  api.poll();
  assert.equal(api.sent.length, 1);
  api.restoreDelivery();
  api.poll();
  assert.match(api.sent[1].subject, /Dubai Dream is back/);
});

test("cancellation, invalid submissions, and malformed stock never send an alert", () => {
  const api = service();
  assert.match(signup(api, "scoops/not-a-flavor"), /Item unavailable/);
  assert.match(signup(api, "scoops/chocolate", "bad\naddress"), /Check your email address/);
  assert.equal(api.sent.length, 0);
  signup(api, "scoops/chocolate");
  confirm(api);
  assert.match(api.post({ action: "cancel", token: api.token() }), /Alert canceled/);
  api.changeStock({ scoops: ["chocolate"] });
  api.poll();
  assert.equal(api.sent.length, 1);
  api.changeStock({ scoops: true });
  assert.throws(api.poll, /Invalid published stock/);
});

test("installing the stock check twice creates one trigger", () => {
  const api = service();
  api.install();
  api.install();
  assert.deepEqual(api.triggers, ["checkPublishedStock"]);
});

test("every listed item has its own alert control in the directory and its detail page", () => {
  const directory = readFileSync(new URL("../item-directory.html", import.meta.url), "utf8");
  for (const id of Object.keys(catalog)) {
    const control = `data-restock-item="${id}"`;
    assert.ok(directory.includes(control), id);
    assert.ok(readFileSync(new URL(`../${id}/index.html`, import.meta.url), "utf8").includes(control), id);
  }
});
