# Sweet Escape technical and live SEO audit — December 14, 2026

Monday baseline, before the new morning article: deployed site matched the canonical discovery files at repository commit `91b703b7`. Public checks only; no account settings changed.

- Checked all 392 public sitemap URLs. Each returned direct HTTP 200 HTML, with a self-referencing canonical, a title and description unique among the sitemap pages, one H1, language and viewport metadata, and no noindex directive. All 808 JSON-LD blocks parsed as JSON; syntax parsing is not rich-result eligibility. No failures or retries.
- The three alternate home URL variants (HTTP www, HTTP apex, HTTPS apex) redirected in one HTTP 301 to the HTTPS www canonical; a nonexistent test URL returned HTTP 404.
- Live robots, RSS, sitemap and llms.txt matched the synced source; RSS contained 20 posts and the static item directory covered 202 items. The robots policy allowed the requested 20 crawler names for public content. Sampled Googlebot, Bingbot, Applebot and OAI-SearchBot user agents each received HTTP 200; this verifies public access, not an actual bot visit.
- The on-page audit, sitemap and Bing connector requests returned payment-required without an active plan. No authenticated indexing or coverage evidence available through those calls; public result checks are not proof of exclusion. No configuration changes were made.

## Afternoon post-deployment refresh

- The same public checks passed for all 394 live sitemap URLs with no issues. All 816 JSON-LD blocks parsed, all indexable URLs still used their expected canonicals, and title and description uniqueness held. Three alternate home URLs still redirected in one hop, and the deliberate missing page still returned HTTP 404.
- Verified the published article and blog index, exact newest-20 RSS item order, matching sitemap/robots/llms.txt, the static directory’s 202 items, and HTTP 200 for Googlebot, Bingbot, Applebot and OAI-SearchBot test agents. The number of December 14 blog entries was two. The connected on-page audit still required an active subscription, so this was a public quality check, not Search Console coverage.
