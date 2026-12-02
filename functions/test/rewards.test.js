import assert from "node:assert/strict";
import test from "node:test";
import { authorizeUser, createRewardsService, normalizePhone, RewardsError } from "../rewards-service.js";
import { verifyFirebasePhone } from "../firebase-phone.js";
import { cloverConfigured, createCloverTokenProvider, createCustomerLookup } from "../clover.js";
import { testDb } from "./test-db.js";

const time = 1787770000000;
const first = "+19015550114";
const second = "+19015550135";
const google = (uid, now = time) => ({ uid, firebase: { sign_in_provider: "google.com" }, email_verified: true, auth_time: Math.floor(now / 1000) });
const reason = (str) => (error) => error instanceof RewardsError && error.details.reason === str;
const response = (value, status = 200) => Response.json(value, { status });
const sandbox = {
  CLOVER_API_BASE_URL: "https://apisandbox.dev.clover.com",
  CLOVER_API_TOKEN: "test-token",
  CLOVER_MERCHANT_ID: "SHOP_SANDBOX",
};

function setup(overrides = {}) {
  const db = testDb();
  let now = time;
  const run = createRewardsService({
    db, ready: true, phoneKey: "a separate private key for tests only",
    now: () => now,
    verifyPhone: async ({ sessionInfo, code }) => {
      if (code === "000000") throw new RewardsError("invalid-argument", "incorrect-code");
      return sessionInfo;
    },
    findCustomer: async (number) => number === first ? "CUST1" : "CUST2",
    ...overrides,
  });
  return {
    db, advance: (ms) => { now += ms; },
    call: (action, user = "one", data = {}) => run(action, google(user, now), data, "google-id-token"),
    begin: async (phone = first, user = "one") => (await run("begin", google(user, now), { phone })).challenge,
    finish: (challenge, phone = first, user = "one", code = "123456") => run("finish", google(user, now), { challenge, sessionInfo: phone, code }),
  };
}

test("normalizes US formats and rejects unsupported numbers", () => {
  for (const value of ["901.555.0114", "(901) 555-0114", "1 901 555 0114", first]) {
    assert.equal(normalizePhone(value), first);
  }
  for (const value of ["+44 20 7946 0000", "901 555 0114 x9", "555 0114", "+9015550114", "0019015550114"]) {
    assert.equal(normalizePhone(value), null);
  }
});

test("only a verified Google session may access rewards and protected actions require recent sign-in", () => {
  const stale = google("one", time - 360_000);
  assert.equal(authorizeUser(stale, "status", time), "one");
  assert.throws(() => authorizeUser(stale, "unlink", time), reason("recent-google-sign-in"));
  assert.throws(() => authorizeUser(null, "status", time), reason("google-sign-in"));
  assert.throws(() => authorizeUser({ ...google("one"), firebase: { sign_in_provider: "phone" } }, "status", time), reason("google-sign-in"));
  assert.throws(() => authorizeUser({ ...google("one"), email_verified: false }, "begin", time), reason("google-sign-in"));
});

test("fresh code links the existing UID, changing the number replaces the claim, and unlink preserves unrelated profile data", async () => {
  const api = setup();
  api.db.documents.set("customerProfiles/one", { nickname: "existing", legacy: { retained: true } });
  assert.equal((await api.call("status")).linked, false);
  assert.deepEqual(await api.finish(await api.begin()), {
    linked: true, phoneLast4: "0114", linkedAt: time, balanceAvailable: false,
  });
  assert.notEqual(api.db.documents.get("customerProfiles/one").rewards.cloverCustomerId, undefined);
  assert.equal(JSON.stringify([...api.db.documents.values()]).includes(first), false);
  api.advance(61_000);
  assert.equal((await api.finish(await api.begin(second), second)).phoneLast4, "0135");
  assert.equal(api.db.documents.has("rewardsCustomerClaims/CUST1"), false);
  assert.equal(api.db.documents.get("rewardsCustomerClaims/CUST2").uid, "one");
  await api.call("unlink");
  assert.equal(api.db.documents.has("rewardsCustomerClaims/CUST2"), false);
  assert.deepEqual(api.db.documents.get("customerProfiles/one"), { nickname: "existing", legacy: { retained: true }, rewards: null });
  assert.equal((await api.call("status")).linked, false);
});

test("wrong or expired codes, second accounts, replay and resend cooldown never create a claim", async () => {
  const api = setup();
  const id = await api.begin();
  await assert.rejects(api.begin(), reason("try-later"));
  await assert.rejects(api.finish(id, first, "one", "000000"), reason("incorrect-code"));
  await assert.rejects(api.finish(id, first, "two"), reason("code-expired"));
  await assert.rejects(api.finish(id, second), reason("code-expired"));
  assert.equal(api.db.documents.has("rewardsCustomerClaims/CUST1"), false);
  api.advance(61_000);
  const resent = await api.begin();
  await assert.rejects(api.finish(id), reason("code-expired"));
  api.advance(600_001);
  await assert.rejects(api.finish(resent), reason("code-expired"));
});

test("a customer claim is exclusive even with two phones or two overlapping callers", async () => {
  const api = setup({ findCustomer: async () => "SAME_CLOVER_ID" });
  const [idOne, idTwo] = await Promise.all([api.begin(first), api.begin(second, "two")]);
  const results = await Promise.allSettled([api.finish(idOne), api.finish(idTwo, second, "two")]);
  assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
  assert.ok(reason("customer-match-unavailable")(results.find(({ status }) => status === "rejected").reason));
  const owner = api.db.documents.get("rewardsCustomerClaims/SAME_CLOVER_ID").uid;
  assert.equal((await api.call("status", owner)).linked, true);
  assert.equal((await api.call("status", owner === "one" ? "two" : "one")).linked, false);
});

test("unlink invalidates verification in flight and Clover failures keep a prior link", async () => {
  let proceed;
  let notifyStart;
  let block = false;
  const started = new Promise((resolve) => { notifyStart = resolve; });
  const api = setup({ findCustomer: async () => {
    if (!block) return "CUST1";
    notifyStart();
    return new Promise((resolve) => { proceed = resolve; });
  } });
  await api.finish(await api.begin());
  api.advance(61_000);
  block = true;
  const id = await api.begin(second);
  const ongoing = api.finish(id, second);
  await started;
  await api.call("unlink");
  proceed("CUST2");
  await assert.rejects(ongoing, reason("verification-restarted"));
  assert.equal((await api.call("status")).linked, false);

  const unavailable = setup({ findCustomer: async (phone) => {
    if (phone === first) return "CUST1";
    throw new RewardsError("unavailable", "clover-unavailable");
  } });
  await unavailable.finish(await unavailable.begin());
  unavailable.advance(61_000);
  await assert.rejects(unavailable.finish(await unavailable.begin(second), second), reason("clover-unavailable"));
  assert.equal((await unavailable.call("status")).phoneLast4, "0114");
});

test("a missing service configuration returns an honest status and rejects linking", async () => {
  const api = setup({ ready: false });
  assert.deepEqual(await api.call("status"), { linked: false, balanceAvailable: false, linkingAvailable: false });
  await assert.rejects(api.begin(), reason("linking-unavailable"));
});

test("Firebase REST proof uses the existing token, rejects account conflicts, and maps incorrect and expired codes", async () => {
  const args = { apiKey: "firebase-test-key", uid: "uid-1", idToken: "google-token", sessionInfo: "session", code: "012345" };
  const verified = await verifyFirebasePhone({ ...args, fetcher: async (url, { body }) => {
    assert.equal(url.origin, "https://identitytoolkit.googleapis.com");
    assert.deepEqual(JSON.parse(body), { idToken: "google-token", sessionInfo: "session", code: "012345" });
    return response({ localId: "uid-1", phoneNumber: first, idToken: "verified-token" });
  } });
  assert.equal(verified, first);
  for (const invalid of [{ localId: "another", idToken: "different" }, { temporaryProof: "exists" }, { localId: "uid-1", idToken: "new", isNewUser: true }]) {
    await assert.rejects(verifyFirebasePhone({ ...args, fetcher: async () => response(invalid) }), reason("customer-match-unavailable"));
  }
  for (const [code, expected] of [["INVALID_CODE", "incorrect-code"], ["SESSION_EXPIRED", "code-expired"]]) {
    await assert.rejects(verifyFirebasePhone({ ...args, fetcher: async () => response({ error: { message: code } }, 400) }), reason(expected));
  }
});

test("Clover matching handles expanded phone records and detects ambiguous matches across pages", async () => {
  const samples = Array.from({ length: 500 }, (_, index) => ({ id: `fake-${index}`, phoneNumbers: { elements: [] } }));
  samples[12].phoneNumbers.elements.push({ phoneNumber: "901.555.0114" });
  let last = [{ id: "OTHER", phoneNumbers: { elements: [{ phoneNumber: second }] } }];
  const finder = createCustomerLookup({ config: sandbox, accessToken: async () => "scope-token", fetcher: async (url, options) => {
    assert.equal(url.origin, "https://apisandbox.dev.clover.com");
    assert.equal(url.pathname, "/v3/merchants/SHOP_SANDBOX/customers");
    assert.equal(url.searchParams.get("expand"), "phoneNumbers");
    assert.equal(options.headers.Authorization, "Bearer scope-token");
    const offset = Number(url.searchParams.get("offset"));
    return response({ elements: offset === 0 ? samples : offset === 500 ? last : [] });
  } });
  assert.equal(await finder(first), "fake-12");
  assert.equal(await finder("+19015550199"), null);
  last.push({ id: "DUPLICATE", phoneNumbers: { elements: [{ phoneNumber: "+1 (901) 555-0114" }] } });
  assert.equal(await finder(first), null);
  last = samples;
  await assert.rejects(finder(first), reason("clover-unavailable"));
  assert.equal(cloverConfigured({ ...sandbox, CLOVER_API_BASE_URL: "https://third-party.example" }), false);
});

test("OAuth v2 production configuration encrypts credentials while rotating refresh tokens", async () => {
  const config = { ...sandbox, CLOVER_API_BASE_URL: "https://api.clover.com" };
  assert.equal(cloverConfigured(config), false);
  Object.assign(config, {
    CLOVER_OAUTH_CLIENT_ID: "APP", CLOVER_INITIAL_REFRESH_TOKEN: "initial-test-refresh",
    CLOVER_TOKEN_KEY: "unique-encryption-secret-with-enough-bytes",
  });
  const db = testDb();
  let now = time;
  const seen = [];
  const access = createCloverTokenProvider({
    db, config, now: () => now, fetcher: async (url, options) => {
      assert.equal(url.href, "https://api.clover.com/oauth/v2/refresh");
      seen.push(JSON.parse(options.body).refresh_token);
      return response({
        access_token: `access-${seen.length}`,
        access_token_expiration: Math.floor(now / 1000) + 120,
        refresh_token: `refresh-${seen.length}`,
        refresh_token_expiration: Math.floor(now / 1000) + 12_000,
      });
    },
  });
  assert.equal(await access(), "access-1");
  assert.equal(await access(), "access-1");
  now += 70_000;
  assert.equal(await access(), "access-2");
  assert.deepEqual(seen, ["initial-test-refresh", "refresh-1"]);
  assert.doesNotMatch(JSON.stringify([...db.documents.values()]), /access-2|refresh-2/);
});


test("a production merchant token authorizes only the server-side customer lookup", async () => {
  const productionOrigin = "https://api.clover.com";
  const config = {
    CLOVER_API_BASE_URL: productionOrigin,
    CLOVER_MERCHANT_ID: "SHOP_PRODUCTION",
    CLOVER_MERCHANT_API_TOKEN: "mock-merchant-read-only-token",
  };
  assert.equal(cloverConfigured(config), true);
  assert.equal(cloverConfigured(config, { sandboxOnly: true }), false);
  assert.equal(cloverConfigured(sandbox, { sandboxOnly: true }), true);
  assert.equal(cloverConfigured({ ...config, CLOVER_API_BASE_URL: sandbox.CLOVER_API_BASE_URL }), false);
  assert.equal(cloverConfigured({ ...config, CLOVER_MERCHANT_API_TOKEN: "invalid\nheader" }), false);
  const wrongProperty = { ...config, CLOVER_MERCHANT_API_TOKEN: "", CLOVER_API_TOKEN: sandbox.CLOVER_API_TOKEN };
  assert.equal(cloverConfigured(wrongProperty), false);

  const fetcher = async (url, options) => {
    assert.equal(url.origin, productionOrigin);
    assert.equal(url.pathname, "/v3/merchants/SHOP_PRODUCTION/customers");
    assert.equal(options.method ?? "GET", "GET");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer mock-merchant-read-only-token");
    return response({
      elements: url.searchParams.get("offset") === "0" ? [{
        id: "MOCK_CLOVER_CUSTOMER", phoneNumbers: { elements: [{ phoneNumber: first }] },
      }] : [],
    });
  };
  // Direct-token mode needs neither Firestore token storage nor an OAuth refresh.
  const accessToken = createCloverTokenProvider({ config, fetcher });
  const findCustomer = createCustomerLookup({ config, accessToken, fetcher });
  assert.equal(await findCustomer(first), "MOCK_CLOVER_CUSTOMER");
  const rejected = createCustomerLookup({ config, accessToken, fetcher: async () => response({}, 401) });
  await assert.rejects(rejected(first), reason("clover-unavailable"));
});
