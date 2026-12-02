import { normalizePhone, RewardsError } from "./rewards-service.js";

export async function verifyFirebasePhone({ apiKey, uid, idToken, sessionInfo, code, emulator, fetcher = fetch }) {
  if (typeof idToken !== "string" || !idToken || !uid) {
    throw new RewardsError("unauthenticated", "google-sign-in");
  }
  const origin = emulator ? `http://${emulator}/identitytoolkit.googleapis.com` : "https://identitytoolkit.googleapis.com";
  const endpoint = new URL(`${origin}/v1/accounts:signInWithPhoneNumber`);
  endpoint.searchParams.set("key", apiKey);
  let response;
  let result;
  try {
    response = await fetcher(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // The Google-session token makes this a link/update on the existing UID.
      body: JSON.stringify({ idToken, sessionInfo, code }),
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    result = await response.json();
  } catch {
    throw new RewardsError("unavailable", "verification-unavailable");
  }
  if (response.ok) {
    if (result?.temporaryProof || result?.localId !== uid || result?.isNewUser || !result?.idToken) {
      throw new RewardsError("failed-precondition", "customer-match-unavailable");
    }
    const phone = normalizePhone(result.phoneNumber);
    if (phone) return phone;
  }
  const failure = String(result?.error?.message || "").split(/[ :]/, 1)[0];
  if (failure === "INVALID_CODE") throw new RewardsError("invalid-argument", "incorrect-code");
  if (["SESSION_EXPIRED", "CODE_EXPIRED", "INVALID_SESSION_INFO"].includes(failure)) {
    throw new RewardsError("failed-precondition", "code-expired");
  }
  if (["CREDENTIAL_TOO_OLD_LOGIN_AGAIN", "TOKEN_EXPIRED", "INVALID_ID_TOKEN"].includes(failure)) {
    throw new RewardsError("failed-precondition", "recent-google-sign-in");
  }
  if (["PHONE_NUMBER_EXISTS", "CREDENTIAL_ALREADY_IN_USE"].includes(failure)) {
    throw new RewardsError("failed-precondition", "customer-match-unavailable");
  }
  if (["TOO_MANY_ATTEMPTS_TRY_LATER", "QUOTA_EXCEEDED"].includes(failure)) {
    throw new RewardsError("resource-exhausted", "try-later");
  }
  throw new RewardsError("unavailable", "verification-unavailable");
}
