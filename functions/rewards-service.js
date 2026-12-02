import { createHmac, randomUUID } from "node:crypto";

const minute = 60_000;

export class RewardsError extends Error {
  constructor(code, reason, details = {}) {
    super(reason);
    this.code = code;
    this.details = { reason, ...details };
  }
}

export function normalizePhone(input) {
  if (typeof input !== "string" || !/^\+?[0-9 .()-]{10,24}$/.test(input.trim())) return null;
  const digits = input.replace(/\D/g, "");
  if (input.trim().startsWith("+") && !/^1\d{10}$/.test(digits)) return null;
  const national = digits.length === 11 && digits[0] === "1" ? digits.slice(1) : digits;
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(national) ? `+1${national}` : null;
}

export function authorizeUser(token, action, now) {
  if (!token?.uid || token.firebase?.sign_in_provider !== "google.com" || token.email_verified !== true) {
    throw new RewardsError("unauthenticated", "google-sign-in");
  }
  const authenticatedAt = Number(token.auth_time) * 1000;
  const maximumAge = (action === "finish" ? 20 : 5) * minute;
  if (action !== "status" && (!Number.isFinite(authenticatedAt) || authenticatedAt > now + minute || now - authenticatedAt > maximumAge)) {
    throw new RewardsError("failed-precondition", "recent-google-sign-in");
  }
  return token.uid;
}

function publicStatus(profile) {
  const link = profile?.rewards;
  return link ? {
    linked: true,
    phoneLast4: link.phoneLast4,
    linkedAt: link.linkedAt,
    balanceAvailable: false,
  } : { linked: false, balanceAvailable: false };
}

function checkRate(bucket, now, max, cooldown = 0) {
  const window = bucket?.endsAt > now ? bucket : { count: 0, endsAt: now + 60 * minute, lastAt: 0 };
  const waitUntil = window.count >= max ? window.endsAt : window.lastAt + cooldown;
  if (waitUntil > now) {
    throw new RewardsError("resource-exhausted", "try-later", { retryAfterSeconds: Math.ceil((waitUntil - now) / 1000) });
  }
  return { ...window, count: window.count + 1, lastAt: now, purgeAt: new Date(window.endsAt) };
}

const noMatch = () => new RewardsError("failed-precondition", "customer-match-unavailable");
const canceled = () => new RewardsError("aborted", "verification-restarted");
const snapshot = async (tx, path) => (await tx.get(path)).data();

export function createRewardsService({ db, verifyPhone, findCustomer, ready, phoneKey, now = Date.now }) {
  const digest = (value) => createHmac("sha256", phoneKey).update(value).digest("hex");
  return async function run(action, token, data, rawToken) {
    const uid = authorizeUser(token, action, now());
    const profile = db.doc(`customerProfiles/${uid}`);
    const challenge = db.doc(`rewardsChallenges/${uid}`);
    const claimFor = (id) => db.doc(`rewardsCustomerClaims/${id}`);
    if (action === "status") return { ...publicStatus((await profile.get()).data()), linkingAvailable: ready };

    if (action === "unlink") {
      return db.runTransaction(async (tx) => {
        const existing = await snapshot(tx, profile);
        const oldId = existing?.rewards?.cloverCustomerId;
        if (oldId) {
          const claim = claimFor(oldId);
          if ((await snapshot(tx, claim))?.uid === uid) tx.delete(claim);
          tx.set(profile, { rewards: null }, { merge: true });
        }
        tx.delete(challenge);
        return publicStatus(null);
      });
    }

    if (!ready) throw new RewardsError("unavailable", "linking-unavailable");

    if (action === "begin") {
      const phone = normalizePhone(data.phone);
      if (!phone) throw new RewardsError("invalid-argument", "invalid-phone");
      const phoneHash = digest(phone);
      const phoneRate = db.doc(`rewardsRateLimits/phone-${phoneHash}`);
      const userRate = db.doc(`rewardsRateLimits/user-${digest(uid)}`);
      const id = randomUUID();
      await db.runTransaction(async (tx) => {
        const time = now();
        const [numberBucket, userBucket, current] = await Promise.all([
          snapshot(tx, phoneRate), snapshot(tx, userRate), snapshot(tx, challenge),
        ]);
        if (current?.busyUntil > time) throw new RewardsError("aborted", "verification-in-progress");
        tx.set(phoneRate, checkRate(numberBucket, time, 4, minute));
        tx.set(userRate, checkRate(userBucket, time, 5, minute));
        const expiresAt = time + 10 * minute;
        tx.set(challenge, { id, phoneHash, expiresAt, purgeAt: new Date(expiresAt), attempts: 0 });
      });
      return { challenge: id, retryAfterSeconds: 60 };
    }

    if (action !== "finish") throw new RewardsError("invalid-argument", "invalid-action");
    if (typeof data.challenge !== "string" || !/^[0-9a-f-]{36}$/.test(data.challenge) ||
        typeof data.sessionInfo !== "string" || !data.sessionInfo || data.sessionInfo.length > 8192 ||
        typeof data.code !== "string" || !/^\d{6}$/.test(data.code)) {
      throw new RewardsError("invalid-argument", "invalid-code");
    }

    const attempt = randomUUID();
    const pending = await db.runTransaction(async (tx) => {
      const current = await snapshot(tx, challenge);
      const time = now();
      if (current?.id !== data.challenge || current.expiresAt <= time || current.attempts >= 5) {
        throw new RewardsError("failed-precondition", "code-expired");
      }
      if (current.busyUntil > time) throw new RewardsError("aborted", "verification-in-progress");
      tx.update(challenge, { attempts: current.attempts + 1, attempt, busyUntil: time + 70_000 });
      return current;
    });

    try {
      const phone = await verifyPhone({ uid, idToken: rawToken, sessionInfo: data.sessionInfo, code: data.code });
      if (!phone || digest(phone) !== pending.phoneHash) throw new RewardsError("failed-precondition", "code-expired");
      const customerId = await findCustomer(phone);
      if (!customerId) throw noMatch();

      return await db.runTransaction(async (tx) => {
        const claim = claimFor(customerId);
        const [storedChallenge, existing, owner] = await Promise.all([
          snapshot(tx, challenge), snapshot(tx, profile), snapshot(tx, claim),
        ]);
        if (storedChallenge?.id !== pending.id || storedChallenge.attempt !== attempt || storedChallenge.expiresAt <= now()) throw canceled();
        if (owner && owner.uid !== uid) throw noMatch();
        const oldId = existing?.rewards?.cloverCustomerId;
        if (oldId && oldId !== customerId) {
          const oldClaim = claimFor(oldId);
          if ((await snapshot(tx, oldClaim))?.uid === uid) tx.delete(oldClaim);
        }
        const linkedAt = oldId === customerId ? existing.rewards.linkedAt : now();
        const rewards = { cloverCustomerId: customerId, phoneLast4: phone.slice(-4), phoneVerifiedAt: now(), linkedAt };
        tx.set(claim, { uid });
        tx.set(profile, { rewards }, { merge: true });
        tx.delete(challenge);
        return publicStatus({ rewards });
      });
    } catch (error) {
      await db.runTransaction(async (tx) => {
        const current = await snapshot(tx, challenge);
        if (current?.id === pending.id && current.attempt === attempt) tx.update(challenge, { busyUntil: 0 });
      });
      throw error;
    }
  };
}
