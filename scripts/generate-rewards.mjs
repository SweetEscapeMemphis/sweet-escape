import { readFileSync, writeFileSync } from "node:fs";
import { rewards, eligibility, cloverRewardsUrl, rewardsFaq } from "../data/rewards.mjs";

const paths = {
  discount: '<path d="M5 19 19 5"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  scoop: '<path d="M6 13a3 3 0 0 1-.6-5.9 6.7 6.7 0 0 1 13.2 0A3 3 0 0 1 18 13Z"/><path d="m7.5 13 4.5 8 4.5-8"/>',
  cookie: '<path d="M4 11a8 5 0 0 1 16 0v4a8 5 0 0 1-16 0Z"/><path d="M4 11c0 2.5 4 4.5 8 4.5s8-2 8-4.5M8 9h.01M12 11h.01M15 8.5h.01"/>',
  cup: '<path d="M5 12h14l-2 8H7ZM7 12c-2-3 2-4 4-5 1.7-.8 2-1.8 2-3 2 1 4 2.5 3 4 2 0 2.7 2.4 1 4M10 16h4"/>',
  milkshake: '<path d="M5 9h14l-2.6 12H7.6ZM4 9h16m-8 0 2-5 4-1M8.5 13h7"/>',
};

const escape = (text) => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function catalog(compact) {
  const rows = rewards.map(({ points, title, icon }) => {
    const graphic = `<svg class="reward-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">${paths[icon]}</svg>`;
    return compact
      ? `<li>${graphic}<span class="reward-title">${escape(title)}</span><span class="rewards-points">${points} points</span></li>`
      : `<li>${graphic}<span class="rewards-points">${points} points</span><h3>${escape(title)}</h3></li>`;
  });
  const list = compact ? "rewards-account-list" : "rewards-ladder";
  return `<ul class="${list}">\n  ${rows.join("\n  ")}\n</ul>\n<p class="rewards-eligibility">${escape(eligibility)}</p>`;
}

const schema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: rewardsFaq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
};

const faq = "<dl>\n" + rewardsFaq.map(([question, answer]) => `  <dt>${escape(question)}</dt>\n  <dd>${escape(answer)}</dd>`).join("\n") + "\n</dl>";
const metadata = "Join Sweet Escape Rewards in Memphis and earn points toward discounts and free treats. See the reward tiers and check your personal rewards in Clover.";
const metaTags = `<meta name="description" content="${metadata}">\n<meta property="og:description" content="${metadata}">\n<meta name="twitter:description" content="${metadata}">`;

let stale = false;
function update(path, blocks) {
  const url = new URL(path, import.meta.url);
  const old = readFileSync(url, "utf8");
  let next = old;
  for (const [name, markup] of Object.entries(blocks)) {
    const pattern = new RegExp(`(^ *)<!-- BEGIN: ${name} -->[\\s\\S]*?^ *<!-- END: ${name} -->`, "m");
    if (!pattern.test(next)) throw new Error(`Missing generated block ${name} in ${path}`);
    next = next.replace(pattern, (_, indent) => [
      `<!-- BEGIN: ${name} -->`, ...markup.split("\n"), `<!-- END: ${name} -->`,
    ].map((line) => indent + line).join("\n"));
  }
  if (next === old) return;
  stale = true;
  if (process.argv.includes("--check")) console.error(`Regenerate rewards content in ${path}`);
  else writeFileSync(url, next);
}

update("../rewards.html", {
  "rewards metadata": metaTags,
  "rewards schema": `<script type="application/ld+json">\n${JSON.stringify(schema, null, 2).replaceAll("<", "\\u003c")}\n</script>`,
  "rewards catalog": catalog(false),
  "rewards faq": faq,
  "clover app": `<a class="home-button primary" href="${cloverRewardsUrl}">Get the Clover app</a>`,
});
update("../account/index.html", {
  "rewards catalog": catalog(true),
  "clover app": `<a href="${cloverRewardsUrl}">Check your points with Clover</a>`,
});
if (stale && process.argv.includes("--check")) process.exitCode = 1;
