// Run with Node 24 after updating the clips. Both GitHub Pages and dist serve the static HTML.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { brand, origin } from "./local-seo-config.mjs";

const root = new URL("../", import.meta.url);
const file = (path) => new URL(path, root);
const escape = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const clips = [
  {
    slug: "cookie-dough-sundae", title: "Cookie dough sundae", label: "Cookie dough sundae",
    description: "Watch a chocolate chip cookie fall into place, piece by piece, before a scoop of vanilla ice cream lands on top at Sweet Escape in Memphis.",
    product: "cookie-dough-base", productName: "Cookie Dough Sundae",
    pairing: 'For the sundae in the video, start with a chocolate chip cookie and add a scoop of <a href="/scoops/vanilla/">Vanilla</a>.',
  },
  {
    slug: "chocolate-chip-cookie", base: "cookie", title: "Chocolate chip cookie base", label: "Chocolate chip cookie",
    description: "Four pieces of chocolate chip cookie drop into a Sweet Escape cup and fit back together to form the bottom of a sundae.",
    product: "cookie-dough-base", productName: "Cookie Dough Sundae",
    pairing: 'Try a scoop of <a href="/scoops/coffee/">Coffee</a> on the cookie. The roasted flavor balances the sweet chocolate chips.',
  },
  {
    slug: "brownie", base: "brownie", title: "Brownie sundae base", label: "Brownie",
    description: "Watch four pieces of chocolate brownie fill a Sweet Escape sundae cup. The final frame shows the crackly top just before the scoop goes on.",
    product: "brownie-base", productName: "Brownie Sundae",
    pairing: 'Pair the rich brownie with <a href="/scoops/mint-chip/">Mint Chip</a> for a cool mint finish and a little extra chocolate.',
  },
  {
    slug: "blondie", base: "blondie", title: "Blondie sundae base", label: "Blondie",
    description: "Golden blondie pieces tumble into a Sweet Escape cup. See how the chocolate chips sit across the top of the blondie as the pieces settle.",
    product: "blondie-sundae", productName: "Blondie Sundae",
    pairing: 'Add a scoop of <a href="/scoops/butter-pecan/">Butter Pecan</a> for a nutty crunch against the soft blondie.',
  },
  {
    slug: "peanut-butter-cookie", base: "peanut-butter", title: "Peanut butter cookie base", label: "Peanut butter cookie",
    description: "See a peanut butter cookie land in quarters in a Sweet Escape sundae cup, leaving a golden, peanut-studded base for the next scoop.",
    product: "peanut-butter-cookie-dough-sundae", productName: "Peanut Butter Cookie Dough Sundae",
    pairing: 'For a classic peanut butter and cocoa pairing, top the cookie with a scoop of <a href="/scoops/chocolate/">Chocolate</a>.',
  },
].map((clip) => {
  const path = clip.base ? `/assets/sundae-builder/${clip.base}` : "/assets/media/cookie-sundae";
  return {
    ...clip, route: `/videos/${clip.slug}/`,
    src: path + (clip.base ? ".mp4" : ".mp4?v=1"),
    poster: path + (clip.base ? "-cup.webp" : "-poster.webp"),
    width: clip.base ? 720 : 900, height: clip.base ? 800 : 1200,
    seconds: clip.base ? 1.834 : 4,
    // First publication of the media on the homepage and in the sundae builder.
    uploaded: clip.base ? "2026-12-11T14:08:59-06:00" : "2026-12-11T13:56:42-06:00",
  };
});

function watchPage(clip) {
  const { route, title, description, poster, src, width, height, seconds, uploaded, pairing } = clip;
  const url = origin + route;
  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": url + "#page", url, name: title, mainEntity: { "@id": url + "#video" } },
      {
        "@type": "VideoObject", "@id": url + "#video", name: title, description,
        contentUrl: origin + src, thumbnailUrl: origin + poster,
        uploadDate: uploaded, duration: `PT${seconds}S`, encodingFormat: "video/mp4",
        mainEntityOfPage: { "@id": url + "#page" },
        publisher: { "@type": "Organization", "@id": brand.id, name: brand.name, url: origin + "/" },
      },
    ],
  };
  const links = clips.filter((other) => other !== clip).map((other) =>
    `      <a href="${other.route}"><img src="${other.poster}" alt="" width="${other.width}" height="${other.height}"><span>${escape(other.label)}</span></a>`
  ).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(title)} video | Sweet Escape Memphis</title>
  <meta name="description" content="${escape(description)}">
  <meta name="robots" content="index, follow, max-image-preview:large, max-video-preview:-1">
  <link rel="canonical" href="${url}">
  <link rel="icon" href="/assets/favicon-32.png">
  <meta property="og:type" content="video.other">
  <meta property="og:title" content="${escape(title)} | Sweet Escape Memphis">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${origin + poster}">
  <meta property="og:video" content="${origin + src}">
  <meta property="og:video:type" content="video/mp4">
  <meta property="og:video:width" content="${width}">
  <meta property="og:video:height" content="${height}">
  <link rel="stylesheet" href="/videos/watch.css">
  <script type="application/ld+json">${JSON.stringify(schema).replaceAll("<", "\\u003c")}</script>
</head>
<body>
  <header>
    <a href="/" aria-label="Sweet Escape home"><img src="/assets/sweet-escape-logo-display.webp" alt="Sweet Escape" width="120" height="47"></a>
    <a href="/specialties.html">Sundaes &amp; specialties</a>
  </header>
  <main>
    <article aria-labelledby="clip-title">
      <div class="heading">
        <p>Sundae videos <span aria-hidden="true">·</span> ${Math.round(seconds)} seconds</p>
        <h1 id="clip-title">${escape(title)}</h1>
      </div>
      <video controls playsinline preload="metadata" width="${width}" height="${height}" poster="${poster}"
        aria-labelledby="clip-title" aria-describedby="action" src="${src}">
        <a href="${src}">Watch the MP4 video</a>
      </video>
      <div class="details">
        <p id="action">${escape(description)}</p>
        <p>${pairing} <a href="/specialties/${clip.product}/">See the ${escape(clip.productName)}</a>.</p>
        <a class="build" href="/build-a-sundae.html?base=${clip.base || "cookie"}">Build your own sundae <span aria-hidden="true">→</span></a>
      </div>
    </article>
    <nav aria-labelledby="more">
      <h2 id="more">More sundae videos</h2>
${links}
    </nav>
  </main>
</body>
</html>
`;
}

function entry(clip) {
  return `  <url>
    <loc>${origin + clip.route}</loc>
    <lastmod>2026-12-15</lastmod>
    <video:video>
      <video:thumbnail_loc>${origin + clip.poster}</video:thumbnail_loc>
      <video:title>${escape(clip.title)}</video:title>
      <video:description>${escape(clip.description)}</video:description>
      <video:content_loc>${escape(origin + clip.src)}</video:content_loc>
      <video:duration>${Math.round(clip.seconds)}</video:duration>
      <video:publication_date>${clip.uploaded}</video:publication_date>
    </video:video>
  </url>`;
}

for (const clip of clips) {
  const folder = file(clip.route.slice(1));
  mkdirSync(folder, { recursive: true });
  writeFileSync(new URL("index.html", folder), watchPage(clip));
}
const sitemap = file("sitemap.xml");
const xml = readFileSync(sitemap, "utf8");
const section = /<!-- sundae-videos:start -->[\s\S]*?<!-- sundae-videos:end -->/;
if (!section.test(xml)) throw new Error("Missing video section markers in sitemap.xml");
writeFileSync(sitemap, xml.replace(section, `<!-- sundae-videos:start -->\n${clips.map(entry).join("\n")}\n  <!-- sundae-videos:end -->`));
