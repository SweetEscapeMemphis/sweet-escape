import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { normalizePhone, RewardsError } from "./rewards-service.js";

const sandbox = "https://apisandbox.dev.clover.com";
const production = "https://api.clover.com";
const unavailable = () => new RewardsError("unavailable", "clover-unavailable");
const BASE_URLS = new Set([sandbox, production]);

function directToken(config) {
  if (config.CLOVER_API_BASE_URL === sandbox) return config.CLOVER_API_TOKEN;
  if (config.CLOVER_API_BASE_URL === production) return config.CLOVER_MERCHANT_API_TOKEN;
  return undefined;
}

export function cloverConfigured(config, { sandboxOnly = false } = {}) {
  const { CLOVER_API_BASE_URL: base, CLOVER_MERCHANT_ID: merchant, CLOVER_OAUTH_CLIENT_ID: appId,
    CLOVER_INITIAL_REFRESH_TOKEN: initial, CLOVER_TOKEN_KEY: key } = config;
  if (!BASE_URLS.has(base) || (sandboxOnly && base !== sandbox) ||
      typeof merchant !== "string" || !/^[A-Za-z0-9_-]{3,60}$/.test(merchant)) return false;

  const token = directToken(config);
  if (token !== undefined && token !== "") {
    return typeof token === "string" && /^[A-Za-z0-9._~+/=-]{1,1024}$/.test(token);
  }
  return Boolean(appId && initial && typeof key === "string" && key.length >= 32);
}

async function cloverJson(fetcher, url, options) {
  try {
    const response = await fetcher(url, { ...options, redirect: "error" });
    if (!response.ok) throw unavailable();
    return await response.json();
  } catch {
    throw unavailable();
  }
}

export function createCustomerLookup({ config, accessToken, fetcher = fetch, now = Date.now }) {
  return async function findCustomer(phone) {
    if (!cloverConfigured(config)) throw unavailable();
    const { CLOVER_API_BASE_URL: base, CLOVER_MERCHANT_ID: merchant } = config;
    const token = await accessToken();
    const url = new URL(`/v3/merchants/${merchant}/customers`, base);
    url.searchParams.set("expand", "phoneNumbers");
    const pageSize = 500;
    url.searchParams.set("limit", pageSize);
    let candidate = null;
    const ids = new Set();
    const deadline = now() + 24_000;
    // Normalize every page so the match doesn't depend on Clover's stored display format.
    for (let offset = 0; offset < 50_000 && now() < deadline;) {
      url.searchParams.set("offset", offset);
      const { elements } = await cloverJson(fetcher, url, {
        headers: { Accept: "application/json", Authorization: `Bearer ${token}`, "User-Agent": "SweetEscapeRewards/1.0" },
        signal: AbortSignal.timeout(Math.max(1, Math.min(6000, deadline - now()))),
      });
      if (!Array.isArray(elements) || elements.length > pageSize) throw unavailable();
      for (const customer of elements) {
        const id = customer?.id;
        if (typeof id !== "string" || !/^[A-Za-z0-9_-]{3,80}$/.test(id) || ids.has(id)) throw unavailable();
        ids.add(id);
        if (customer.deletedTime) continue;
        const numbers = customer.phoneNumbers?.elements;
        if (customer.phoneNumbers && (!Array.isArray(numbers) || numbers.length >= 100)) throw unavailable();
        if ([customer.phoneNumber, ...(numbers ?? []).map((entry) => entry?.phoneNumber)].some((entry) => normalizePhone(entry) === phone)) {
          if (candidate) return null;
          candidate = id;
        }
      }
      if (elements.length === 0) return candidate;
      offset += elements.length;
    }
    // Never commit a possible match after an incomplete scan.
    throw unavailable();
  };
}

function tokenEncryption(value, context) {
  const key = createHash("sha256").update(value).digest();
  return {
    seal(tokens) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      cipher.setAAD(Buffer.from(context));
      const ciphertext = Buffer.concat([cipher.update(JSON.stringify(tokens)), cipher.final()]);
      return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString("base64");
    },
    open(sealed) {
      const bytes = Buffer.from(sealed, "base64");
      const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
      decipher.setAAD(Buffer.from(context));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString());
    },
  };
}

export function createCloverTokenProvider({ db, config, fetcher = fetch, now = Date.now }) {
  const { CLOVER_API_BASE_URL: base, CLOVER_MERCHANT_ID: merchant, CLOVER_OAUTH_CLIENT_ID: appId,
    CLOVER_INITIAL_REFRESH_TOKEN: initial, CLOVER_TOKEN_KEY: key } = config;
  return async function accessToken() {
    if (!cloverConfigured(config)) throw unavailable();
    const token = directToken(config);
    if (token) return token;
    const context = `${base}/${merchant}/${appId}`;
    const encryption = tokenEncryption(key, context);
    const state = db.doc(`rewardsCredentials/${createHash("sha256").update(context).digest("hex")}`);
    const lease = randomUUID();
    try {
      const saved = await db.runTransaction(async (tx) => {
        const data = (await tx.get(state)).data();
        const tokens = data?.sealed ? encryption.open(data.sealed) : null;
        if (tokens?.accessExpires > now() + 60_000) return { access: tokens.access };
        if (data?.leaseUntil > now()) throw unavailable();
        if (tokens?.refreshExpires && tokens.refreshExpires <= now()) throw unavailable();
        tx.set(state, { lease, leaseUntil: now() + 20_000 }, { merge: true });
        return { refresh: tokens?.refresh ?? initial };
      });
      if (saved.access) return saved.access;
      try {
        const result = await cloverJson(fetcher, new URL("/oauth/v2/refresh", base), {
          method: "POST",
          headers: { "Content-Type": "application/json", "User-Agent": "SweetEscapeRewards/1.0" },
          body: JSON.stringify({ client_id: appId, refresh_token: saved.refresh }),
          signal: AbortSignal.timeout(8000),
        });
        const { access_token: access, refresh_token: refresh,
          access_token_expiration: accessExpiry, refresh_token_expiration: refreshExpiry } = result;
        const accessExpires = Number(accessExpiry) * 1000;
        const refreshExpires = Number(refreshExpiry) * 1000;
        if (typeof access !== "string" || !access || typeof refresh !== "string" || !refresh ||
            !(accessExpires > now()) || !(refreshExpires > now())) throw unavailable();
        await db.runTransaction(async (tx) => {
          if ((await tx.get(state)).data()?.lease !== lease) throw unavailable();
          tx.set(state, { sealed: encryption.seal({ access, refresh, accessExpires, refreshExpires }) });
        });
        return access;
      } catch {
        await db.runTransaction(async (tx) => {
          if ((await tx.get(state)).data()?.lease === lease) tx.set(state, { leaseUntil: 0 }, { merge: true });
        });
        throw unavailable();
      }
    } catch {
      throw unavailable();
    }
  };
}
