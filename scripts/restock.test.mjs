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
  let mailQuota = 100;
  let firebaseAccount;
  let lookupCount = 0;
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
    MailApp: { getRemainingDailyQuota: () => mailQuota, sendEmail: (mail) => {
      if (failDelivery) throw new Error("Mail temporarily unavailable");
      sent.push(mail);
    } },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {} }) },
    UrlFetchApp: { fetch: (url, options) => {
      const origin = new URL(url).origin;
      if (origin === "https://identitytoolkit.googleapis.com") {
        lookupCount++;
        const { idToken } = JSON.parse(options.payload);
        const accepted = firebaseAccount?.token === idToken;
        return {
          getResponseCode: () => accepted ? 200 : 400,
          getContentText: () => JSON.stringify({ users: accepted ? [firebaseAccount.profile] : [] }),
        };
      }
      assert.equal(origin, "https://www.sweetescapememphis.com");
      return { getContentText: () => JSON.stringify(url.includes("/data/stock.json?") ? stock : catalog) };
    } },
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
      base64DecodeWebSafe: (value) => Buffer.from(value, "base64url"),
      newBlob: (bytes) => ({ getDataAsString: () => bytes.toString("utf8") }),
      DigestAlgorithm: { SHA_256: "sha256" },
      computeDigest: (algorithm, value) => createHash(algorithm).update(value).digest(),
      base64EncodeWebSafe: (bytes) => bytes.toString("base64url"),
    },
    ContentService: { MimeType: { JSON: "application/json" }, createTextOutput: (content) => ({ content, setMimeType() { return this; } }) },
    HtmlService: { createHtmlOutput: (markup) => ({ markup, setTitle() { return this; }, addMetaTag() { return this; } }) },
  });
  vm.runInContext(backend, context);
  return {
    sent, properties, triggers,
    get lookupCount() { return lookupCount; },
    setFirebaseAccount: (token, profile) => { firebaseAccount = { token, profile }; },
    post: (parameter) => context.doPost({ parameter }).markup,
    postJson: (parameter) => JSON.parse(context.doPost({ parameter: { ...parameter, format: "json" } }).content),
    get: (parameter) => context.doGet({ parameter }).markup,
    poll: () => context.checkPublishedStock(),
    install: () => context.installStockTrigger(),
    changeStock: (updates) => { stock = { ...stock, ...updates }; },
    failDelivery: () => { failDelivery = true; },
    restoreDelivery: () => { failDelivery = false; },
    setMailQuota: (quota) => { mailQuota = quota; },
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
  const [record] = Object.entries(api.properties).filter(([key]) => key.startsWith("alert:")).map(([, value]) => JSON.parse(value));
  assert.ok(record.sentAt);
  assert.equal(record.email, undefined);
  assert.equal(record.token, undefined);
  api.changeStock({ scoops: [] });
  api.poll();
  api.changeStock({ scoops: ["chocolate"] });
  api.poll();
  assert.equal(api.sent.length, 2, "a previously confirmed one-time signup stays one-time");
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


function accountToken(overrides = {}) {
  const project = "sweet-escape-accounts";
  const claims = { firebase: { sign_in_provider: "google.com" }, aud: project, iss: `https://securetoken.google.com/${project}`, sub: "test-user", exp: Math.floor(Date.now() / 1000) + 3600, ...overrides };
  return `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;
}

test("account alerts use the verified Firebase email and retain the confirmation flow", () => {
  const api = service();
  const idToken = accountToken();
  api.setFirebaseAccount(idToken, { localId: "test-user", email, emailVerified: true });
  assert.match(api.post({ action: "account-signup", item: "scoops/chocolate", idToken, email: "unrelated@example.com" }), /Check your inbox/);
  assert.equal(api.sent.length, 1);
  assert.equal(api.sent[0].to, email);
  assert.match(confirm(api), /Your alert is confirmed/);
});

test("account alerts reject mismatched, expired, unverified, and unrecognized account tokens", () => {
  const api = service();
  const post = (idToken) => api.post({ action: "account-signup", item: "scoops/chocolate", idToken });
  assert.match(post(accountToken({ aud: "elsewhere" })), /Sign in again/);
  assert.match(post(accountToken({ exp: 1 })), /Sign in again/);
  assert.match(post(accountToken({ firebase: { sign_in_provider: "phone" } })), /Sign in again/);
  assert.equal(api.lookupCount, 0);
  const idToken = accountToken();
  assert.match(post(idToken), /Sign in again/);
  api.setFirebaseAccount(idToken, { localId: "other-user", email, emailVerified: true });
  assert.match(post(idToken), /Sign in again/);
  api.setFirebaseAccount(idToken, { localId: "test-user", email, emailVerified: false });
  assert.match(post(idToken), /Sign in again/);
  api.setFirebaseAccount(idToken, { localId: "test-user", email, emailVerified: true, disabled: true });
  assert.match(post(idToken), /Sign in again/);
  assert.equal(api.sent.length, 0);
});

test("only the verified store sign-in can read the owner alert dashboard", () => {
  const api = service();
  const item = "scoops/chocolate";
  const idToken = accountToken();
  const owner = "sweetescapememphis@gmail.com";
  const request = { action: "owner-alert-requests", email: owner };
  assert.equal(api.postJson(request).signIn, true);
  api.setFirebaseAccount(idToken, { localId: "test-user", email, emailVerified: true, displayName: "Example Customer" });
  assert.equal(api.postJson({ action: "account-signup", item, idToken }).ok, true);
  const denied = api.postJson({ ...request, idToken });
  assert.equal(denied.forbidden, true);
  assert.equal("requests" in denied, false);
  api.setFirebaseAccount(idToken, { localId: "test-user", email: owner, emailVerified: false });
  assert.equal(api.postJson({ ...request, idToken }).signIn, true);
  api.setFirebaseAccount(idToken, { localId: "test-user", email: owner, emailVerified: true });
  const { requests } = api.postJson({ ...request, idToken });
  assert.deepEqual(Object.keys(requests[0]).sort(), ["customer", "email", "flavor", "item", "requestedAt", "status"]);
  assert.equal(requests[0].customer, "Example Customer");
  assert.equal(requests[0].email, email);
  assert.equal(requests[0].flavor, "Chocolate");
  assert.equal(requests[0].status, "pending");
});

test("the store dashboard tracks confirmations and both cancellation paths without including guests", () => {
  const api = service();
  const customerToken = accountToken();
  const ownerToken = accountToken({ sub: "store-test-user" });
  const selectCustomer = () => api.setFirebaseAccount(customerToken, { localId: "test-user", email, emailVerified: true });
  const report = () => {
    api.setFirebaseAccount(ownerToken, { localId: "store-test-user", email: "sweetescapememphis@gmail.com", emailVerified: true });
    return api.postJson({ action: "owner-alert-requests", idToken: ownerToken }).requests;
  };
  signup(api, "scoops/vanilla", "guest@example.net");
  assert.deepEqual(report(), []);
  selectCustomer();
  const register = (item) => api.postJson({ action: "account-signup", idToken: customerToken, item, recurring: "1" });
  assert.equal(register("scoops/chocolate").ok, true);
  assert.equal(register("scoops/chocolate").ok, true);
  assert.equal(api.sent.length, 2);
  const linkToken = new URL(api.sent.at(-1).body.match(/https:\/\/www\.sweetescapememphis\.com\/stock-alert\/#[^\s]+/)[0]);
  const token = new URLSearchParams(linkToken.hash.slice(1)).get("token");
  const pending = report();
  assert.deepEqual(pending.map((request) => request.status), ["pending"]);
  assert.equal(api.postJson({ action: "confirm", token }).ok, true);
  assert.deepEqual(report().map((request) => request.status), ["active"]);
  selectCustomer();
  assert.equal(api.postJson({ action: "account-cancel", item: "scoops/chocolate", idToken: customerToken }).ok, true);
  assert.deepEqual(report().map((request) => request.status), ["canceled"]);
  selectCustomer();
  assert.equal(register("scoops/chocolate").ok, true);
  const secondLink = new URL(api.sent.at(-1).body.match(/https:\/\/www\.sweetescapememphis\.com\/stock-alert\/#[^\s]+/)[0]);
  const secondToken = new URLSearchParams(secondLink.hash.slice(1)).get("token");
  assert.equal(api.postJson({ action: "cancel", token: secondToken }).ok, true);
  const closed = report();
  assert.deepEqual(closed.map((request) => request.status), ["canceled", "canceled"]);
  assert.equal(closed[1].requestedAt, pending[0].requestedAt);
});


test("website signup replaces an old pending email with working Sweet Escape links", () => {
  const api = service();
  const item = "scoops/chocolate";
  signup(api, item);
  const result = api.postJson({ action: "signup", item, email });
  assert.equal(result.title, "Check your inbox");
  assert.equal(result.ok, true);
  assert.equal(api.sent.length, 2);
  const [confirmUrl, cancelUrl] = api.sent[1].body.match(/https:\/\/www\.sweetescapememphis\.com\/stock-alert\/#[^\s]+/g);
  const parameters = (url) => Object.fromEntries(new URLSearchParams(new URL(url).hash.slice(1)));
  assert.equal(parameters(confirmUrl).action, "confirm");
  assert.equal(parameters(cancelUrl).action, "cancel");
  api.postJson({ action: "signup", item, email });
  assert.equal(api.sent.length, 2);
  assert.match(api.postJson(parameters(confirmUrl)).title, /Your alert is confirmed/);
  assert.match(api.postJson(parameters(cancelUrl)).title, /Alert canceled/);
});


test("account history tracks past sends and open alerts for the verified email only", () => {
  const api = service();
  const idToken = accountToken();
  const customer = { localId: "test-user", email: email.toUpperCase(), emailVerified: true };
  api.setFirebaseAccount(idToken, customer);
  const item = "scoops/chocolate";
  const history = () => api.postJson({ action: "account-history", idToken, email: "unrelated@example.com" }).alerts;
  assert.deepEqual(history(), []);
  signup(api, item);
  signup(api, "scoops/black-walnut", "unrelated@example.com");
  assert.deepEqual(history().map(({ name, status }) => [name, status]), [["Chocolate", "pending"]]);
  const firstToken = api.token();
  confirm(api);
  assert.equal(history()[0].status, "waiting");
  api.changeStock({ scoops: ["chocolate"] });
  api.failDelivery();
  api.poll();
  assert.equal(history()[0].status, "waiting");
  api.restoreDelivery();
  api.poll();
  const [first] = history();
  assert.equal(first.status, "sent");
  assert.ok(first.date > 0);
  assert.deepEqual(Object.keys(first).sort(), ["date", "item", "name", "status"]);
  assert.equal(api.postJson({ action: "cancel", token: firstToken }).ok, false);
  assert.equal(api.sent.length, 3);

  api.failDelivery();
  assert.equal(api.postJson({ action: "account-signup", item, idToken }).ok, false);
  assert.deepEqual(history(), [first]);
  api.restoreDelivery();
  assert.equal(api.postJson({ action: "account-signup", item, idToken }).ok, true);
  const [, secondToken] = api.sent[3].body.match(/token=([^&]+)&action=confirm/);
  assert.equal(api.postJson({ action: "confirm", token: secondToken }).ok, true);
  assert.deepEqual(history().map((alert) => alert.status).sort(), ["sent", "waiting"]);
  api.changeStock({ scoops: [] });
  api.poll();
  api.changeStock({ scoops: ["chocolate"] });
  api.poll();
  assert.equal(api.sent.length, 5);
  assert.deepEqual(history().map((alert) => alert.status), ["sent", "sent"]);

  api.setFirebaseAccount(idToken, { ...customer, email: "unrelated@example.com" });
  assert.deepEqual(history().map((alert) => alert.item), ["scoops/black-walnut"]);
  api.setFirebaseAccount(idToken, { ...customer, emailVerified: false });
  assert.equal(api.postJson({ action: "account-history", idToken }).ok, false);
  assert.equal(api.postJson({ action: "account-history", idToken: "forged" }).alerts, undefined);
});


test("a verified account can stop pending and confirmed alerts without deleting send history", () => {
  const api = service();
  const idToken = accountToken();
  api.setFirebaseAccount(idToken, { localId: "test-user", email, emailVerified: true });
  const flavor = "scoops/chocolate";
  const yogurt = "yogurt/chocolate";
  const gelato = "gelato/alphonso-mango";
  const otherEmail = "unrelated@example.com";
  const active = () => api.postJson({ action: "account-active-alerts", idToken, email: otherEmail }).items;
  const stop = (item, token = idToken) => api.postJson({ action: "account-cancel", item, idToken: token, email: otherEmail });
  signup(api, flavor);
  const canceledToken = api.token();
  assert.match(confirm(api), /Your alert is confirmed/);
  signup(api, yogurt);
  signup(api, gelato, otherEmail);
  assert.deepEqual(active().sort(), [flavor, yogurt]);
  assert.equal(stop(flavor, "invalid").ok, false);
  assert.equal(stop("../account").ok, false);
  assert.equal(stop(gelato).ok, true);
  assert.ok(Object.values(api.properties).some((value) => JSON.parse(value).email === otherEmail));
  assert.equal(stop(flavor).ok, true);
  assert.equal(stop(flavor).ok, true);
  assert.equal(api.postJson({ action: "confirm", token: canceledToken }).ok, false);
  assert.equal(stop(yogurt).ok, true);
  assert.deepEqual(active(), []);
  api.changeStock({ scoops: ["chocolate"], yogurt: ["chocolate"] });
  api.poll();
  assert.equal(api.sent.length, 3);

  api.changeStock({ scoops: [] });
  signup(api, flavor);
  const sendToken = new URL(api.sent[3].body.match(/https:\/\/script\.google\.com\/[^\s]+/)[0]).searchParams.get("token");
  assert.equal(api.postJson({ action: "confirm", token: sendToken }).ok, true);
  api.changeStock({ scoops: ["chocolate"] });
  api.poll();
  assert.equal(api.sent.length, 5);
  assert.deepEqual(active(), []);
  assert.equal(stop(flavor).ok, true);
  assert.equal(api.postJson({ action: "account-history", idToken }).alerts[0].status, "sent");
});


function websiteAlertLink(mail, action) {
  const urls = mail.body.match(/https:\/\/www\.sweetescapememphis\.com\/stock-alert\/#[^\s]+/g) ?? [];
  return urls.map((url) => Object.fromEntries(new URLSearchParams(new URL(url).hash.slice(1))))
    .find((link) => link.action === action);
}

test("a recurring account alert sends once per return to stock and keeps each delivery in history", () => {
  const api = service();
  const idToken = accountToken();
  api.setFirebaseAccount(idToken, { localId: "test-user", email, emailVerified: true });
  const item = "scoops/chocolate";
  const history = () => api.postJson({ action: "account-history", idToken }).alerts;
  const active = () => api.postJson({ action: "account-active-alerts", idToken }).items;
  assert.equal(api.postJson({ action: "account-signup", idToken, item, recurring: "1" }).ok, true);
  assert.match(api.sent[0].body, /an email each time Chocolate goes out of stock and comes back/);
  assert.match(api.postJson(websiteAlertLink(api.sent[0], "confirm")).message, /each time/);
  assert.equal(history()[0].recurring, true);
  api.changeStock({ scoops: ["chocolate"] });
  api.poll();
  api.changeStock({ updatedAt: "2026-12-02T12:30:00Z", yogurt: ["chocolate"] });
  api.poll();
  assert.equal(api.sent.length, 2);
  api.changeStock({ scoops: [] });
  api.poll();
  api.poll();
  assert.equal(api.sent.length, 2);
  api.changeStock({ scoops: ["chocolate"] });
  api.poll();
  api.poll();
  assert.equal(api.sent.length, 3);
  assert.deepEqual(active(), [item]);
  assert.equal(history().filter((alert) => alert.status === "sent").length, 2);

  const oldEmailCancel = websiteAlertLink(api.sent[1], "cancel");
  assert.equal(oldEmailCancel.token, websiteAlertLink(api.sent[2], "cancel").token);
  assert.equal(api.postJson(oldEmailCancel).ok, true);
  assert.deepEqual(active(), []);
  api.changeStock({ scoops: [] });
  api.poll();
  api.changeStock({ scoops: ["chocolate"] });
  api.poll();
  assert.equal(api.sent.length, 3);
  assert.deepEqual(history().map((alert) => alert.status), ["sent", "sent"]);
});

test("recurring guest alerts wait for a fresh return and retry after failure or quota exhaustion", () => {
  const api = service();
  const item = "gelato/alphonso-mango";
  api.changeStock({ gelato: "*" });
  api.postJson({ action: "signup", item, email, recurring: "1" });
  assert.equal(api.postJson(websiteAlertLink(api.sent[0], "confirm")).ok, true);
  api.poll();
  assert.equal(api.sent.length, 1);
  api.setMailQuota(0);
  api.changeStock({ gelato: [] });
  api.poll();
  api.changeStock({ gelato: ["alphonso-mango"] });
  api.poll();
  assert.equal(api.sent.length, 1);
  api.setMailQuota(100);
  api.failDelivery();
  api.poll();
  assert.equal(api.sent.length, 1);
  assert.equal(Object.keys(api.properties).filter((key) => key.startsWith("sent:")).length, 0);
  api.restoreDelivery();
  api.poll();
  api.poll();
  assert.equal(api.sent.length, 2);
  assert.ok(websiteAlertLink(api.sent[1], "cancel"));
});
