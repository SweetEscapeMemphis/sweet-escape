# Sweet Escape technical and live SEO audit — December 28, 2026

Monday public baseline against upstream `432b234c`, before the morning article. Read-only live checks; no account settings changed.

- All 428 published sitemap URLs returned direct HTTP 200 HTML with correct self-canonical, distinct titles and descriptions, one H1, language and viewport, and no noindex header or meta directive. All 925 JSON-LD scripts parsed as JSON; search feature eligibility is not inferred. No retries.
- Alternate hostname and protocol probes returned HTTP 301 to the canonical homepage; missing page returned HTTP 404. The live robots, sitemap, newest-20 RSS and llms.txt matched repository data.
- PageSpeed Insights mobile and desktop returned HTTP 429. Core Web Vitals are not measured and not claimed passing. Priority: inspect field performance and authenticated coverage when available; no public crawl/canonical blocker in the observed baseline.

- Live Chrome at 390 and 1440 CSS pixels: home, Visit and live menu all HTTP 200 with one H1, parsed JSON-LD, no horizontal overflow, no observed page errors or insecure HTTP requests in the tested initial renders. No paid ad navigation used.
- Authenticated Google/Bing coverage unavailable through the configured connector (subscription required). Exact-title and exact-URL web searches found no reliable evidence that the new article and three preceding posts were indexed; all three preceding posts returned HTTP 200 and self-canonical, no noindex. No indexing conclusion based on search absence.

## Post-deployment refresh

- All 429 live sitemap URLs returned direct HTTP 200 HTML with correct self-canonical, unique title and description, one H1, language and viewport, no noindex. All 929 JSON-LD scripts parsed; no retries, failures or duplicate titles/descriptions. Public robots, XML sitemap, RSS and llms.txt remained byte-identical to repository. RSS 20 items in newest blog-index order; all specified agents permitted and four representative user-agent requests HTTP 200.
- New article, linked location/service and index pages, preview image and Google profile destination verified. Staged Chrome article tests passed at mobile and desktop sizes, with no overflow or page errors. IndexNow HTTP 200 for the new article and index only. No direct profile posting, account settings change, ranking promises or unsupported indexing claims.

## Afternoon refresh after Newsboy publication

- All 430 live sitemap URLs returned direct HTTP 200 HTML, self-referencing canonical, unique titles and descriptions, one H1, language and viewport, no noindex. All 933 JSON-LD scripts parsed; zero failures/retries. Public robots, sitemap, 20-item RSS and llms.txt matched repository bytes. Both December 28 articles appear in blog index; verified new profile link and article linked from Visit and Hansonhurst history. Representative Googlebot, Bingbot, OAI-SearchBot and Applebot requests returned 200. IndexNow accepted the new canonical and blog index only (HTTP 200). No new authenticated coverage or performance evidence; no direct Google Business Profile posting.
