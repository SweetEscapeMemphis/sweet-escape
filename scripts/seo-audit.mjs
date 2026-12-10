#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { brand, locations } from "./local-seo-config.mjs";

const sourceRoot = path.resolve(import.meta.dirname, "..");
const root = process.argv[2] ? path.resolve(sourceRoot, process.argv[2]) : sourceRoot;
const origin = "https://www.sweetescapememphis.com";
const sitemapPath = path.join(root, "sitemap.xml");
const feedUrl = `${origin}/blog/feed.xml`;
const feedPath = path.join(root, "blog", "feed.xml");
const indexNowKey = "c471a4f8e22b4dc7981a6f4d7b0e3912";
const errors = [];
const warnings = [];

const decodeEntities = (value = "") => value
  .replace(/&amp;/g, "&")
  .replace(/&apos;|&#39;/g, "'")
  .replace(/&quot;/g, '"')
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">")
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
  .replace(/\s+/g, " ")
  .trim();

const getAttr = (tag, name) => {
  const match = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, "i"));
  return match ? decodeEntities(match[2]) : "";
};

const pageFile = (url) => {
  const pathname = decodeURIComponent(new URL(url, origin).pathname);
  if (pathname === "/") return "index.html";
  if (pathname.endsWith("/")) return `${pathname.slice(1)}index.html`;
  return pathname.slice(1);
};

const pageUrl = (file) => {
  if (file === "index.html") return `${origin}/`;
  if (file.endsWith("/index.html")) return `${origin}/${file.slice(0, -10)}`;
  return `${origin}/${file}`;
};

const sitemap = fs.readFileSync(sitemapPath, "utf8");
const sitemapUrls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1].trim());
const sitemapFiles = sitemapUrls.map(pageFile);
const indexable = new Set(sitemapUrls);
const crawlLinks = new Map();
const aliases = new Map([
  ["scoops/smoreswtoastedcoconut/index.html", "/scoops/s-mores-with-toasted-coconut/"],
]);
const stagedOnly = ["account/index.html", "stock-alert/index.html", "stock-alert-dashboard/index.html", "stock-manager.html",
  "ice-cream-party-calculator/embed.html", "soft-serve.html", "404.html", ...aliases.keys()];

if (root !== sourceRoot) {
  const expected = new Set([...sitemapFiles, ...stagedOnly]);
  const publicPages = fs.readdirSync(root, { recursive: true }).filter((file) => file.endsWith(".html"));
  for (const file of publicPages) {
    if (!expected.has(file)) errors.push(`${file}: staged HTML is missing from sitemap and intentional exclusions`);
  }
  for (const file of ["docs/seo", "functions", "firestore.rules", "firebase.json", ".env"]) {
    if (fs.existsSync(path.join(root, file))) errors.push(`Private source was staged: ${file}`);
  }
}

if (new Set(sitemapUrls).size !== sitemapUrls.length) {
  errors.push("sitemap.xml contains duplicate URLs");
}
for (const url of sitemapUrls) {
  if (pageUrl(pageFile(url)) !== url) errors.push(`Noncanonical sitemap URL: ${url}`);
}
for (const match of sitemap.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)) {
  const url = new URL(decodeEntities(match[1]));
  if (url.origin !== origin || !fs.existsSync(path.join(root, pageFile(url)))) {
    errors.push(`Missing local image declared in sitemap: ${url}`);
  }
}
for (const file of stagedOnly) {
  const filePath = path.join(root, file);
  if (!fs.existsSync(filePath)) {
    errors.push(`${file}: expected a crawlable noindex page`);
    continue;
  }
  const html = fs.readFileSync(filePath, "utf8");
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  const robots = getAttr(tags.find((tag) => getAttr(tag, "name").toLowerCase() === "robots") ?? "", "content");
  if (!robots.toLowerCase().split(/[\s,]+/).includes("noindex") || indexable.has(pageUrl(file))) {
    errors.push(`${file}: expected a crawlable noindex page omitted from the sitemap`);
  }
  if (aliases.has(file)) {
    const target = aliases.get(file);
    const canonical = html.match(/<link\b[^>]*>/gi)?.find((tag) => getAttr(tag, "rel") === "canonical") ?? "";
    const refresh = tags.find((tag) => getAttr(tag, "http-equiv").toLowerCase() === "refresh") ?? "";
    const linksToTarget = html.match(/<a\b[^>]*>/gi)?.some((tag) => getAttr(tag, "href") === target);
    if (!indexable.has(`${origin}${target}`) || getAttr(canonical, "href") !== `${origin}${target}` ||
        getAttr(refresh, "content") !== `0; url=${target}` || !linksToTarget) {
      errors.push(`${file}: expected canonical, refresh and fallback link to ${target}`);
    }
  }
}

function checkEntityIds(node, file) {
  if (!node || typeof node !== "object") return;
  if (node.name === "Sweet Escape") {
    const type = node["@type"];
    const id = { Organization: brand.id, WebSite: `${origin}/#website` }[type];
    if (id && node["@id"] !== id) {
      errors.push(`${file}: Sweet Escape ${type} must reference ${id}`);
    }
  }
  for (const value of Object.values(node)) checkEntityIds(value, file);
}

const titles = new Map();
const descriptions = new Map();
const canonicals = new Map();

for (const [index, file] of sitemapFiles.entries()) {
  const absolute = path.join(root, file);
  if (!fs.existsSync(absolute)) {
    errors.push(`${file}: sitemap target does not exist`);
    continue;
  }

  const html = fs.readFileSync(absolute, "utf8");
  const title = decodeEntities(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]);
  const metas = html.match(/<meta\b[^>]*>/gi) ?? [];
  const description = getAttr(metas.find((tag) => getAttr(tag, "name").toLowerCase() === "description") ?? "", "content");
  const robots = getAttr(metas.find((tag) => getAttr(tag, "name").toLowerCase() === "robots") ?? "", "content").toLowerCase();
  const links = html.match(/<link\b[^>]*>/gi) ?? [];
  const canonical = getAttr(links.find((tag) => getAttr(tag, "rel").toLowerCase() === "canonical") ?? "", "href");
  const rss = getAttr(links.find((tag) => getAttr(tag, "type").toLowerCase() === "application/rss+xml") ?? "", "href");
  const h1Count = (html.match(/<h1\b/gi) ?? []).length;
  const pageLinks = new Set();
  crawlLinks.set(sitemapUrls[index], pageLinks);

  if (/^blog\/.+\.html$/.test(file) && file !== "blog/index.html") {
    const articleMatch = html.match(/<article\b([^>]*)>([\s\S]*?)<\/article>/i);
    const articleAttributes = articleMatch?.[1] ?? "";
    const article = articleMatch?.[2] ?? "";
    const articleText = decodeEntities(article.replace(/<[^>]+>/g, " "));
    const wordCount = articleText ? articleText.split(/\s+/).length : 0;
    const minWords = Number(articleAttributes.match(/data-seo-min-words=["'](\d+)["']/i)?.[1] ?? 500);
    const maxWords = Number(articleAttributes.match(/data-seo-max-words=["'](\d+)["']/i)?.[1] ?? 800);
    if (!wordCount || (/\bdata-seo-(?:min|max)-words=/.test(articleAttributes) && (wordCount < minWords || wordCount > maxWords))) {
      errors.push(`${file}: article length is ${wordCount} words; expected ${minWords}-${maxWords}`);
    }
  }

  if (!title) errors.push(`${file}: missing title`);
  if (!description) errors.push(`${file}: missing meta description`);
  if (!canonical) errors.push(`${file}: missing canonical`);
  if ((html.match(/<title\b/gi) ?? []).length !== 1) errors.push(`${file}: expected one title tag`);
  if (metas.filter((tag) => getAttr(tag, "name").toLowerCase() === "description").length !== 1) errors.push(`${file}: expected one meta description`);
  if (links.filter((tag) => getAttr(tag, "rel").toLowerCase() === "canonical").length !== 1) errors.push(`${file}: expected one canonical`);
  if ((file === "index.html" || file.startsWith("blog/")) && rss !== feedUrl) {
    errors.push(`${file}: missing canonical RSS discovery link`);
  }
  if (canonical && canonical !== sitemapUrls[index]) {
    errors.push(`${file}: canonical ${canonical} does not match sitemap URL ${sitemapUrls[index]}`);
  }
  const robotTokens = robots.split(/[\s,]+/);
  if (!robotTokens.includes("index") || !robotTokens.includes("follow") ||
      robotTokens.some((token) => ["noindex", "nofollow", "none"].includes(token))) {
    errors.push(`${file}: expected index, follow robots directive`);
  }
  if (h1Count !== 1) errors.push(`${file}: expected one H1, found ${h1Count}`);
  if (title.length < 30 || title.length > 65) warnings.push(`${file}: title length is ${title.length}`);
  if (description.length < 70 || description.length > 160) warnings.push(`${file}: description length is ${description.length}`);

  for (const [value, map, label] of [
    [title, titles, "title"],
    [description, descriptions, "description"],
    [canonical, canonicals, "canonical"],
  ]) {
    if (!value) continue;
    if (map.has(value)) errors.push(`${file}: duplicate ${label} also used by ${map.get(value)}`);
    else map.set(value, file);
  }

  for (const [scriptIndex, match] of [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].entries()) {
    const json = match[1].trim();
    try {
      const schema = JSON.parse(json);
      checkEntityIds(schema, file);
      if (schema["@context"] !== "https://schema.org") errors.push(`${file}: expected Schema.org context`);
      for (const node of schema["@graph"] ?? [schema]) {
        if (!node["@type"]) errors.push(`${file}: schema node missing @type`);
        if (Object.values(locations).some((loc) => loc.schemaType === node["@type"])) {
          const loc = Object.values(locations).find((location) => location.entityId === node["@id"]);
          if (!loc || loc.name !== node.name || new URL(loc.page, origin).href !== node.url ||
              node.parentOrganization?.["@id"] !== brand.id || node.aggregateRating || node.review) {
            errors.push(`${file}: inconsistent storefront identity or unsupported self-review markup`);
          }
        }
      }
    } catch (error) {
      errors.push(`${file}: JSON-LD block ${scriptIndex + 1} is invalid (${error.message})`);
    }
    if (/&(?:amp|apos|quot|lt|gt|#\d+|#x[0-9a-f]+);/i.test(json)) {
      errors.push(`${file}: JSON-LD block ${scriptIndex + 1} contains an HTML entity`);
    }
  }

  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    if (!/\balt\s*=/i.test(tag)) errors.push(`${file}: image is missing an alt attribute`);
    if (!/\bwidth\s*=/i.test(tag) || !/\bheight\s*=/i.test(tag)) {
      warnings.push(`${file}: image lacks intrinsic width or height (${getAttr(tag, "src")})`);
    }
  }

  const references = [];
  for (const tag of html.match(/<(?:a|link|script|img|source)\b[^>]*>/gi) ?? []) {
    for (const attribute of ["href", "src"]) {
      const value = getAttr(tag, attribute);
      if (value) references.push(value);
    }
    const srcset = getAttr(tag, "srcset") || getAttr(tag, "imagesrcset");
    if (srcset) references.push(...srcset.split(",").map((item) => item.trim().split(/\s+/)[0]));
  }
  for (const tag of metas) {
    if (getAttr(tag, "property") === "og:image" || getAttr(tag, "name") === "twitter:image") {
      references.push(getAttr(tag, "content"));
    }
  }

  for (const tag of html.match(/<a\b[^>]*>/gi) ?? []) {
    const href = getAttr(tag, "href");
    if (!href) continue;
    try {
      const url = new URL(href, pageUrl(file));
      if (url.origin === origin) pageLinks.add(pageUrl(pageFile(url)));
    } catch {
      // The reference check below reports invalid links with the source file.
    }
  }

  for (const reference of references) {
    if (/^(?:tel:|mailto:|javascript:|data:)/i.test(reference) || reference === "#") continue;
    let resolved;
    try {
      resolved = new URL(reference, pageUrl(file));
    } catch {
      errors.push(`${file}: invalid URL ${reference}`);
      continue;
    }
    if (resolved.origin !== origin) continue;
    const targetFile = pageFile(resolved);
    const targetPath = path.join(root, targetFile);
    if (!fs.existsSync(targetPath)) {
      errors.push(`${file}: broken internal reference ${reference} -> ${targetFile}`);
      continue;
    }
    if (resolved.hash && targetFile.endsWith(".html")) {
      const id = decodeURIComponent(resolved.hash.slice(1));
      const target = fs.readFileSync(targetPath, "utf8");
      const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const hasStaticTarget = new RegExp(`\\bid=["']${escaped}["']`, "i").test(target);
      const hasDataTarget = (target.match(/<script\b[^>]*\bsrc=["'][^"']+["'][^>]*>/gi) ?? [])
        .map((tag) => getAttr(tag, "src"))
        .filter(Boolean)
        .map((source) => new URL(source, pageUrl(targetFile)))
        .filter((source) => source.origin === origin)
        .map((source) => path.join(root, pageFile(source)))
        .filter((source) => fs.existsSync(source))
        .some((source) => new RegExp(`(?:["']?id["']?\\s*:\\s*["']${escaped}["']|\\[\\s*["']${escaped}["']\\s*,)`, "i")
          .test(fs.readFileSync(source, "utf8")));
      if (!hasStaticTarget && !hasDataTarget) {
        errors.push(`${file}: missing fragment target ${reference}`);
      }
    }
  }
}

const reachable = new Set([`${origin}/`]);
const queue = [...reachable];
for (const page of queue) {
  for (const target of crawlLinks.get(page) ?? []) {
    if (!indexable.has(target) || reachable.has(target)) continue;
    reachable.add(target);
    queue.push(target);
  }
}
for (const page of indexable) {
  if (!reachable.has(page)) errors.push(`Sitemap page unreachable from the homepage through HTML links: ${page}`);
}

const robots = fs.readFileSync(path.join(root, "robots.txt"), "utf8");
for (const file of stagedOnly) {
  if (robots.includes(`Disallow: ${new URL(pageUrl(file)).pathname}`)) {
    errors.push(`robots.txt blocks crawling the noindex directive for ${file}`);
  }
}
if (!robots.includes(`Sitemap: ${origin}/sitemap.xml`)) {
  errors.push("robots.txt does not declare the canonical sitemap URL");
}
if (!robots.includes(`Sitemap: ${feedUrl}`)) {
  errors.push("robots.txt does not declare the blog RSS feed");
}
if (!/User-agent:\s*OAI-SearchBot[\s\S]*?Allow:\s*\//i.test(robots)) {
  errors.push("robots.txt does not explicitly allow OAI-SearchBot");
}
if (!/User-agent:\s*Applebot[\s\S]*?Allow:\s*\//i.test(robots)) {
  errors.push("robots.txt does not explicitly allow Applebot");
}

const indexNowKeyPath = path.join(root, `${indexNowKey}.txt`);
if (!fs.existsSync(indexNowKeyPath) || fs.readFileSync(indexNowKeyPath, "utf8").trim() !== indexNowKey) {
  errors.push("IndexNow ownership key file is missing or invalid");
}

if (!fs.existsSync(path.join(root, "llms.txt"))) {
  errors.push("llms.txt does not exist");
}

if (!fs.existsSync(feedPath)) {
  errors.push("blog/feed.xml does not exist");
} else {
  const feed = fs.readFileSync(feedPath, "utf8");
  const feedLinks = [...feed.matchAll(/<item>[\s\S]*?<link>(.*?)<\/link>[\s\S]*?<\/item>/gi)]
    .map((match) => decodeEntities(match[1]));
  if (!feed.includes(`<atom:link href="${feedUrl}" rel="self" type="application/rss+xml"`)) {
    errors.push("blog/feed.xml is missing its canonical self link");
  }
  if (!feedLinks.length) errors.push("blog/feed.xml does not contain any items");
  if (feedLinks.length > 20) errors.push(`blog/feed.xml contains ${feedLinks.length} items; expected at most 20`);
  if (new Set(feedLinks).size !== feedLinks.length) errors.push("blog/feed.xml contains duplicate item links");
  for (const link of feedLinks) {
    if (!sitemapUrls.includes(link)) errors.push(`blog/feed.xml item is missing from sitemap.xml: ${link}`);
  }
}

console.log(`Audited ${sitemapFiles.length} indexable pages and ${stagedOnly.length} intentional noindex pages.`);
console.log(`${reachable.size} sitemap pages reachable from the homepage through HTML links.`);
console.log(`Unique titles: ${titles.size}; descriptions: ${descriptions.size}; canonicals: ${canonicals.size}.`);
if (warnings.length) {
  console.log(`Warnings (${warnings.length}):`);
  for (const warning of warnings) console.log(`- ${warning}`);
}
if (errors.length) {
  console.error(`Errors (${errors.length}):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log("SEO audit passed with no errors.");
}
