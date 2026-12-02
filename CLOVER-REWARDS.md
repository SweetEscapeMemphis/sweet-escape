# Sweet Escape Rewards account integration

The public rewards page and signed-in customer dashboard use the same
[rewards catalog](data/rewards.mjs). Edit the catalog and run
`node scripts/generate-rewards.mjs` to update both pages and the public FAQ,
metadata, and structured data. Use `node scripts/generate-rewards.mjs --check`
to check the generated content before publishing.

## What the connection does

Customers sign into their existing Google-based website account. The account
dashboard starts a time-limited verification request, then Firebase Phone
Authentication and reCAPTCHA send the customer a six-digit code. The rewards
function checks the code with Firebase using the customer's existing Google ID
token. It requires Firebase to return the same UID and verifies the phone
against the request. The code and the Firebase phone session are never stored.

The function compares the normalized, verified number with phone numbers on
Clover's documented Customers endpoint. Clover formats numbers in more than
one way, so the function normalizes customer phone records across pages. It
fails closed on duplicates, incomplete pagination, or service errors. Only a
single verified match is eligible for a link. The Clover credential authorizes
only the server's customer lookup. The customer signs into the Sweet Escape
website with Google and verifies the in-store phone number.

A Firestore transaction claims the Clover customer for one website UID and
updates only the profile's `rewards` field. The browser gets the last four
phone digits and the connection date. It cannot read or edit the Firestore
profile, claims, verification requests, or credential state. Verification
requires a recent Google sign-in, has a resend cooldown and limits per website
account and phone, and uses Firebase's SMS abuse protections. The web account,
rewards service, and stock alert service all require a Google session for
account actions. Stock alerts continue using the existing Apps Script system.

Changing the number requires a new verification. A successful change replaces
the prior association. Unlinking releases the website claim and invalidates
any pending verification. Clover records and rewards stay in Clover. Firebase
Authentication can retain the verified number on the user's auth record. The
website continues to require Google sign-in. If a customer genuinely needs to
move an association and the phone is still bound to a different Firebase
account, use a staff-assisted identity check and Firebase recovery. Do not
merge customer records or release a claim based solely on an email or phone
request.

## Live Clover data

The public Clover documentation describes customer records and the separate
Clover Rewards experience. No public, supported native Rewards endpoints were
verified for balances, lifetime points, histories, available rewards,
redemption eligibility, or redemption. A Customers Read token does not provide
these features. The site's catalog is information about the shop's advertised
tiers. Clover remains the authority for each customer's points, eligibility,
and redemption.

The account displays the complete catalog and a link to the official Clover
app whether or not linking is enabled. There is no placeholder balance,
progress meter, or locked/unlocked label. The backend's status response
advertises that balances are unavailable. If Clover grants documented access
in the future, add a separate read-only adapter keyed by the existing verified
Clover customer association, using the shared catalog to calculate progress
from the actual returned balance. Confirm customer-specific eligibility with
Clover rather than inferring it from points.

- [Clover Customers API](https://docs.clover.com/dev/reference/customersgetcustomers)
- [Clover REST API reference](https://docs.clover.com/dev/reference/api-reference-overview)
- [Clover app for customers](https://customers.clover.com/start/)

## Staging and production setup

The existing website uses GitHub Pages, Firebase Google Authentication, and
Apps Script for stock alerts. There is no existing Firestore schema or Functions
deployment configuration in the repository. The rewards function and rules
are new. Confirm the selected Firebase project's existing resources and rules
before deploying. If a database already serves another feature, merge the
rules carefully. Keep these rewards collections denied to browser clients and
check that permissive wildcard rules cannot grant them access.

1. Use a separate staging Firebase project and a Clover sandbox merchant for
   setup. Only use fictional Firebase test numbers or the Auth emulator when
   testing. Never configure sandbox Clover credentials in the production
   Firebase project.
2. Enable Firebase Phone Authentication in addition to the existing Google
   provider. Include the staging or production storefront host in Authentication's
   authorized domains and configure the SMS region policy for the US.
   Firebase supplies the reCAPTCHA integration. Verify the auth domain and
   authorized origin for the staged Google picker and Phone Auth separately.
   Set the staging site as `CLOVER_REWARDS_ALLOWED_ORIGINS` in the staging
   Functions environment file.
   Review [Firebase Phone Auth setup](https://firebase.google.com/docs/auth/web/phone-auth)
   and [Authentication limits](https://firebase.google.com/docs/auth/limits).
3. Plan for Firebase Blaze billing before enabling live SMS or deploying
   Functions. Review Identity Platform SMS charges, regional limits,
   Firestore reads, Functions and Secret Manager costs. Do not enable billing
   or send real verification texts until approved.
4. Create a Firestore database in the intended region if one does not exist.
   Grant the function runtime service account permission to verify Firebase
   Auth sessions, read and write Firestore, and access its bound Secret Manager
   secret. Enable Firestore TTL on the `purgeAt` field for the
   `rewardsChallenges` and `rewardsRateLimits` collection groups. The
   application also enforces expiration before using either record.
5. Use **Read Customers** permission for the Clover Platform API. A sandbox
   test merchant can use its sandbox test token. The Sweet Escape backend
   can use its own merchant-generated Platform API token for the single-store
   lookup. For a Clover private app, use approved OAuth v2 credentials and
   exchange the authorization code in your secured provisioning environment
   to initialize its refresh token. See [Clover’s merchant-token FAQs](https://docs.clover.com/dev/docs/oauth-and-tokens-faqs),
   [customer permissions](https://docs.clover.com/dev/docs/gdp-set-app-permissions),
   and [OAuth token refresh](https://docs.clover.com/dev/docs/refresh-access-tokens).
6. Copy `functions/.env.example` to a local `functions/.env.PROJECT_ID`
   and set the intended Firebase project's Web API key for the Identity
   Toolkit service. The key must allow the backend to call the Identity
   Toolkit API. Provision the Firebase JSON secret `CLOVER_REWARDS_CONFIG`
   with the merchant ID and a random `REWARDS_PHONE_KEY` for rate limits.

   - Sandbox uses `https://apisandbox.dev.clover.com` and a sandbox
     `CLOVER_API_TOKEN`. The Functions emulator accepts sandbox credentials.
   - The US merchant connection uses `https://api.clover.com` and
     `CLOVER_MERCHANT_API_TOKEN`. Load the private JSON payload into Secret
     Manager only for the authorized production deployment. Validate that
     the merchant token can read Customers before enabling website linking.
   - For OAuth v2, use `CLOVER_OAUTH_CLIENT_ID`,
     `CLOVER_INITIAL_REFRESH_TOKEN`, and a separate random `CLOVER_TOKEN_KEY`.
     Leave the direct token fields empty. The OAuth function seals rotated
     tokens using AES-GCM and keeps the ciphertext server-side. If Clover
     accepts a one-time refresh token and rotation is interrupted, follow
     Clover's recovery process and reseed the runtime token state.

   Keep filled configuration outside Git. The browser loads the website's
   feature flag and never receives the API token.
7. After staging approval, use the Firebase CLI with an explicit staging
   project. For example, `firebase deploy --project YOUR_STAGING_PROJECT
   --only firestore:rules,functions:rewards`. Deploy the Google-provider check
   in `restock/Code.gs` to the test Apps Script service before enabling Phone
   Auth for website accounts. After production approval, deploy that
   hardening to the production Apps Script version before enabling live Phone
   Auth. Use a reviewed secret and explicit project name when promoting the
   new function and rules.
8. Switch `rewardsLinkingEnabled` in `account/rewards-config.js` to
   `true` in the authorized release and bump its import version. Stage the
   frontend with the corresponding Firebase project and verify that account
   login, stock alerts, Rewards linking, change, unlink, and tier rendering
   still work. Keep the flag off if the provider and access are not ready.

## Checks

Use Node.js 24.12 or later in the Node.js 24 release line and a current
Firebase CLI. The Firestore emulator also needs Java 21.

```sh
node scripts/generate-rewards.mjs --check
node --test scripts/*.test.mjs
npm ci --prefix functions
npm --prefix functions run check
npm --prefix functions test
```

The test suite uses fictional numbers and mocked Clover responses. Run the
rules and phone-proof integration checks with the Firebase emulators and a
`demo-` project, for example
`firebase emulators:exec --only auth,firestore --project demo-sweet-escape
'node --test functions/test/emulators.test.js'`. Do not target a deployed
Firebase project or live Clover merchant for these checks. To test the
callable's unavailable state as well, put
`CLOVER_REWARDS_CONFIG={}` in the ignored `functions/.secret.local` file,
start the Functions emulator alongside Auth and Firestore, and set
`REWARDS_FUNCTIONS_EMULATOR=127.0.0.1:5001` for the test command.


### End-to-end Clover sandbox check

From the Clover **Sandbox** dashboard, select a dedicated test merchant. Add a
fictional customer with a reserved North American 555-01xx phone number. Create
a test API token with **Read Customers** alone. Use the sandbox base URL and
merchant ID in the ignored `functions/.secret.local` file. Put the emulator-only
key `FIREBASE_WEB_API_KEY=emulator-key` in `functions/.env.local` for this local
run. The Firebase Auth emulator generates the code without sending a real SMS.

With the test customer's E.164 number and Clover customer ID, run:

```sh
REWARDS_FUNCTIONS_EMULATOR=127.0.0.1:5001 \
REWARDS_CLOVER_SANDBOX_TEST=1 \
REWARDS_CLOVER_SANDBOX_PHONE=YOUR_FICTIONAL_E164_NUMBER \
REWARDS_CLOVER_SANDBOX_CUSTOMER_ID=YOUR_SANDBOX_CUSTOMER_ID \
firebase emulators:exec --only auth,firestore,functions --project demo-sweet-escape \
'node --test functions/test/emulators.test.js'
```

The test confirms that the emulator's existing Google UID gets the exact
customer ID from Clover, and that unlink releases the website claim.
The integration uses the customer-list GET endpoint against sandbox only.
