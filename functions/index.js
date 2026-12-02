import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { defineJsonSecret } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { cloverConfigured, createCloverTokenProvider, createCustomerLookup } from "./clover.js";
import { verifyFirebasePhone } from "./firebase-phone.js";
import { createRewardsService, RewardsError } from "./rewards-service.js";

initializeApp();
const settings = defineJsonSecret("CLOVER_REWARDS_CONFIG");
const productionOrigins = ["https://www.sweetescapememphis.com", "https://sweetescapememphis.com"];
const origins = process.env.CLOVER_REWARDS_ALLOWED_ORIGINS?.split(",").map((entry) => entry.trim()).filter((entry) => {
  try {
    const url = new URL(entry);
    return url.protocol === "https:" && url.origin === entry;
  } catch {
    return false;
  }
}) ?? productionOrigins;
const local = process.env.FUNCTIONS_EMULATOR === "true";
const options = {
  region: "us-central1",
  cors: local ? [...origins, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/] : origins,
  secrets: [settings],
  timeoutSeconds: 60,
  maxInstances: 5,
};

export const cloverRewardsAccount = onCall(options, async (request) => {
  if (!request.auth?.rawToken) throw new HttpsError("unauthenticated", "Authentication required.", { reason: "google-sign-in" });
  const origin = request.rawRequest.get("Origin");
  if (origin && !origins.includes(origin) && !(local && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) {
    throw new HttpsError("permission-denied", "Origin unavailable.");
  }
  let token;
  try {
    token = await getAuth().verifyIdToken(request.auth.rawToken, true);
  } catch {
    throw new HttpsError("unauthenticated", "Authentication required.", { reason: "google-sign-in" });
  }
  const data = request.data;
  if (!data || !["status", "begin", "finish", "unlink"].includes(data.action)) {
    throw new HttpsError("invalid-argument", "Unknown action.");
  }
  try {
    const config = settings.value() ?? {};
    const db = getFirestore();
    const accessToken = createCloverTokenProvider({ db, config });
    const ready = cloverConfigured(config, { sandboxOnly: local }) && typeof config.REWARDS_PHONE_KEY === "string" &&
      config.REWARDS_PHONE_KEY.length >= 32 && Boolean(process.env.FIREBASE_WEB_API_KEY);
    const service = createRewardsService({
      db, ready, phoneKey: config.REWARDS_PHONE_KEY,
      verifyPhone: (credentials) => verifyFirebasePhone({
        ...credentials, apiKey: process.env.FIREBASE_WEB_API_KEY,
        emulator: local ? process.env.FIREBASE_AUTH_EMULATOR_HOST : undefined,
      }),
      findCustomer: createCustomerLookup({ config, accessToken }),
    });
    return await service(data.action, token, data, request.auth.rawToken);
  } catch (error) {
    if (error instanceof RewardsError) throw new HttpsError(error.code, "Rewards request could not finish.", error.details);
    console.error("Rewards request failed.", { action: data.action });
    throw new HttpsError("unavailable", "Rewards account service unavailable.", { reason: "linking-unavailable" });
  }
});
