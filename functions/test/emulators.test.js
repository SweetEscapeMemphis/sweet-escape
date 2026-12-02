import assert from "node:assert/strict";
import test from "node:test";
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

async function googleLogin() {
  assert.ok(emulatorHost(auth) && project?.startsWith("demo-"));
  const credentials = new URLSearchParams({
    providerId: "google.com",
    id_token: JSON.stringify({ sub: "sweet-escape-rewards-emulator-user", email: "sample@example.invalid", email_verified: true }),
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


const callable = process.env.REWARDS_FUNCTIONS_EMULATOR;
test("the callable rejects unauthorized input and reports unavailable linking to a Google account", { skip: !callable || !auth || !firestore }, async () => {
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
