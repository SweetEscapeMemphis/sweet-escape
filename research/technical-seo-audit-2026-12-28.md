# Sweet Escape technical and live SEO audit — December 28, 2026

Monday public baseline against upstream `432b234c`, before the morning article. Read-only live checks; no account settings changed.

- All 428 published sitemap URLs returned direct HTTP 200 HTML with correct self-canonical, distinct titles and descriptions, one H1, language and viewport, and no noindex header or meta directive. All 925 JSON-LD scripts parsed as JSON; search feature eligibility is not inferred. No retries.
- Alternate hostname and protocol probes returned HTTP 301 to the canonical homepage; missing page returned HTTP 404. The live robots, sitemap, newest-20 RSS and llms.txt matched repository data.
- PageSpeed Insights mobile and desktop returned HTTP 429. Core Web Vitals are not measured and not claimed passing. Priority: inspect field performance and authenticated coverage when available; no public crawl/canonical blocker in the observed baseline.
