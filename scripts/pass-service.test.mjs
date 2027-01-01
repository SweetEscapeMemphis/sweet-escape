import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createHmac, randomUUID } from "node:crypto";

const source = readFileSync(new URL("../welcome-pass/Code.gs", import.meta.url), "utf8");
const staff = "sweetescapememphis@gmail.com";
const project = "sweet-escape-accounts";

function service() {
  let held = false, response;
  const entries = new Map();
  const store = {
    getKeys: () => [...entries.keys()],
    getProperty: k => entries.get(k) ?? null,
    setProperty: (k, v) => { assert.equal(held, true); entries.set(k, v); },
  };
  const ctx = {
    PropertiesService: { getScriptProperties: () => store },
    LockService: { getScriptLock: () => ({
      waitLock() { if (held) throw Error("busy"); held = true; },
      releaseLock() { held = false; },
    }) },
    Utilities: {
      getUuid: randomUUID,
      base64DecodeWebSafe: x => Buffer.from(x, "base64url"),
      newBlob: b => ({ getDataAsString: () => b.toString() }),
      computeHmacSha256Signature: (msg, key) => new Int8Array(createHmac("sha256", key).update(msg).digest()),
    },
    ContentService: { MimeType: {}, createTextOutput: text => ({ setMimeType: () => JSON.parse(text) }) },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => response.status, getContentText: () => JSON.stringify({ users: [response.user] }) }) },
  };
  runInNewContext(source, ctx);
  ctx.initializePasses();
  const start = JSON.parse(entries.get("campaign")).start;
  function post(action, opts = {}) {
    const { email = "customer@example.org", identity = "google-test-identity", code } = opts;
    const user = { localId: "website-user", email, emailVerified: true, createdAt: String(start),
      providerUserInfo: [{ providerId: "google.com", rawId: identity, email }], ...opts.user };
    const claims = { sub: user.localId, email, email_verified: true, aud: project,
      iss: "https://securetoken.google.com/" + project, exp: Date.now() / 1000 + 60,
      firebase: { sign_in_provider: "google.com", identities: { "google.com": [identity] } }, ...opts.claims };
    response = { status: opts.status ?? 200, user };
    const idToken = "head." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".signature";
    return ctx.doPost({ parameter: { action, idToken, code, staff: true, createdAt: Date.now() },
      postData: { length: 900 }, queryString: opts.query });
  }
  return { post, ctx, start, entries, busy: () => { held = true; } };
}

test("one stable pass per eligible Google identity, no customer information stored", () => {
  const { post, entries, ctx } = service();
  const first = post("mine");
  assert.match(first.code, /^[A-F0-9]{10}$/);
  ctx.initializePasses();
  assert.deepEqual(first, post("mine", { user: { localId: "recreated" } }));
  assert.notEqual(first.code, post("mine", { identity: "second" }).code);
  assert.equal(entries.size, 3);
  assert.doesNotMatch(JSON.stringify([...entries]), /@|website-user|google-test-identity/);
});

test("the server checks identity, account creation date, permissions and request source", () => {
  const { post, start } = service();
  for (const opts of [{ status: 400 }, { claims: { aud: "elsewhere" } }, { claims: { exp: 1 } },
    { user: { disabled: true } }, { user: { emailVerified: false } }, { claims: { sub: "other" } },
    { claims: { firebase: { sign_in_provider: "phone" } } }, { user: { providerUserInfo: [] } }]) {
    assert.equal(post("mine", opts).state, "signin");
  }
  assert.equal(post("mine", { user: { createdAt: start - 1 } }).state, "ineligible");
  assert.equal(post("mine", { query: "idToken=t" }).state, "unavailable");
  assert.equal(post("mine", { email: staff }).state, "staff");
  const { code } = post("mine");
  for (const action of ["check", "redeem"]) {
    assert.equal(post(action, { code }).state, "forbidden");
    assert.equal(post(action, { code, email: staff, user: { providerUserInfo: [
      { providerId: "google.com", rawId: "google-test-identity", email: "wrong@example.org" },
    ] } }).state, "forbidden");
  }
});

test("two staff checks followed by competing redemptions allow just one discount", () => {
  const { post } = service();
  const input = { code: post("mine").code, email: staff };
  assert.equal(post("check", { ...input, code: "not-a-code" }).state, "invalid");
  assert.equal(post("redeem", { ...input, code: "1234567890" }).state, "invalid");
  assert.equal(post("check", input).state, "ready");
  assert.equal(post("check", input).state, "ready");
  const first = post("redeem", input);
  assert.equal(first.state, "redeemed");
  for (const response of [post("redeem", input), post("check", input), post("mine")]) {
    assert.deepEqual(response, { state: "used", used: first.used });
  }
});

test("a pause preserves outstanding passes, a busy lock never authorizes a discount", () => {
  const { post, entries, busy } = service();
  const { code } = post("mine");
  entries.set("paused", "yes");
  assert.equal(post("mine", { identity: "new" }).state, "paused");
  assert.equal(post("mine").code, code);
  assert.equal(post("check", { code, email: staff }).state, "ready");
  busy();
  assert.equal(post("redeem", { code, email: staff }).state, "unavailable");
});
