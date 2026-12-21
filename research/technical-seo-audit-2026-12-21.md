# Sweet Escape technical and live SEO audit — December 21, 2026

Monday public baseline against upstream `655976ea`, before the morning article. Read-only checks of public URLs and existing connector access; no account settings changed.

- All 415 published sitemap URLs returned direct HTTP 200 HTML, used their self-referencing canonical, and had distinct titles and descriptions, one H1, language and viewport metadata, and no indexing block in the sampled headers or crawler meta tags. All 873 JSON-LD scripts parsed as JSON; that does not measure search feature eligibility. The crawl finished without retries.
- The three alternate hostname/protocol combinations redirected in one 301 to the HTTPS www homepage. A deliberate missing page returned HTTP 404. Live robots, sitemap, RSS and llms.txt matched the synced source; the feed held 20 posts. The catalog directory regenerated identically at 204 entries.
- Chrome at 390 and 1440 CSS pixels rendered Visit without horizontal overflow, with readable JSON-LD and no observed HTTP subresources. After following a tagged visit link from a controlled referring page, Back returned to the referring page at both widths. No third-party destinations or paid ad clicks were used for the navigation test.
- PageSpeed Insights was rate-limited (HTTP 429); a standalone Lighthouse command was unavailable. Core Web Vitals were not measured and are not reported as passing. The authenticated Google/Bing coverage and sitemap checks could not run through GSC Wizard without an active subscription. Public exact-title checks for the three preceding articles did not establish index status.
- Priority: no public crawl, redirect, or canonical blocker in the baseline. Measure field performance and inspect coverage only when access is available; unchanged URLs should not be repeatedly submitted.

## Afternoon post-deployment refresh

- All 417 live sitemap URLs returned direct HTTP 200 HTML with self-referencing canonicals, distinct titles and descriptions, one H1, language and viewport metadata, and no noindex. All 881 JSON-LD blocks parsed. Two requests retried after transient failures; no final failures.
- The three alternate home hostname/protocol variants redirected directly to the canonical in HTTP 301, and a deliberate missing URL returned HTTP 404. The live sitemap, newest-20 RSS, robots and llms.txt matched the source. Verified the afternoon article, profile link and preview image, two articles on the Chicago date, and four representative crawler-agent requests. No new performance or authenticated indexing measurements were claimed.
