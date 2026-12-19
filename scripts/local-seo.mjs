import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { articleRelations, brand, locations, origin, places, primaryLocation, services } from "./local-seo-config.mjs";

export const rootDir = fileURLToPath(new URL("../", import.meta.url));
const scriptPattern = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
const siteId = `${origin}/#website`;
const blogId = `${origin}/blog/#blog`;
const context = "https://schema.org";
const hrefPart = /\bhref\s*=\s*["']([^"']+)["']/gi;
const cleanPath = /^\/(?:[a-z0-9-]+\/)*(?:[a-z0-9-]+\.html)?$/;
export const ref = (id) => ({ "@id": id });
export const absolute = (route) => new URL(route, origin).href;
const pageId = (route) => `${absolute(route)}#page`;
const articleId = (route) => `${absolute(route)}#article`;
const serviceId = (service) => `${absolute(service.page)}#service`;
const crumbId = (route) => `${absolute(route)}#breadcrumb`;
const own = (record, key) => Object.hasOwn(record, key);
const is = (node, type) => [].concat(node["@type"] ?? []).includes(type);
const publicFile = (root, route) => path.join(root, route === "/" ? "index.html" : route.endsWith("/") ? `${route.slice(1)}index.html` : route.slice(1));
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const replacement = (s, key, build) => {
  const clean = s.replace(new RegExp(`[ \\t]*<!-- local-seo:${key}:start -->[\\s\\S]*?<!-- local-seo:${key}:end -->\\r?\\n?`, "g"), "");
  if (!build) return clean;
  const { content, before } = build;
  if (!before.test(clean)) throw new Error(`No insertion point for ${key}`);
  // A line-based insertion leaves the pre-existing closing tag and indentation intact.
  return clean.replace(before, (tag) => `    <!-- local-seo:${key}:start -->\n${content}\n    <!-- local-seo:${key}:end -->\n${tag}`);
};
const managedScript = (nodes) => `    <script type="application/ld+json">${json({ "@context": context, "@graph": nodes })}</script>`;
const json = (data) => JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

export function decodeHtml(value = "") {
  const named = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—" };
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (original, key) => {
    if (key.startsWith("#")) {
      const code = parseInt(key.startsWith("#x") ? key.slice(2) : key.slice(1), key.startsWith("#x") ? 16 : 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : original;
    }
    return own(named, key) ? named[key] : original;
  });
}

const strip = (t) => decodeHtml(t.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
function attr(tag, key) {
  return decodeHtml(tag.match(new RegExp(`(?:^|\\s)${key}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, "i"))?.[2] ?? "");
}
export function canonicalFrom(html) {
  const canon = (html.match(/<link\b[^>]+>/gi) ?? []).filter((tag) => attr(tag, "rel").toLowerCase() === "canonical");
  return canon.length === 1 ? attr(canon[0], "href") : "";
}
export function metaFrom(html, key, field = "property") {
  return attr((html.match(/<meta\b[^>]+>/gi) ?? []).find((tag) => attr(tag, field).toLowerCase() === key) ?? "", "content");
}
const h1 = (html) => strip(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "");
const htmlArticle = (html) => html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ?? "";
const nodesIn = (payload) => payload["@graph"] ?? [payload];
export function schemaFrom(html) {
  return [...html.matchAll(scriptPattern)].flatMap((m) => nodesIn(JSON.parse(m[1])));
}
function updateSchemas(html, edit) {
  return html.replace(scriptPattern, (full, body) => {
    const payload = JSON.parse(body);
    const nodes = nodesIn(payload);
    const changed = nodes.map(edit).filter(Boolean);
    if (changed.length === nodes.length && changed.every((node, i) => node === nodes[i])) return full;
    if (changed.length === 0) return "";
    const result = payload["@graph"] ? { ...payload, "@graph": changed } : changed[0];
    return `<script type="application/ld+json">${json(result)}</script>`;
  });
}
const separate = (html, key, content, before) => replacement(html, key, content ? { content, before } : null);

function assertRoute(root, route) {
  if (typeof route !== "string" || !cleanPath.test(route) || !fs.existsSync(publicFile(root, route))) {
    throw new Error(`Invalid or missing public page: ${route}`);
  }
  const html = fs.readFileSync(publicFile(root, route), "utf8");
  if (canonicalFrom(html) !== absolute(route)) throw new Error(`Expected a clean self-canonical for ${route}`);
  if (/\b(?:noindex|nofollow)\b/i.test(metaFrom(html, "robots", "name"))) throw new Error(`Expected an indexable page for ${route}`);
  return html;
}
function verifyConfig(root) {
  const ids = new Set([brand.id, siteId]);
  const routes = new Set();
  for (const [key, loc] of Object.entries(locations)) {
    if (ids.has(loc.entityId) || new URL(loc.entityId).origin !== origin || !new URL(loc.entityId).hash ||
        routes.has(loc.page) || !loc.label || !loc.name || !/^\+\d{8,15}$/.test(loc.phone) || !loc.phoneLabel ||
        (loc.address && !loc.address.display) || (loc.localPlace && !own(places, loc.localPlace))) {
      throw new Error(`Invalid or duplicate location: ${key}`);
    }
    for (const url of [loc.profileUrl, loc.mapUrl, loc.directionsUrl].filter(Boolean)) {
      const u = new URL(url);
      if (!["www.google.com", "maps.google.com", "maps.app.goo.gl", "share.google", "g.page"].includes(u.hostname) || u.protocol !== "https:" || u.username || u.password) throw new Error(`Unexpected Google URL for ${key}`);
    }
    if (!loc.address && (loc.geo || loc.directionsUrl || loc.mapUrl)) throw new Error(`Private address must not have public coordinates or route links: ${key}`);
    if (!(loc.serviceArea ?? []).every((area) => own(places, area))) throw new Error(`Unknown service area: ${key}`);
    assertRoute(root, loc.page);
    if (loc.menu) assertRoute(root, loc.menu);
    ids.add(loc.entityId);
    routes.add(loc.page);
  }
  if (!own(locations, primaryLocation)) throw new Error("No primary storefront");
  for (const [key, service] of Object.entries(services)) {
    if (routes.has(service.page) || !service.label || !service.type || !service.locations?.length ||
        !service.locations.every((id) => own(locations, id))) throw new Error(`Invalid or duplicate service: ${key}`);
    assertRoute(root, service.page);
    routes.add(service.page);
  }
}

function authoredPaths(html) {
  return new Set([...htmlArticle(html).matchAll(hrefPart)].map((match) => {
    try {
      const url = new URL(decodeHtml(match[1]), `${origin}/blog/`);
      return url.origin === origin ? url.pathname : "";
    } catch { return ""; }
  }).filter(Boolean));
}
function inferredService(articlePaths) {
  const scored = Object.entries(services).map(([id, service]) => ({
    id, score: [...articlePaths].filter((p) => service.articlePrefixes?.some((prefix) => p.startsWith(prefix) && p !== prefix)).length,
  })).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored[0]?.score > (scored[1]?.score ?? 0) ? scored[0].id : undefined;
}

export function readArticles(root = rootDir) {
  const result = new Map();
  const files = fs.readdirSync(path.join(root, "blog")).filter((name) => name !== "index.html" && /^[a-z0-9-]+\.html$/.test(name)).sort();
  for (const name of files) {
    const slug = name.slice(0, -5);
    const route = `/blog/${name}`;
    const html = assertRoute(root, route);
    const schema = schemaFrom(html);
    const postings = schema.filter((node) => is(node, "BlogPosting"));
    if (postings.length !== 1 || !h1(html) || !htmlArticle(html)) throw new Error(`Expected one authored article in ${route}`);
    const posting = postings[0];
    const related = own(articleRelations, slug) ? articleRelations[slug] : {};
    const localIds = related.locations ?? [];
    const authored = authoredPaths(html);
    const primaryService = related.primaryService ?? inferredService(authored);
    if (localIds.length > 2 || new Set(localIds).size !== localIds.length || !localIds.every((id) => own(locations, id)) ||
        (primaryService && !own(services, primaryService)) || (related.place && !own(places, related.place)) ||
        (localIds.length && (!primaryService || !localIds.every((id) => services[primaryService].locations.includes(id)))) ||
        (related.about ?? []).some((v) => v !== "location" && v !== "service" || v === "location" && !localIds.length || v === "service" && !primaryService) ||
        Object.entries(related.gbp ?? {}).some(([id, draft]) => !localIds.includes(id) || !related.place ||
          typeof draft?.fact !== "string" || draft.fact.trim().length < 35 || draft.fact.length > 1000 ||
          typeof draft?.invitation !== "string" || draft.invitation.trim().length < 15 || draft.invitation.length > 300) ||
        new Set(Object.values(related.gbp ?? {}).map((draft) => draft.fact)).size !== Object.keys(related.gbp ?? {}).length) {
      throw new Error(`Invalid or misleading editorial relation for ${route}`);
    }
    result.set(slug, {
      slug, route, html, authored, posting, related, localIds, primaryService, headline: h1(html),
      canonical: absolute(route), date: (posting.datePublished ?? "").slice(0, 10), image: metaFrom(html, "og:image"),
      imageAlt: metaFrom(html, "og:image:alt"),
    });
  }
  for (const slug of Object.keys(articleRelations)) if (!result.has(slug)) throw new Error(`Unknown editorial article: ${slug}`);
  return result;
}

function locationNode(loc) {
  // Omit private or unverifiable fields rather than creating placeholder public entities.
  const { display, ...address } = loc.address ?? {};
  const sameAs = [...new Set([loc.profileUrl, ...(loc.sameAs ?? [])].filter(Boolean))];
  return {
    "@id": loc.entityId, "@type": loc.schemaType, name: loc.name, url: absolute(loc.page),
    mainEntityOfPage: ref(pageId(loc.page)), parentOrganization: ref(brand.id), telephone: loc.phone,
    ...(display && { address: { "@type": "PostalAddress", ...address } }),
    ...(loc.geo && { geo: { "@type": "GeoCoordinates", ...loc.geo } }),
    ...(loc.mapUrl && { hasMap: loc.mapUrl }),
    ...(sameAs.length && { sameAs }),
    ...(loc.images?.length && { image: loc.images.map(absolute) }),
    ...(loc.cuisine && { servesCuisine: loc.cuisine }),
    ...(loc.hours && { openingHoursSpecification: [{ "@type": "OpeningHoursSpecification", dayOfWeek: loc.hours.days, opens: loc.hours.opens, closes: loc.hours.closes }] }),
    ...(loc.menu && { hasMenu: ref(`${absolute(loc.menu)}#menu`) }),
    ...(loc.serviceArea?.length && { areaServed: loc.serviceArea.map((key) => places[key]) }),
  };
}

function webPage(route, name, additional = {}, type = "WebPage") {
  return { "@type": type, "@id": pageId(route), url: absolute(route), name, isPartOf: ref(siteId), ...additional };
}
function breadcrumb(node, route) {
  return node["@id"] === crumbId(route) ? node : { ...node, "@id": crumbId(route) };
}
const head = /(^[ \t]*<\/head>|<\/head>)/im;
const mainEnd = /(^[ \t]*<\/main>|<\/main>)/im;
const articlePanel = /(^[ \t]*<aside\b[^>]*class="preferred-source preferred-source--article"|^[ \t]*<\/main>|<\/main>)/im;
const css = '    <link rel="stylesheet" href="/local-seo.css?v=1">';
const anchor = (url, label, extras = "") => `<a href="${escape(url)}"${extras}>${escape(label)}</a>`;
const external = ' target="_blank" rel="noopener noreferrer"';
const profileLink = (url) => anchor(url, "Google Business Profile", ' data-analytics-event="business_profile_click"' + external);
const directions = (url) => anchor(url, "Google Maps directions", external);

function articleComponent(entry) {
  const service = services[entry.primaryService];
  if (!entry.localIds.length) {
    if (!service || entry.authored.has(service.page)) return "";
    return `      <aside class="local-connection local-connection--compact" aria-label="Related Sweet Escape menu">
        <p>Explore the menu: ${anchor(service.page, service.label)}.</p>
      </aside>`;
  }
  return entry.localIds.map((id) => {
    const loc = locations[id];
    return `      <aside class="local-connection" aria-labelledby="local-${id}">
        <h2 id="local-${id}">${escape(loc.label)}</h2>
        <address>${loc.address ? `<span>${escape(loc.address.display)}</span>` : ""}${anchor(`tel:${loc.phone}`, loc.phoneLabel)}</address>
        <ul class="local-connection__links" role="list">
          <li>${anchor(loc.page, loc.websiteLabel ?? "Visit details", ' class="local-connection__cta"')}</li>
          <li>${anchor(service.page, service.label)}</li>${loc.profileUrl ? `\n          <li>${profileLink(loc.profileUrl)}</li>` : ""}${loc.directionsUrl ? `\n          <li>${directions(loc.directionsUrl)}</li>` : ""}
        </ul>
      </aside>`;
  }).join("\n");
}

function renderArticle(entry) {
  const { route, related, primaryService, localIds } = entry;
  const service = services[primaryService];
  const locRefs = localIds.map((id) => ref(locations[id].entityId));
  const serviceRef = service && ref(serviceId(service));
  const about = [
    ...(related.about?.includes("location") ? locRefs : []),
    ...(serviceRef && related.about?.includes("service") ? [serviceRef] : []),
  ];
  const mentions = [...locRefs, ...(serviceRef ? [serviceRef] : [])].filter((r) => !about.some((a) => a["@id"] === r["@id"]));
  const existingCrumb = schemaFrom(entry.html).some((node) => is(node, "BreadcrumbList"));
  let out = separate(entry.html, "entities", "", head);
  out = updateSchemas(out, (node) => {
    if (is(node, "BreadcrumbList")) return breadcrumb(node, route);
    if (!is(node, "BlogPosting")) return node;
    const posting = { ...node, "@id": articleId(route), url: entry.canonical, mainEntityOfPage: ref(pageId(route)), isPartOf: ref(blogId), publisher: { ...ref(brand.id), "@type": "Organization", name: brand.name } };
    if (!posting.author || posting.author.name === brand.name) posting.author = { ...ref(brand.id), "@type": "Organization", name: brand.name };
    delete posting.about;
    delete posting.mentions;
    delete posting.contentLocation;
    if (about.length) posting.about = about;
    if (mentions.length) posting.mentions = mentions;
    if (related.place) posting.contentLocation = places[related.place];
    return posting;
  });
  const component = articleComponent(entry);
  return separate(
    separate(out, "article", component, articlePanel), "entities",
    [component ? css : "", managedScript([webPage(route, entry.headline, {
      mainEntity: ref(articleId(route)), ...(existingCrumb && { breadcrumb: ref(crumbId(route)) }),
    })])].filter(Boolean).join("\n"), head,
  );
}

function ranked(articles, keep, cap, recentSlots = 1) {
  const newest = (a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug);
  const eligible = [...articles.values()].filter(keep).sort(newest);
  const recent = eligible.slice(0, recentSlots);
  const evergreen = eligible.slice(recentSlots)
    .sort((a, b) => (b.related.priority ?? 0) - (a.related.priority ?? 0) || newest(a, b));
  return recent.concat(evergreen.slice(0, cap - recent.length));
}
function reading(title, list) {
  if (!list.length) return "";
  return `      <div class="local-connection__reading">
          <h3>${escape(title)}</h3>
          <ul>${list.map((entry) => `<li>${anchor(entry.route, entry.headline)}</li>`).join("")}</ul>
        </div>`;
}

export function generateLocalSeo(root = rootDir, { write = false } = {}) {
  verifyConfig(root);
  const articles = readArticles(root);
  const updates = new Map();
  const processPage = (route, original, rendered) => {
    if (original === rendered) return;
    updates.set(route, rendered);
  };
  function renderLanding(route, nodes, section = "") {
    const original = assertRoute(root, route);
    let html = separate(original, "entities", "", head);
    const existing = schemaFrom(html);
    const page = nodes.find((n) => n["@id"] === pageId(route));
    let extraCrumb;
    const standaloneCrumb = existing.some((node) => is(node, "BreadcrumbList"));
    const embeddedCrumb = existing.find((node) => node["@id"] === pageId(route))?.breadcrumb ??
      schemaFrom(original).find((node) => node["@id"] === crumbId(route));
    if (page && (standaloneCrumb || embeddedCrumb?.itemListElement)) {
      page.breadcrumb = ref(crumbId(route));
      if (!standaloneCrumb) extraCrumb = breadcrumb(embeddedCrumb, route);
    }
    const currentIds = new Set(nodes.map((n) => n["@id"]));
    html = updateSchemas(html, (node) => {
      if (is(node, "BreadcrumbList")) return breadcrumb(node, route);
      if (currentIds.has(node["@id"])) return null;
      return node;
    });
    processPage(route, original, separate(separate(html.replace(/^[ \t]+$/gm, ""), "landing", section, mainEnd), "entities", [
      section ? css : "", managedScript([...nodes, ...(extraCrumb ? [extraCrumb] : [])]),
    ].filter(Boolean).join("\n"), head));
  }

  const main = locations[primaryLocation];
  renderLanding("/", [
    { "@id": brand.id, "@type": "Organization", name: brand.name, alternateName: brand.alternateName, url: absolute("/"), logo: absolute(brand.logo), sameAs: brand.sameAs, location: Object.values(locations).map((loc) => ref(loc.entityId)) },
    { "@id": siteId, "@type": "WebSite", url: absolute("/"), name: brand.name, alternateName: ["Sweet Escape Memphis", brand.alternateName], inLanguage: "en-US", publisher: ref(brand.id) },
    locationNode(main),
    webPage("/", h1(assertRoute(root, "/")), { mainEntity: ref(main.entityId) }),
  ]);
  renderLanding("/blog/", [
    { "@id": blogId, "@type": "Blog", name: "Sweet Escape Blog", url: absolute("/blog/"), publisher: ref(brand.id), mainEntityOfPage: ref(pageId("/blog/")) },
    webPage("/blog/", h1(assertRoute(root, "/blog/")), { mainEntity: ref(blogId) }, "CollectionPage"),
  ]);

  for (const [id, loc] of Object.entries(locations)) {
    const connected = Object.values(services).filter((service) => service.locations.includes(id));
    const stories = ranked(articles, (entry) => entry.localIds.includes(id), 4, 2);
    const section = `      <section class="local-connection local-connection--landing" aria-labelledby="local-guide">
        <h2 id="local-guide">Explore ${escape(loc.label)}</h2>
        <ul class="local-connection__links" role="list">${connected.map((s) => `<li>${anchor(s.page, s.label)}</li>`).join("")}${loc.profileUrl ? `<li>${profileLink(loc.profileUrl)}</li>` : ""}</ul>
        ${reading(loc.localReadingTitle ?? "Related local articles", stories)}
      </section>`;
    renderLanding(loc.page, [
      locationNode(loc),
      webPage(loc.page, h1(assertRoute(root, loc.page)), { mainEntity: ref(loc.entityId) }, "ContactPage"),
    ], section);
  }

  for (const [id, service] of Object.entries(services)) {
    const stores = service.locations.map((id) => locations[id]);
    const servicePlaces = [...new Set(stores.flatMap((loc) => [loc.localPlace, ...(loc.serviceArea ?? [])].filter(Boolean)))].map((key) => places[key]);
    const stories = ranked(articles, (entry) => entry.related.primaryService === id, 3);
    const section = `      <section class="local-connection local-connection--landing" aria-labelledby="local-guide">
        <h2 id="local-guide">Plan a visit</h2>
        <p>${stores.map((loc) => anchor(loc.page, loc.label)).join(" · ")}</p>${stories.length ? "\n        " + reading("Related dessert guides", stories) : ""}
      </section>`;
    renderLanding(service.page, [
      {
        "@id": serviceId(service), "@type": "Service", name: service.label, serviceType: service.type,
        url: absolute(service.page), provider: stores.length === 1 ? ref(stores[0].entityId) : ref(brand.id),
        ...(servicePlaces.length && { areaServed: servicePlaces }),
        availableChannel: stores.map((loc) => ({ "@type": "ServiceChannel", serviceLocation: ref(loc.entityId) })),
        mainEntityOfPage: ref(pageId(service.page)),
      },
      webPage(service.page, h1(assertRoute(root, service.page)), { mainEntity: ref(serviceId(service)) }),
    ], section);
  }
  for (const entry of articles.values()) processPage(entry.route, entry.html, renderArticle(entry));
  if (write) for (const [route, rendered] of updates) fs.writeFileSync(publicFile(root, route), rendered);
  return { changed: [...updates.keys()], articleCount: articles.size, localCount: [...articles.values()].filter((entry) => entry.localIds.length).length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !["--write", "--check"].includes(args[0])) throw new Error("Usage: node scripts/local-seo.mjs --write|--check");
  const { changed, articleCount, localCount } = generateLocalSeo(rootDir, { write: args[0] === "--write" });
  if (args[0] === "--check" && changed.length) {
    console.error(`Local SEO markup is stale on ${changed.length} pages. Run npm run generate:local-seo. First pages: ${changed.slice(0, 8).join(", ")}`);
    process.exitCode = 1;
  } else {
    console.log(`Local SEO: ${articleCount} articles, ${localCount} explicitly local, ${changed.length} page updates.`);
  }
}
