import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { createCustomerLookup } from "../clover.js";
import { createRewardsService } from "../rewards-service.js";
import { verifyFirebasePhone } from "../firebase-phone.js";

const auth = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestore = process.env.FIRESTORE_EMULATOR_HOST;
const project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;

function emulatorHost(host) {
  return /^(127\.0\.0\.1|localhost):\d+$/.test(host || "");
}

function authEndpoint(action) {
  return `http://${auth}/identitytoolkit.googleapis.com/v1/accounts:${action}?key=emulator-key`;
}

function post(url, data) {
  return fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
}

async function googleLogin(label = "emulator") {
  assert.ok(emulatorHost(auth) && project?.startsWith("demo-"));
  const credentials = new URLSearchParams({
    providerId: "google.com",
    id_token: JSON.stringify({ sub: `sweet-escape-rewards-${label}-user`, email: `${label}@example.invalid`, email_verified: true }),
  });
  const response = await post(authEndpoint("signInWithIdp"), {
    postBody: credentials.toString(), requestUri: "http://localhost", returnSecureToken: true,
  });
  const result = await response.json();
  assert.equal(response.ok, true, JSON.stringify(result.error ?? {}));
  return result;
}

test("Firebase Auth consumes a code and retains the existing Google UID", { skip: !auth }, async () => {
  const google = await googleLogin();
  const number = "+19015550196";
  const sms = await post(authEndpoint("sendVerificationCode"), { phoneNumber: number, recaptchaToken: "emulator" });
  assert.equal(sms.ok, true);
  const { sessionInfo } = await sms.json();
  const pending = await fetch(`http://${auth}/emulator/v1/projects/${project}/verificationCodes`).then((result) => result.json());
  const proof = pending.verificationCodes.find((value) => value.sessionInfo === sessionInfo);
  assert.ok(proof);
  const verified = await verifyFirebasePhone({
    apiKey: "emulator-key", emulator: auth, uid: google.localId, idToken: google.idToken, sessionInfo, code: proof.code,
  });
  assert.equal(verified, number);
  const googleAgain = await googleLogin();
  assert.equal(googleAgain.localId, google.localId);
  const replacement = "+19015550195";
  const newCode = await post(authEndpoint("sendVerificationCode"), { phoneNumber: replacement, recaptchaToken: "emulator" });
  assert.equal(newCode.ok, true);
  const updatedSession = (await newCode.json()).sessionInfo;
  const updates = await fetch(`http://${auth}/emulator/v1/projects/${project}/verificationCodes`).then((result) => result.json());
  const updatedCode = updates.verificationCodes.find((value) => value.sessionInfo === updatedSession).code;
  assert.equal(await verifyFirebasePhone({
    apiKey: "emulator-key", emulator: auth, uid: google.localId, idToken: googleAgain.idToken,
    sessionInfo: updatedSession, code: updatedCode,
  }), replacement);
});

test("Firestore rejects client reads and writes to profiles, claims, rate limits, challenges and secrets", { skip: !auth || !firestore }, async () => {
  const google = await googleLogin();
  assert.ok(emulatorHost(firestore) && project?.startsWith("demo-"));
  const docs = `http://${firestore}/v1/projects/${project}/databases/(default)/documents`;
  const documents = [
    `customerProfiles/${google.localId}`, "rewardsCustomerClaims/test", `rewardsChallenges/${google.localId}`,
    "rewardsRateLimits/test", "rewardsCredentials/test",
  ];
  const record = { fields: { cloverLinked: { booleanValue: true }, points: { integerValue: "10000" } } };
  for (const path of documents) {
    const adminWrite = await fetch(`${docs}/${path}`, {
      method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
      body: JSON.stringify(record),
    });
    assert.equal(adminWrite.ok, true, path);
    for (const headers of [{}, { Authorization: `Bearer ${google.idToken}` }]) {
      const read = await fetch(`${docs}/${path}`, { headers });
      assert.equal(read.status, 403, path);
      const write = await fetch(`${docs}/${path}`, {
        method: "PATCH", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(record),
      });
      assert.equal(write.status, 403, path);
    }
  }
});

test("the phone and Firestore emulators complete linking with a mocked Clover customer", { skip: !auth || !firestore }, async () => {
  assert.ok(emulatorHost(auth) && emulatorHost(firestore) && project?.startsWith("demo-"));
  const app = initializeApp({ projectId: project }, "rewards-emulator-link");
  const google = await googleLogin("emulated-clover");
  const number = "+19015550193";
  const customerId = "CLOVER-TEST-ONLY";
  const db = getFirestore(app);
  const run = createRewardsService({
    db, ready: true, phoneKey: "fixture-phone-key-for-emulator-only",
    verifyPhone: (proof) => verifyFirebasePhone({ ...proof, apiKey: "emulator-key", emulator: auth }),
    findCustomer: createCustomerLookup({
      config: {
        CLOVER_API_BASE_URL: "https://apisandbox.dev.clover.com",
        CLOVER_MERCHANT_ID: "emulated-merchant", CLOVER_API_TOKEN: "mock-read-token",
      },
      accessToken: async () => "mock-read-token",
      fetcher: async (url) => Response.json({ elements: url.searchParams.get("offset") === "0"
        ? [{ id: customerId, phoneNumbers: { elements: [{ phoneNumber: "(901) 555-0193" }] } }]
        : [] }),
    }),
  });
  const token = await getAuth(app).verifyIdToken(google.idToken, true);
  const profile = db.doc(`customerProfiles/${google.localId}`);
  const claim = db.doc(`rewardsCustomerClaims/${customerId}`);
  const call = (action, data = {}) => run(action, token, data, google.idToken);

  try {
    await profile.set({ unrelatedProfileField: "keep" });
    const { challenge } = await call("begin", { phone: number });
    const sms = await post(authEndpoint("sendVerificationCode"), { phoneNumber: number, recaptchaToken: "emulator" });
    assert.equal(sms.ok, true);
    const { sessionInfo } = await sms.json();
    const codes = await fetch(`http://${auth}/emulator/v1/projects/${project}/verificationCodes`).then((response) => response.json());
    const code = codes.verificationCodes.find((entry) => entry.sessionInfo === sessionInfo).code;
    const result = await call("finish", { challenge, sessionInfo, code });
    assert.equal(result.phoneLast4, "0193");
    assert.equal(result.linked, true);
    assert.equal((await claim.get()).data().uid, google.localId);
    assert.equal((await profile.get()).data().rewards.cloverCustomerId, customerId);
    assert.equal((await call("unlink")).linked, false);
    assert.equal((await claim.get()).exists, false);
    assert.deepEqual((await profile.get()).data(), { unrelatedProfileField: "keep", rewards: null });
  } finally {
    await deleteApp(app);
  }
});



const callable = process.env.REWARDS_FUNCTIONS_EMULATOR;
test("the callable rejects unauthorized input and reports unavailable linking to a Google account", { skip: !callable || !auth || !firestore || Boolean(process.env.REWARDS_CLOVER_SANDBOX_TEST) }, async () => {
  assert.ok(emulatorHost(callable) && project?.startsWith("demo-"));
  const google = await googleLogin();
  const endpoint = `http://${callable}/${project}/us-central1/cloverRewardsAccount`;
  const request = (action, idToken, origin = "https://www.sweetescapememphis.com") => fetch(endpoint, {
    method: "POST",
    headers: { ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}), Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ data: { action } }),
  });
  assert.equal((await request("status")).status, 401);
  assert.equal((await request("status", google.idToken, "https://untrusted.example")).status, 403);
  assert.equal((await request("export", google.idToken)).status, 400);
  const status = await request("status", google.idToken);
  const { result, error } = await status.json();
  assert.equal(status.ok, true, JSON.stringify(error ?? {}));
  assert.deepEqual(result, { linked: false, balanceAvailable: false, linkingAvailable: false });
});


test("a fictional Google account links and unlinks a real Clover sandbox customer", { skip: !process.env.REWARDS_CLOVER_SANDBOX_TEST }, async () => {
  assert.ok(emulatorHost(auth) && emulatorHost(firestore) && emulatorHost(callable) && project?.startsWith("demo-"));
  const envFile = await readFile(new URL("../.secret.local", import.meta.url), "utf8");
  const configLine = envFile.split(/\r?\n/).find((line) => line.startsWith("CLOVER_REWARDS_CONFIG="));
  assert.ok(configLine, "Clover sandbox configuration is required");
  // Do not use the secret in assertions, where a failure could print it.
  const config = JSON.parse(configLine.slice("CLOVER_REWARDS_CONFIG=".length));
  assert.ok(config.CLOVER_API_BASE_URL === "https://apisandbox.dev.clover.com" && config.CLOVER_API_TOKEN,
    "This test accepts only a Clover sandbox test token");
  const phone = process.env.REWARDS_CLOVER_SANDBOX_PHONE || "";
  const customerId = process.env.REWARDS_CLOVER_SANDBOX_CUSTOMER_ID;
  assert.match(phone, /^\+1[2-9]\d{2}55501\d{2}$/, "Choose a fictional North American 555-01xx test number");
  assert.ok(customerId, "Expected sandbox customer ID is required");

  const google = await googleLogin("clover-sandbox");
  const service = `http://${callable}/${project}/us-central1/cloverRewardsAccount`;
  const call = async (action, fields = {}) => {
    const response = await fetch(service, {
      method: "POST",
      headers: { Authorization: `Bearer ${google.idToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ data: { action, ...fields } }),
      signal: AbortSignal.timeout(65_000),
    });
    const { result, error } = await response.json();
    assert.equal(response.ok, true, `${action}: ${error?.details?.reason || response.status}`);
    return result;
  };
  const doc = async (path) => {
    const response = await fetch(`http://${firestore}/v1/projects/${project}/databases/(default)/documents/${path}`, {
      headers: { Authorization: "Bearer owner" },
    });
    return { ok: response.ok, status: response.status, data: await response.json() };
  };
  assert.deepEqual(await call("status"), { linked: false, balanceAvailable: false, linkingAvailable: true });
  const { challenge } = await call("begin", { phone });
  const sms = await post(authEndpoint("sendVerificationCode"), { phoneNumber: phone, recaptchaToken: "emulator" });
  assert.equal(sms.ok, true);
  const { sessionInfo } = await sms.json();
  const pending = await fetch(`http://${auth}/emulator/v1/projects/${project}/verificationCodes`).then((result) => result.json());
  const proof = pending.verificationCodes.find((entry) => entry.sessionInfo === sessionInfo);
  assert.ok(proof?.code, "The Auth emulator must issue the fictional code");
  try {
    const linked = await call("finish", { challenge, sessionInfo, code: proof.code });
    assert.equal(linked.linked, true);
    assert.equal(linked.phoneLast4, phone.slice(-4));
    assert.equal(linked.balanceAvailable, false);
    assert.equal((await googleLogin("clover-sandbox")).localId, google.localId);
    const profile = await doc(`customerProfiles/${google.localId}`);
    assert.equal(profile.ok, true);
    assert.equal(profile.data.fields.rewards.mapValue.fields.cloverCustomerId.stringValue, customerId);
    const claim = await doc(`rewardsCustomerClaims/${customerId}`);
    assert.equal(claim.ok, true);
    assert.equal(claim.data.fields.uid.stringValue, google.localId);
  } finally {
    assert.equal((await call("unlink")).linked, false);
  }
  assert.equal((await call("status")).linked, false);
  assert.equal((await doc(`rewardsCustomerClaims/${customerId}`)).status, 404);
});
