# Safe technical/live SEO audit — November 30, 2026

Monday scheduled read-only audit; no webmaster-account, crawler, DNS or host settings changed.

- Public baseline at 16:23:30 UTC: the live sitemap matched synced main (`fde7dbc`); four concurrent requests checked every listed page. All 363 returned HTTP 200 without redirects, each with exactly one self-canonical and H1, a language, a viewport, unique titles and descriptions and no noindex header or crawler metadata. No retry recoveries or persistent issues. Parsed 544 JSON-LD blocks for syntax, not rich-result eligibility.
- Checked the local targets of 14,370 root-relative links/assets (564 unique paths); no unresolved paths. This is not a complete external-link or fragment crawl. HTTP apex, HTTPS apex and HTTP www resolved through redirects to the HTTP 200 HTTPS www homepage. A nonexistent blog path returned the Sweet Escape 404.
- GSC Wizard Search Console, Bing Webmaster and IndexNow settings queries returned `payment_required`, `subscription_required`. Authenticated inspection requires a connected verified property and an active plan/trial; public HTTP checks cannot confirm crawling or indexing. Exact URL probes for the sprinkles, Neapolitan and granita articles did not corroborate inclusion.

## Post-deployment recheck

- At 17:39:46 UTC, after Pages deployed `ab89cba`, all 364 live sitemap URLs returned HTTP 200 with self-canonicals, one H1, distinct titles and descriptions, and no noindex. The live sitemap matched the local release. One retry recovered; no persistent failures. All 547 JSON-LD blocks parsed. The 565 distinct root-relative paths (14,408 references) resolved locally. The three hostname/scheme redirect checks and custom 404 passed.
- Live robots, sitemap, blog index/feed, llms.txt, directory and stock matched the release. The RSS covers the 20 newest blog posts and all 20 requested search/AI crawler groups permit public content. The item directory regenerated with no diff at 202 items. [Publication receipt](ginger-ice-cream-sources.md) records the crawler checks, IndexNow status and limits.

## Afternoon post-deployment recheck

- After Pages deployed `a1cfe1d`, the 23:19:52 UTC full public crawl found 365 of 365 canonical sitemap URLs returned HTTP 200, with self-canonicals, one H1, unique titles/descriptions and no noindex. No issues or retries. Parsed 550 JSON-LD blocks and checked 14,447 root-relative link and asset references (566 unique local paths); none unresolved. Homepage redirects and custom 404 behaved as expected.
- The discovery files matched the release. See [pineapple release receipt](pineapple-eyes-sources.md) for the scope of the crawl checks, the IndexNow receipt, and the unconfirmed index status.
