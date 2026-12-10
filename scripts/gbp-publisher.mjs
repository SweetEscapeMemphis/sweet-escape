// Optional owner-operated workflow. Importing this module never contacts Google.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, timingSafeEqual } from "node:crypto";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { canonicalFrom, metaFrom, readArticles, rootDir, schemaFrom } from "./local-seo.mjs";
import { locations, origin } from "./local-seo-config.mjs";

const resourcePattern = /^accounts\/\d+\/locations\/\d+$/;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const minPhotoBytes = 10 * 1024;
const maxPhotoBytes = 5 * 1024 * 1024;
const hash = (value) => createHash("sha256").update(value).digest("hex");
const request = (fetcher, url, options = {}) => fetcher(url, { signal: AbortSignal.timeout(15_000), redirect: "error", ...options });
const checkApproval = (input, expected) => /^[a-f0-9]{64}$/.test(input ?? "") && timingSafeEqual(Buffer.from(input, "hex"), Buffer.from(expected, "hex"));
const siteAsset = (href) => {
  const url = new URL(href);
  if (url.origin !== origin || !/^\/assets\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+\.(?:png|jpe?g|webp)$/i.test(url.pathname) || url.search || url.hash) {
    throw new Error("Use a verified same-site JPG, PNG or WebP featured image.");
  }
  return url;
};

export function photoDimensions(bytes) {
  if (bytes.length < 24) return null;
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && bytes.toString("ascii", 12, 16) === "IHDR") {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), mime: "image/png" };
  }
  if (bytes.readUInt16BE(0) !== 0xffd8) return null;
  for (let i = 2; i + 8 < bytes.length;) {
    if (bytes[i++] !== 0xff) return null;
    while (bytes[i] === 0xff) i++;
    const marker = bytes[i++];
    if (marker === 0xda || marker === 0xd9 || i + 2 > bytes.length) return null;
    const length = bytes.readUInt16BE(i);
    if (length < 2 || i + length > bytes.length) return null;
    if ([0xc0, 0xc1, 0xc2, 0xc3].includes(marker) && length >= 8) {
      return { width: bytes.readUInt16BE(i + 5), height: bytes.readUInt16BE(i + 3), mime: "image/jpeg" };
    }
    i += length;
  }
  return null;
}
const validPhoto = (buf) => {
  const d = photoDimensions(buf);
  return Boolean(d && d.width >= 250 && d.height >= 250 && buf.length >= minPhotoBytes && buf.length <= maxPhotoBytes);
};

export function featuredPhoto(entry, root = rootDir) {
  const source = siteAsset(entry.image);
  const original = path.join(root, source.pathname.slice(1));
  const bytes = fs.readFileSync(original);
  if (/\.(?:png|jpe?g)$/i.test(source.pathname) && validPhoto(bytes)) {
    return { source: source.href, url: source.href, original, file: original, digest: hash(bytes) };
  }
  const pathname = `/assets/gbp/${hash(bytes).slice(0, 24)}.jpg`;
  const file = path.join(root, pathname.slice(1));
  const derivative = fs.existsSync(file) ? fs.readFileSync(file) : null;
  return { source: source.href, url: `${origin}${pathname}`, original, file, digest: derivative && validPhoto(derivative) ? hash(derivative) : null };
}

export function preparePhoto(entry, root = rootDir) {
  const photo = featuredPhoto(entry, root);
  if (photo.digest) return photo.url;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sweet-gbp-image-"));
  const jpeg = path.join(tmp, "featured.jpg");
  try {
    if (process.platform === "darwin") {
      execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "85", "-Z", "1200", photo.original, "--out", jpeg], { stdio: "ignore" });
    } else {
      execFileSync("magick", [photo.original, "-auto-orient", "-strip", "-resize", "1200x1200>", "-quality", "85", jpeg], { stdio: "ignore" });
    }
    if (!validPhoto(fs.readFileSync(jpeg))) throw new Error("Derived photo does not meet the JPG size or dimension rules.");
    fs.mkdirSync(path.dirname(photo.file), { recursive: true });
    fs.copyFileSync(jpeg, photo.file, fs.constants.COPYFILE_EXCL);
    return photo.url;
  } finally {
    fs.rmSync(jpeg, { force: true });
    fs.rmdirSync(tmp);
  }
}

export function composeDraft(entry, location, photo, parent = null) {
  if (!Object.hasOwn(locations, location) || !Object.hasOwn(entry.related.gbp ?? {}, location) || !entry.localIds.includes(location)) throw new Error("Article is not opted in for this business location.");
  if (parent !== null && !resourcePattern.test(parent)) throw new Error("Invalid Google Business Profile account/location resource.");
  const loc = locations[location];
  if (!photo.digest || !loc.placeId || !loc.profileUrl) throw new Error("Featured photo or verified Google location is not ready.");
  const copy = entry.related.gbp[location];
  const url = new URL(entry.canonical);
  url.searchParams.set("utm_source", "google");
  url.searchParams.set("utm_medium", "organic");
  url.searchParams.set("utm_campaign", "gbp_memphis_ice_cream");
  url.searchParams.set("utm_content", location);
  const summary = `${copy.fact.trim()} ${copy.invitation.trim()} From ${loc.label}.`;
  if (summary.length > 1500 || /https?:\/\/|(?:\+1[ -]?)?\(?\d{3}\)?[ -.]+\d{3}[ -.]+\d{4}/i.test(summary)) throw new Error("Keep the draft under 1,500 characters and put the link in the button, not in the copy.");
  const payload = {
    languageCode: "en-US", topicType: "STANDARD", summary,
    callToAction: { actionType: "LEARN_MORE", url: url.href },
    media: [{ sourceUrl: photo.url }],
  };
  const approval = parent ? hash(JSON.stringify([entry.canonical, loc.entityId, loc.placeId, parent, photo.digest, payload])) : null;
  return {
    canonical: entry.canonical, location, business: loc.label, profile: loc.profileUrl, parent,
    date: entry.date, imageAlt: entry.imageAlt, payload, approval,
  };
}

export async function verifyPublications(entry, photo, fetcher = fetch) {
  const [article, index, image] = await Promise.all([
    request(fetcher, entry.canonical), request(fetcher, `${origin}/blog/`), request(fetcher, photo.url),
  ]);
  if ([article, index, image].some((r) => r.status !== 200)) throw new Error("Blog, index, or featured image is not deployed (HTTP 200 required).");
  const [html, indexHtml, bytes] = await Promise.all([article.text(), index.text(), image.arrayBuffer().then((r) => Buffer.from(r))]);
  for (const [doc, response, canonical] of [[html, article, entry.canonical], [indexHtml, index, `${origin}/blog/`]]) {
    const robots = [response.headers.get("x-robots-tag"), metaFrom(doc, "robots", "name"), metaFrom(doc, "googlebot", "name")].join(" ");
    if (canonicalFrom(doc) !== canonical || /\b(?:noindex|nofollow|none)\b/i.test(robots)) throw new Error("Required crawlable self-canonical was not found.");
  }
  const liveArticle = schemaFrom(html).find((node) => [node["@type"]].flat().includes("BlogPosting"));
  if (metaFrom(html, "og:image") !== photo.source || liveArticle?.datePublished?.slice(0, 10) !== entry.date ||
      ![...indexHtml.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)].some((match) => {
        try { return new URL(match[1], `${origin}/blog/`).href === entry.canonical; }
        catch { return false; }
      })) throw new Error("Published article date, image or index link did not match the editorial record.");
  const dimensions = photoDimensions(bytes);
  if (!validPhoto(bytes) || hash(bytes) !== photo.digest || image.headers.get("content-type")?.split(";")[0] !== dimensions.mime) {
    throw new Error("The deployed featured-image copy does not match the reviewed asset.");
  }
}

function publicCanonical(href) {
  try {
    const u = new URL(href);
    const match = [new URL(origin).hostname, new URL(origin).hostname.replace(/^www\./, "")].includes(u.hostname);
    return u.protocol === "https:" && match ? `${origin}${u.pathname}` : null;
  } catch { return null; }
}

function google(fetcher, url, token, options = {}) {
  return request(fetcher, url, { ...options, headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...options.headers } });
}
async function verifyLocation(fetcher, token, draft) {
  const locationResource = draft.parent.split("/").slice(2).join("/");
  const url = new URL(`https://mybusinessbusinessinformation.googleapis.com/v1/${locationResource}`);
  url.searchParams.set("readMask", "title,metadata");
  const response = await google(fetcher, url, token);
  if (!response.ok) throw new Error(`Google location verification failed (HTTP ${response.status}).`);
  const remote = await response.json();
  const mapped = locations[draft.location];
  if (remote.title?.trim() !== mapped.name || remote.metadata?.placeId !== mapped.placeId) throw new Error("Google location does not match the verified name and Place ID.");
}
async function findDuplicate(fetcher, token, endpoint, canonical) {
  let next;
  const seen = new Set();
  for (let i = 0; i < 100; i++) {
    const url = new URL(endpoint);
    url.searchParams.set("pageSize", "100");
    if (next) url.searchParams.set("pageToken", next);
    const response = await google(fetcher, url, token);
    if (!response.ok) throw new Error(`Google duplicate check failed (HTTP ${response.status}).`);
    const payload = await response.json();
    const match = (payload.localPosts ?? []).find((p) => publicCanonical(p.callToAction?.url) === canonical);
    if (match) return match;
    if (!payload.nextPageToken) return null;
    next = payload.nextPageToken;
    if (seen.has(next)) break;
    seen.add(next);
  }
  throw new Error("Could not complete Google duplicate check.");
}

export function privateState(input) {
  if (!path.isAbsolute(input)) throw new Error("The state directory must use an absolute path outside the website and any repository.");
  const target = path.resolve(input);
  // Resolve existing parents before creating anything, including through symlinks.
  let parent = target;
  while (!fs.existsSync(parent)) parent = path.dirname(parent);
  const resolved = path.resolve(fs.realpathSync(parent), path.relative(parent, target));
  for (let dir = resolved; dir !== path.dirname(dir); dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, ".git")) || path.relative(rootDir, dir) === "") throw new Error("Keep GBP state outside any Git checkout.");
  }
  fs.mkdirSync(resolved, { recursive: true, mode: 0o700 });
  const info = fs.statSync(resolved);
  if (!info.isDirectory() || info.mode & 0o077 || (process.getuid && info.uid !== process.getuid())) throw new Error("GBP state must be an owner-only directory (chmod 700).");
  return resolved;
}

export async function publishApproved({ entry, photo, location, parent, approval, directory, enabled, token, fetcher = fetch, reconcile = false }) {
  if (enabled !== true || !token || !resourcePattern.test(parent ?? "")) throw new Error("GBP publishing is disabled or lacks credentials/location mapping.");
  const draft = composeDraft(entry, location, photo, parent);
  if (!reconcile && !checkApproval(approval, draft.approval)) throw new Error("Approval is missing/stale. Review the exact draft and destination again.");
  const state = privateState(directory);
  const key = hash(JSON.stringify([draft.canonical, parent]));
  const receipt = path.join(state, `${key}.json`);
  const lockFile = path.join(state, `${key}.lock`);
  const log = (status, details = {}) => fs.appendFileSync(path.join(state, "publish.jsonl"), `${JSON.stringify({
    at: new Date().toISOString(), key, canonical: draft.canonical, location, status, ...details,
  })}\n`, { mode: 0o600 });
  const mark = (status) => {
    const temp = `${receipt}.${process.pid}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify({ status, at: new Date().toISOString() })}\n`, { mode: 0o600, flag: "wx", flush: true });
    fs.renameSync(temp, receipt);
  };
  const read = () => fs.existsSync(receipt) ? JSON.parse(fs.readFileSync(receipt, "utf8")).status : null;
  let lock;
  try { lock = fs.openSync(lockFile, "wx", 0o600); }
  catch (error) {
    if (error.code === "EEXIST") throw new Error("A publication is in progress or an interrupted lock needs owner review.");
    throw error;
  }
  let phase = "preflight";
  try {
    const status = read();
    if (status === "submitted" || status === "duplicate") return { status: "already-recorded", canonical: draft.canonical };
    if (reconcile && status !== "pending") throw new Error("No uncertain publication needs reconciliation.");
    await verifyLocation(fetcher, token, draft);
    const endpoint = `https://mybusiness.googleapis.com/v4/${draft.parent}/localPosts`;
    const duplicate = await findDuplicate(fetcher, token, endpoint, draft.canonical);
    if (duplicate) {
      mark("duplicate");
      log(reconcile ? "reconciled" : "duplicate");
      return { status: "existing-google-post", googleState: duplicate.state ?? "unknown" };
    }
    if (status === "pending") throw new Error("Outcome is uncertain. No Google post was found yet; no resend attempted. Verify manually.");
    await verifyPublications(entry, photo, fetcher);
    mark("pending");
    phase = "request";
    log("attempted");
    const response = await google(fetcher, endpoint, token, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft.payload),
    });
    if (!response.ok) {
      // Explicit client rejection can be retried after correction and fresh approval.
      if ([400, 401, 403, 404, 422].includes(response.status)) mark("rejected");
      throw new Error(`Google create failed (HTTP ${response.status}); check the log and receipt before retrying.`);
    }
    const post = await response.json();
    if (typeof post.name !== "string" || !post.name.startsWith(`${parent}/localPosts/`)) throw new Error("Google response had no matching post receipt; reconcile before retrying.");
    mark("submitted");
    log("submitted");
    return { status: "submitted", googleState: post.state ?? "unknown", canonical: draft.canonical };
  } catch (error) {
    log("error", { phase, httpStatus: Number(error.message.match(/HTTP (\d{3})/)?.[1]) || undefined });
    throw error;
  } finally {
    fs.closeSync(lock);
    fs.unlinkSync(lockFile);
  }
}

function parseArgs(argv) {
  const [command, ...flags] = argv;
  const valid = {
    discover: ["since", "state"], plan: ["article", "location", "state"], "prepare-image": ["article"],
    publish: ["article", "location", "state", "approve"], reconcile: ["article", "location", "state"],
  };
  if (!Object.hasOwn(valid, command) || flags.length % 2) throw new Error("Use discover, prepare-image, plan, publish or reconcile. See research/local-seo-entity-system.md.");
  const options = Object.create(null);
  for (let i = 0; i < flags.length; i += 2) {
    const key = flags[i].startsWith("--") ? flags[i].slice(2) : "";
    if (!valid[command].includes(key) || Object.hasOwn(options, key) || flags[i + 1].startsWith("--")) throw new Error(`Unexpected argument: ${flags[i]}`);
    options[key] = flags[i + 1];
  }
  return { command, options };
}

async function cli(argv) {
  const { command, options } = parseArgs(argv);
  const articles = readArticles();
  const directory = options.state ?? path.join(os.homedir(), ".sweet-escape-gbp");
  const state = () => privateState(directory);
  const mapping = () => {
    const file = path.join(state(), "locations.json");
    if (!fs.existsSync(file)) return {};
    if (fs.lstatSync(file).isSymbolicLink() || fs.statSync(file).mode & 0o077) throw new Error("locations.json must be owner-only (chmod 600) and not a symlink.");
    return JSON.parse(fs.readFileSync(file, "utf8"));
  };
  if (command === "discover") {
    const since = options.since;
    const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(since ?? "") || !Number.isFinite(Date.parse(since)) || new Date(since).toISOString().slice(0, 10) !== since || since > localDate) throw new Error("Provide a valid --since YYYY-MM-DD in America/Chicago, not in the future.");
    const eligible = [...articles.values()].filter((entry) => entry.date >= since && entry.date <= localDate && Object.keys(entry.related.gbp ?? {}).length).sort((a, b) => b.date.localeCompare(a.date));
    const destinations = mapping();
    const dir = state();
    const candidates = [];
    for (const entry of eligible) {
      const photo = featuredPhoto(entry);
      for (const location of Object.keys(entry.related.gbp ?? {})) {
        const parent = Object.hasOwn(destinations, location) ? destinations[location] : null;
        const receipt = parent && path.join(dir, `${hash(JSON.stringify([entry.canonical, parent]))}.json`);
        if (receipt && fs.existsSync(receipt) && ["pending", "submitted", "duplicate"].includes(JSON.parse(fs.readFileSync(receipt, "utf8")).status)) continue;
        let state = "prepare-image";
        if (photo.digest) {
          try { await verifyPublications(entry, photo); state = "ready-for-review"; }
          catch { state = "deployment-not-verified"; }
        }
        candidates.push({ article: entry.slug, date: entry.date, location, state });
      }
    }
    console.log(JSON.stringify(candidates, null, 2));
    return;
  }
  if (!slugPattern.test(options.article ?? "") || !articles.has(options.article)) throw new Error("Choose a known --article slug.");
  const entry = articles.get(options.article);
  if (command === "prepare-image") {
    if (!Object.keys(entry.related.gbp ?? {}).length) throw new Error("The article is not opted in.");
    console.log(preparePhoto(entry));
    return;
  }
  const location = options.location;
  if (!Object.hasOwn(locations, location)) throw new Error("Choose a known --location id.");
  const destinations = mapping();
  const parent = Object.hasOwn(destinations, location) ? destinations[location] : null;
  const photo = featuredPhoto(entry);
  if (command === "plan") {
    const draft = composeDraft(entry, location, photo, parent);
    await verifyPublications(entry, photo);
    console.log(JSON.stringify(draft, null, 2));
    return;
  }
  const output = await publishApproved({
    entry, photo, location, parent, approval: options.approve, directory,
    enabled: process.env.SWEET_GBP_ENABLE === "1", token: process.env.SWEET_GBP_ACCESS_TOKEN,
    reconcile: command === "reconcile",
  });
  console.log(JSON.stringify(output, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  cli(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
