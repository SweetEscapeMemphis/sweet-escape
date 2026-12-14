# Sweet Escape technical and live SEO audit — December 14, 2026

Monday baseline, before the new morning article: deployed site matched the canonical discovery files at repository commit `91b703b7`. Public checks only; no account settings changed.

- Checked all 392 public sitemap URLs. Each returned direct HTTP 200 HTML, with a self-referencing canonical, a title and description unique among the sitemap pages, one H1, language and viewport metadata, and no noindex directive. All 808 JSON-LD blocks parsed as JSON; syntax parsing is not rich-result eligibility. No failures or retries.
- The three alternate home URL variants (HTTP www, HTTP apex, HTTPS apex) redirected in one HTTP 301 to the HTTPS www canonical; a nonexistent test URL returned HTTP 404.
- Live robots, RSS, sitemap and llms.txt matched the synced source; RSS contained 20 posts and the static item directory covered 202 items. The robots policy allowed the requested 20 crawler names for public content. Sampled Googlebot, Bingbot, Applebot and OAI-SearchBot user agents each received HTTP 200; this verifies public access, not an actual bot visit.
- The on-page audit, sitemap and Bing connector requests returned payment-required without an active plan. No authenticated indexing or coverage evidence available through those calls; public result checks are not proof of exclusion. No configuration changes were made.
