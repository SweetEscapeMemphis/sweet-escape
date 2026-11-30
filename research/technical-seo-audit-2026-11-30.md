# Safe technical/live SEO audit — November 30, 2026

Monday scheduled read-only audit; no webmaster-account, crawler, DNS or host settings changed.

- Public baseline at 16:23:30 UTC: the live sitemap matched synced main (`fde7dbc`); four concurrent requests checked every listed page. All 363 returned HTTP 200 without redirects, each with exactly one self-canonical and H1, a language, a viewport, unique titles and descriptions and no noindex header or crawler metadata. No retry recoveries or persistent issues. Parsed 544 JSON-LD blocks for syntax, not rich-result eligibility.
- Checked the local targets of 14,370 root-relative links/assets (564 unique paths); no unresolved paths. This is not a complete external-link or fragment crawl. HTTP apex, HTTPS apex and HTTP www resolved through redirects to the HTTP 200 HTTPS www homepage. A nonexistent blog path returned the Sweet Escape 404.
- GSC Wizard Search Console, Bing Webmaster and IndexNow settings queries returned `payment_required`, `subscription_required`. Authenticated inspection requires a connected verified property and an active plan/trial; public HTTP checks cannot confirm crawling or indexing. Exact URL probes for the sprinkles, Neapolitan and granita articles did not corroborate inclusion.
