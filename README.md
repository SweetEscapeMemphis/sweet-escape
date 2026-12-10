# Sweet escape
My Sweet Escape website

## Local site build and SEO verification

Use Node.js 24 and run `npm run build` to check syntax, run the site tests,
validate the sitemap and internal HTML links, and stage public pages in
`dist/`. The staging step keeps customer accounts, stock alerts and the
calculator available. It excludes source-only backend and planning files.
For local preview run `python3 -m http.server 8768 --directory dist`.
This command is independent of GitHub Pages branch-based deployment.
Use `npm --prefix functions test` for the existing backend test suite.

The location registry, curated blog associations, static link generator and
optional approval-gated Business Profile publisher are documented in
[`research/local-seo-entity-system.md`](research/local-seo-entity-system.md).
After changing a blog article, service page, or location, run
`npm run generate:local-seo` and commit the generated HTML. The build checks
that the source checkout is current without contacting Google.

An SEO handoff, when present in the local worktree, lives in the ignored
`docs/seo/` directory. Keep this directory outside the public deployment.

## Ice cream party calculator

The calculator at `/ice-cream-party-calculator/` provides quick pint/gallon
estimates and an optional detailed sundae bar planner. Quick defaults stay at
16 guests, two planned 4-fluid-ounce scoops each: 8 pints OR 1 gallon.
The independent detailed planner retains ⅓/½/⅔-cup portions, 0–30% extra,
containers, dry toppings, supplies, optional entered USD costs, and legacy links.
The shop estimator retains 5-weight-ounce scoops, $0.80/oz, and optional 4 oz bases.
The existing calculation core and formula assumptions are unchanged.

Each planner has copy, share, validation, manual-copy fallback, and isolated print
output. Quick links use `simpleGuests`/`simpleServing`; detailed and weighted
links keep their original parameters. Invalid and repeated inputs fall back
with warnings. A share link saves that planner's inputs, not checklist checkmarks.

`/ice-cream-party-calculator/embed.html` loads only the quick calculator and local
styles/scripts, without analytics or chat. Its intentional `noindex, follow` and
main-page canonical keep it from becoming a competing search page. The main
page stays `index, follow`. The titled, lazy iframe has optional attribution.
Keep the quick embed markup synchronized when changing the main quick form.

Interaction events use the existing GA4 function: `calculator_use` (valid edits,
throttled per planner), `calculator_results_copied`, `calculator_print`,
`calculator_share_generated`, `calculator_share_copied`,
`calculator_embed_copied`, and `calculator_shop_click`. Planner action payloads
contain only the planner name, page pathname, and beacon transport; no input
values, budgets, clipboard text, or query strings. Shop links use the existing
link-event payload. Copy events require clipboard success, and print events
measure requests. Confirm receipt in GA4 DebugView after publication.

Run focused tests with Node.js 24: `node --test scripts/ice-cream-calculator.test.mjs`.
For browser QA, serve the repository on localhost port 8768 and run
`node scripts/check-ice-cream-calculator-browser.mjs` with Playwright available.
`PLAYWRIGHT_MODULE`, `CHROME_PATH`, and `CALCULATOR_PREVIEW_ORIGIN` support local
runtimes and other origins. No application dependency was added. The existing
GitHub Pages branch deployment remains in use.

## Google Preferred Sources

Public footers and blog article endings use Google's official Preferred Sources
button. Each page includes `/preferred-source.css?v=20261031-1` and the async
`https://news.google.com/swg/js/v1/publisher.js` script once in its head. The
button container is `<div google-add-preferred-source-btn data-theme="light"></div>`.
Keep this integration in new blog posts; both product-page generators retain it.
A noscript link opens Google's source selector for `sweetescapememphis.com`.

## DoorDash Direct Ordering

The homepage, main navigation, mobile actions, stock page, and specialties page
link to Sweet Escape's active Direct Ordering checkout:
https://order.online/business/sweet-escape-25354478. This URL was verified in
the signed-in DoorDash Merchant Portal in Safari on November 6, 2026 (business
25354478, store 52781043). Customers order from Sweet Escape's branded page;
secure checkout is hosted on order.online and delivery is fulfilled by DoorDash.
This is separate from the DoorDash Marketplace listing and from Clover's hosted
store. Menu, price, availability, delivery eligibility, and ordering hours come
from the existing Clover–DoorDash setup; website stock is maintained separately.

Order links emit `order_online_click` through the existing analytics handler.
These clicks do not confirm purchases. The delivery address prompt and available
products were checked; no paid order was submitted, so order receipt in Clover,
printer routing, and completed delivery still require a real operational test.

## Back-in-stock email alerts

Customers can request an email for each return to stock for any listed product,
then confirm the request by email. Alerts repeat after the service sees the item
out of stock and then back on the live menu. Customers can cancel via any restock
email or from their Sweet Escape account. Previously confirmed one-time alerts
still send once. Signed-in customers can use their Google account email directly.
The Apps Script validates their Firebase sign-in before choosing the recipient.
The account page shows open requests and a dated history of restock emails sent
to the verified address. The **Stop notifications** button cancels an open
request from the account page or the item’s page. Delivery history starts with
the version that first records it. Closed requests without a sent email do not
appear in the history.
Signups and email confirmation pages stay on the Sweet Escape website. They use
public Apps Script requests without Google browser cookies.
An alert requested for an item already on the live menu waits
for it to leave the menu and return. Recurring alerts remain active until canceled.

In Stock Manager, check the individual flavors and specialties that are
available and publish stock as usual. The email service checks the live site's
`data/stock.json` every five minutes. Use the Specialties checkboxes to publish
those items on the live stock page for the first time.

The service runs in the shop's Google Apps Script account. The source is
`restock/Code.gs`. Deploy it as a Web app that executes as the owner with access
set to Anyone, then run `installStockTrigger` once as the owner. Set the deployment's
`/exec` URL in `restock-client.js`. The `/exec?action=health` endpoint reports the
published stock timestamp. Google’s sending quota applies and confirmation
emails are capped at 40 in a rolling day to leave capacity for restock alerts.
Open subscriptions and compact delivery records are stored in Script Properties.
Monitor the project’s storage quota as history grows. Keep the script project private.

The store account can open `/stock-alert-dashboard/` to see and filter requests
submitted with a verified Google sign-in. The dashboard refreshes every 30
seconds while open. Apps Script checks the verified Firebase identity against
`STOCK_ALERT_OWNER` on every dashboard request. Guest signups and old requests
without signed-in attribution are excluded. A signed-in customer who submits
again for an existing alert can appear from that request date. Canceled,
expired, and completed one-time requests remain in the store report.

Run `node scripts/generate-item-pages.mjs` after adding an item. The generator
also updates the public list of items eligible for alerts in
`data/restock-items.json`. Regenerate `item-directory.html` with
`node scripts/generate-item-directory.mjs`. Run the alert tests with
`node --test scripts/restock.test.mjs`.

## Customer accounts

`/account/` uses Firebase Authentication and Google sign-in. The Firebase project
`Sweet Escape Accounts` is owned by the shop's Google account. Authentication
uses the Spark plan. The Firebase dashboard lists the customer accounts under
Authentication → Users. The `account/firebase-config.js` file contains public
web app configuration. Keep administrative credentials out of the website.

The Firebase Authentication authorized domain is `www.sweetescapememphis.com`.
Recheck this setting and run a sign-in and sign-out on the live site if its
hostname changes. The Firebase SDK loads only on the Account page.

## Sweet Escape Rewards

The public and account rewards catalogs, public FAQ, and rewards metadata are
generated from `data/rewards.mjs`. Run `node scripts/generate-rewards.mjs`
after edits. See [Clover Rewards account integration](CLOVER-REWARDS.md) for
verification, sandbox testing, and the required Firebase and Clover setup.
